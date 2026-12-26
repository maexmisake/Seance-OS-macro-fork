use std::sync::Arc;
use std::time::Duration;

use anyhow::Context as _;
use document_storage_service_client::DocumentStorageServiceClient;
use lambda_runtime::tracing;
use macro_env_var::maybe_env_vars;
use s3_key::DocumentKey;
use service_urls::DocumentStorageServiceUrl;
use shared_types::document::FileType;
use sqs_client::{ReceivedMessage, SQS};

use crate::AppContext;
use crate::app::{UploadOutcome, upload_path};
use crate::inbound::s3_notification::object_created_events_from_body;

#[cfg(test)]
mod test;

const LOCALSTACK_ACCOUNT_ID: &str = "000000000000";
const QUEUE_NAME: &str = "document-upload-finalizer-queue";

maybe_env_vars! {
    struct DocumentStorageServiceAuthKey;
    struct DocumentUploadFinalizerQueueUrl;
    struct WordUploadQueueUrl;
    struct LocalAwsUrl;
}

/// Run the LocalStack SQS polling adapter.
pub async fn run_local_sqs_worker(context: Arc<AppContext>) -> Result<(), anyhow::Error> {
    let queue_url = DocumentUploadFinalizerQueueUrl::new()
        .map(|queue_url| queue_url.to_string())
        .unwrap_or_else(default_queue_url);
    let sqs = SQS::new(aws_sdk_sqs::Client::new(
        &macro_aws_config::get_macro_aws_config().await,
    ));
    let document_storage =
        match DocumentStorageServiceAuthKey::new().filter(|key| !key.as_ref().trim().is_empty()) {
            Some(auth_key) => Some(DocumentStorageServiceClient::new(
                auth_key.to_string(),
                DocumentStorageServiceUrl::new()?.to_string(),
            )),
            None => None,
        };

    let documents = poll_forever(
        &context,
        &sqs,
        &queue_url,
        Uploads::Documents(document_storage.as_ref()),
    );
    let Some((word_url, storage)) =
        word_queue(WordUploadQueueUrl::new(), document_storage.as_ref())
    else {
        return documents.await;
    };
    // A slow archive must not delay other uploads or take a batch of leases.
    tokio::select! {
        result = documents => result,
        result = poll_forever(&context, &sqs, word_url.as_ref(), Uploads::Word(storage)) => result,
    }
}

fn word_queue(
    url: Option<WordUploadQueueUrl>,
    storage: Option<&DocumentStorageServiceClient>,
) -> Option<(WordUploadQueueUrl, &DocumentStorageServiceClient)> {
    let url = url.filter(|url| !url.as_ref().trim().is_empty())?;
    let Some(storage) = storage else {
        tracing::warn!("Word imports paused because DOCUMENT_STORAGE_SERVICE_AUTH_KEY is missing");
        return None;
    };
    Some((url, storage))
}

fn default_queue_url() -> String {
    let local_aws_url = LocalAwsUrl::new()
        .map(|local_aws_url| local_aws_url.to_string())
        .unwrap_or_else(|| "http://localstack:4566".to_string());
    format!(
        "{}/{LOCALSTACK_ACCOUNT_ID}/{QUEUE_NAME}",
        local_aws_url.trim_end_matches('/')
    )
}

