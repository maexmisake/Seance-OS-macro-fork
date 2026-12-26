//! Self-hosted Word imports use the original archive instead of a cloud unzip job.

use anyhow::Result;
use aws_sdk_s3::error::ProvideErrorMetadata;
use bots_outbound::pg_bots_repo::PgBotsRepo;
use document_storage_service_client::DocumentStorageServiceClient;
use documents_core::content::{DocumentContentFailure, DocumentContentState};
use documents_core::ports::DocumentRepo;
use documents_outbound::pg_document_repo::PgDocumentRepo;
use s3_key::{
    DocumentKey, build_docx_staging_bucket_document_key, build_original_docx_key,
    document_key_url_path,
};
use shared_types::document::FileType;

use super::s3_error;
use crate::app::{UploadOutcome, upload_path};

#[cfg(test)]
mod test;

pub(crate) struct WordUploads {
    pub(crate) repo: PgDocumentRepo<PgBotsRepo>,
    pub(crate) s3: aws_sdk_s3::Client,
    pub(crate) staging: String,
    pub(crate) storage: String,
}

impl WordUploads {
    #[tracing::instrument(name = "uploads.word", skip_all, fields(object = upload_path(key)))]
    pub(crate) async fn finish(
        &self,
        key: &str,
        storage: &DocumentStorageServiceClient,
    ) -> Result<UploadOutcome> {
        let Some(stem) = key.strip_suffix(".docx") else {
            return Ok(UploadOutcome::Finished);
        };
        let Ok(DocumentKey::Versioned {
            document_id: id,
            version_id,
            ..
        }) = DocumentKey::from_s3_key(stem)
        else {
            return Ok(UploadOutcome::Finished);
        };
        let document = match self.repo.get_basic_document(&id).await {
            Ok(document) => document,
            // Only the permanent-delete worker still knows the owner in this case.
            Err(sqlx::Error::RowNotFound) => return Ok(UploadOutcome::Finished),
            Err(error) => return Err(error.into()),
        };
        let staged = build_docx_staging_bucket_document_key(&document.owner, &id, version_id);
        if key != staged {
            return Ok(UploadOutcome::Finished);
        }
        match document.try_file_type() {
            Some(FileType::Docx) => {}
            Some(_) => {
                self.remove_staged(&staged).await?;
                return Ok(UploadOutcome::Finished);
            }
            None => return Ok(UploadOutcome::Finished),
        }
        // A queue message is not authority to open a file on somebody's behalf.
        let (version, _) = self.repo.get_document_version_id(&id).await?;
        if version_id != version {
            return Ok(UploadOutcome::Finished);
        }

        let Some(content) = self.repo.get_persisted_document_content(&id).await? else {
            return Ok(UploadOutcome::Finished);
        };
        let original = build_original_docx_key(&document.owner, &id);
        match content.state {
            DocumentContentState::Unknown => return Ok(UploadOutcome::Finished),
            DocumentContentState::Pending => {}
            DocumentContentState::Ready | DocumentContentState::Failed => {
                self.require_original(&original).await?;
                self.remove_staged(&staged).await?;
                return Ok(UploadOutcome::Finished);
            }
        }

        let copied = match self
            .s3
            .copy_object()
            .copy_source(format!(
                "{}/{}",
                self.staging,
                document_key_url_path(&staged)
            ))
            .bucket(&self.storage)
            .key(&original)
            .send()
            .await
        {
            Ok(_) => true,
            Err(error) if matches!(error.code(), Some("NoSuchKey" | "NotFound")) => {
                // A prior delivery may have archived the file before it could be opened.
                self.require_original(&original).await?;
                false
            }
            Err(error) => return Err(s3_error("archiving Word upload", error)),
        };

        // Trash is reversible. Keep the original available even after the queue
        // message expires, and retry the import without opening a deleted document.
        let trashed = document.deleted_at.is_some();
        if !trashed
            && !storage
                .open_word_upload(&id, &document.owner.principal_id())
                .await?
        {
            let file = self
                .s3
                .get_object()
                .bucket(&self.storage)
                .key(original)
                .send()
                .await
                .map_err(|error| s3_error("reading original Word upload", error))?;
            let bytes = file.body.collect().await?.into_bytes();
            self.repo
                .fail_pending_upload(&id, unreadable(&bytes))
                .await?;
        }
        if copied {
            self.remove_staged(&staged).await?;
        }
        Ok(if trashed {
            UploadOutcome::AwaitingRestore
        } else {
            UploadOutcome::Finished
        })
    }

    async fn require_original(&self, original: &str) -> Result<()> {
        self.s3
            .head_object()
            .bucket(&self.storage)
            .key(original)
            .send()
            .await
            .map_err(|error| s3_error("checking original Word upload", error))?;
        Ok(())
    }

    async fn remove_staged(&self, key: &str) -> Result<()> {
        self.s3
            .delete_object()
            .bucket(&self.staging)
            .key(key)
            .send()
            .await
            .map_err(|error| s3_error("removing staged Word upload", error))?;
        Ok(())
    }
}

pub(super) fn unreadable(file: &[u8]) -> DocumentContentFailure {
    // Password-protected Word files contain this UTF-16LE stream name.
    let encrypted = b"E\0n\0c\0r\0y\0p\0t\0e\0d\0P\0a\0c\0k\0a\0g\0e\0";
    if file.windows(encrypted.len()).any(|part| part == encrypted) {
        DocumentContentFailure::PasswordProtected
    } else if file.starts_with(b"PK") && file.windows(5).any(|part| part == b"word/") {
        DocumentContentFailure::Damaged
    } else {
        DocumentContentFailure::NotWordDocument
    }
}
