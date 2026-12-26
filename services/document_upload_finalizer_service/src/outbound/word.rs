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

pub(crate) struct WordUploads {
    pub(crate) repo: PgDocumentRepo<PgBotsRepo>,
    pub(crate) s3: aws_sdk_s3::Client,
    pub(crate) staging: String,
    pub(crate) storage: String,
}

impl WordUploads {
    pub(crate) async fn finish(
        &self,
        key: &str,
        storage: &DocumentStorageServiceClient,
    ) -> Result<()> {
        let Some(stem) = key.strip_suffix(".docx") else {
            return Ok(());
        };
        let Ok(DocumentKey::Versioned {
            document_id: id, ..
        }) = DocumentKey::from_s3_key(stem)
        else {
            return Ok(());
        };
        let document = match self.repo.get_basic_document(&id).await {
            Ok(document) => document,
            Err(sqlx::Error::RowNotFound) => return Ok(()),
            Err(error) => return Err(error.into()),
        };
        if document.deleted_at.is_some() || document.try_file_type() != Some(FileType::Docx) {
            return Ok(());
        }
        // A queue message is not authority to open a file on somebody's behalf.
        let (version, _) = self.repo.get_document_version_id(&id).await?;
        if key != build_docx_staging_bucket_document_key(&document.owner, &id, version) {
            return Ok(());
        }

        let Some(content) = self.repo.get_persisted_document_content(&id).await? else {
            return Ok(());
        };
        let original = build_original_docx_key(&document.owner, &id);
        if content.state == DocumentContentState::Pending {
            let copied = self
                .s3
                .copy_object()
                .copy_source(format!("{}/{}", self.staging, document_key_url_path(key)))
                .bucket(&self.storage)
                .key(&original)
                .send()
                .await;
            if let Err(error) = copied {
                // A redelivery after the staging object was already consumed.
                if error.as_service_error().and_then(|e| e.code()) == Some("NoSuchKey") {
                    return Ok(());
                }
                return Err(error.into());
            }

            if !storage
                .open_word_upload(&id, &document.owner.principal_id())
                .await?
            {
                let file = self
                    .s3
                    .get_object()
                    .bucket(&self.storage)
                    .key(original)
                    .send()
                    .await?;
                let bytes = file.body.collect().await?.into_bytes();
                self.repo
                    .fail_pending_upload(&id, unreadable(&bytes))
                    .await?;
            }
        } else if content.state == DocumentContentState::Unknown {
            return Ok(());
        } else {
            // A retry may find an editor already open. Confirm the original survived.
            self.s3
                .head_object()
                .bucket(&self.storage)
                .key(original)
                .send()
                .await?;
        }
        // The queue retries temporary failures with the source still in place.
        self.s3
            .delete_object()
            .bucket(&self.staging)
            .key(key)
            .send()
            .await?;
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