#[derive(Clone, Copy)]
enum Uploads<'a> {
    Documents(Option<&'a DocumentStorageServiceClient>),
    Word(&'a DocumentStorageServiceClient),
}

async fn poll_forever(
    context: &AppContext,
    sqs: &SQS,
    queue_url: &str,
    uploads: Uploads<'_>,
) -> Result<(), anyhow::Error> {
    let batch_size = match uploads {
        Uploads::Documents(_) => 10,
        Uploads::Word(_) => 1,
    };
    loop {
        let messages = match sqs.receive_messages(queue_url, batch_size, 20).await {
            Ok(messages) => messages,
            Err(error) => {
                tracing::warn!(error=?error, %queue_url, "failed to poll document upload finalizer queue");
                tokio::time::sleep(Duration::from_secs(5)).await;
                continue;
            }
        };

        for message in messages {
            let Some(receipt) = &message.receipt_handle else {
                tracing::warn!("upload message had no receipt handle");
                continue;
            };
            match handle_message(context, &message, uploads).await {
                Ok(UploadOutcome::Finished) => {
                    if let Err(error) = sqs.delete_message(queue_url, receipt).await {
                        tracing::error!(error=?error, "failed to delete processed upload message");
                    }
                    continue;
                }
                Ok(UploadOutcome::AwaitingRestore) => {}
                Err(error) => tracing::error!(
                    error = %format_args!("{error:#}"),
                    message_id = message.message_id.as_deref(),
                    attempt = message.receive_count,
                    "upload processing failed; leaving it on the queue"
                ),
            }
            if matches!(uploads, Uploads::Word(_)) {
                // Retry promptly at startup, then back off to four minutes.
                let delay = 2_i32
                    .saturating_pow(message.receive_count.unwrap_or(1))
                    .min(240);
                if let Err(error) = sqs
                    .change_message_visibility(queue_url, receipt, delay)
                    .await
                {
                    tracing::warn!(error=?error, "could not reschedule Word import");
                }
            }
        }
    }
}

#[tracing::instrument(skip_all, fields(message_id = message.message_id.as_deref(), attempt = message.receive_count))]
async fn handle_message(
    context: &AppContext,
    message: &ReceivedMessage,
    uploads: Uploads<'_>,
) -> Result<UploadOutcome, anyhow::Error> {
    let Some(body) = &message.body else {
        tracing::warn!("upload message had no body");
        return Ok(UploadOutcome::Finished);
    };

    let events = match object_created_events_from_body(body) {
        Ok(events) => events,
        Err(error) => {
            tracing::warn!(error=?error, "discarding malformed document upload finalizer SQS message");
            return Ok(UploadOutcome::Finished);
        }
    };

    let mut outcome = UploadOutcome::Finished;
    for event in events {
        let document_storage = match uploads {
            Uploads::Word(storage) if event.bucket == context.word.staging => {
                if let UploadOutcome::AwaitingRestore = context
                    .word
                    .finish(&event.key, storage)
                    .await
                    .with_context(|| {
                        format!("failed to import Word upload {}", upload_path(&event.key))
                    })?
                {
                    outcome = UploadOutcome::AwaitingRestore;
                }
                continue;
            }
            Uploads::Documents(storage) if event.bucket == context.word.storage => storage,
            _ => {
                tracing::warn!("discarding an upload event on the wrong queue");
                continue;
            }
        };
        let key = event.key.clone();
        context
            .handle_object_created(event)
            .await
            .with_context(|| format!("failed to finalize upload {}", upload_path(&key)))?;
        announce_content(document_storage, &key)
            .await
            .with_context(|| {
                format!(
                    "failed to announce uploaded content for {}",
                    upload_path(&key)
                )
            })?;
    }

    Ok(outcome)
}

/// Search reads a file once its content is announced. Macro's cloud does that
/// in a Lambda of its own (`search_upload_handler`), on the same event.
async fn announce_content(
    document_storage: Option<&DocumentStorageServiceClient>,
    key: &str,
) -> Result<(), anyhow::Error> {
    let Ok(DocumentKey::Versioned {
        document_id,
        version_id,
        ..
    }) = DocumentKey::from_s3_key(key)
    else {
        return Ok(());
    };
    // Standalone workers may have no storage client. Repeating finalization
    // cannot supply a missing key, so keep the upload and report the gap.
    let Some(document_storage) = document_storage else {
        tracing::warn!(
            object = upload_path(key),
            "upload finalized without a search announcement because DOCUMENT_STORAGE_SERVICE_AUTH_KEY is missing"
        );
        return Ok(());
    };
    let Some(file_type) = document_storage
        .get_document_basic(&document_id)
        .await?
        .and_then(|document| document.try_file_type())
        // The sync service announces a note. Search finds no text in its file,
        // and would drop what it knows.
        .filter(|file_type| *file_type != FileType::Md)
    else {
        return Ok(());
    };

    document_storage
        .publish_document_content_uploaded(&document_id, file_type, Some(version_id.to_string()))
        .await
}
