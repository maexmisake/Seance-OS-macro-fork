use aws_sdk_s3 as s3;
use model_owner::Owner;
use s3::types::{Delete, ObjectIdentifier};
use s3::{error::ProvideErrorMetadata, operation::RequestId};
use s3_key::build_cloud_storage_bucket_document_prefix;
use tracing::instrument;

// S3 response bodies and object keys can contain the owner's email address.
fn purge_error(error: impl ProvideErrorMetadata + RequestId + std::fmt::Display) -> anyhow::Error {
    anyhow::anyhow!(
        "{error} (S3 {}, request {})",
        error.code().unwrap_or("unknown"),
        error.request_id().unwrap_or("unknown")
    )
}

#[instrument(skip(client, objects))]
pub(in crate::service::s3) async fn delete_objects(
    client: &s3::Client,
    bucket: &str,
    objects: Vec<String>,
) -> anyhow::Result<()> {
    if cfg!(feature = "local") {
        return Ok(());
    }

    let mut delete_objects: Vec<ObjectIdentifier> = vec![];

    for obj in objects {
        let obj_id = ObjectIdentifier::builder()
            .set_key(Some(obj))
            .build()
            .expect("building ObjectIdentifier");
        delete_objects.push(obj_id);
    }

    let delete = Delete::builder()
        .set_objects(Some(delete_objects))
        .build()
        .expect("building Delete");

    let output = client
        .delete_objects()
        .bucket(bucket)
        .delete(delete)
        .send()
        .await
        .map_err(purge_error)?;
    if let Some(first) = output.errors().first() {
        anyhow::bail!(
            "S3 could not delete {} objects (first error {}, request {})",
            output.errors().len(),
            first.code().unwrap_or("unknown"),
            output.request_id().unwrap_or("unknown")
        );
    }

    Ok(())
}

/// Deletes all document instances stored under an owner's document
#[instrument(skip(client, owner))]
pub(crate) async fn delete_document(
    client: &s3::Client,
    bucket: &str,
    word_staging: Option<&str>,
    owner: &Owner,
    document_id: &str,
) -> anyhow::Result<()> {
    if cfg!(feature = "local") {
        return Ok(());
    }

    let prefix = format!(
        "{}/",
        build_cloud_storage_bucket_document_prefix(owner, document_id)
    );
    // Remove the source first, but a staging outage must not prevent the main purge.
    let staged = match word_staging {
        Some(staging) => delete_prefix_objects(client, staging, &prefix).await,
        None => Ok(()),
    };
    let stored = async {
        delete_prefix_objects(client, bucket, &prefix).await?;
        delete_artifact_files(client, bucket, document_id).await?;
        delete_office_asset_files(client, bucket, document_id).await
    }
    .await;

    // Acknowledging a partial purge would strand private files in staging.
    match (staged, stored) {
        (Err(stage), Err(main)) => Err(main.context(format!(
            "could not purge both Word staging and document storage (staging: {stage})"
        ))),
        (Err(stage), Ok(())) => Err(stage.context("could not purge Word staging")),
        (Ok(()), stored) => stored,
    }
}

/// Delete an artifact's version files, kept once per artifact under their
/// hash. An artifact can hold more than one listing page of them, so this
/// follows the listing to its end, one delete request per page.
#[instrument(skip(client))]
async fn delete_artifact_files(
    client: &s3::Client,
    bucket: &str,
    document_id: &str,
) -> anyhow::Result<()> {
    let prefix = artifacts_outbound::s3_objects::document_prefix(document_id);
    delete_prefix_objects(client, bucket, &prefix).await
}

/// Delete private document-scoped Office binary assets under
/// `office-assets/{document_id}/`, following pagination to completion.
#[instrument(skip(client))]
async fn delete_office_asset_files(
    client: &s3::Client,
    bucket: &str,
    document_id: &str,
) -> anyhow::Result<()> {
    let prefix = office_assets_outbound::office_asset_prefix(document_id);
    delete_prefix_objects(client, bucket, &prefix).await
}

#[instrument(skip(client, prefix))]
async fn delete_prefix_objects(
    client: &s3::Client,
    bucket: &str,
    prefix: &str,
) -> anyhow::Result<()> {
    let mut continuation: Option<String> = None;
    loop {
        let page = client
            .list_objects_v2()
            .bucket(bucket)
            .prefix(prefix)
            .set_continuation_token(continuation.take())
            .send()
            .await
            .map_err(purge_error)?;
        let keys: Vec<String> = page
            .contents()
            .iter()
            .filter_map(|object| object.key().map(str::to_owned))
            .collect();
        if !keys.is_empty() {
            delete_objects(client, bucket, keys).await?;
        }
        match page.next_continuation_token() {
            Some(token) if page.is_truncated() == Some(true) => {
                continuation = Some(token.to_owned());
            }
            _ => return Ok(()),
        }
    }
}

#[cfg(test)]
mod tests {
    use mockall::predicate::eq;
    use model_owner::Owner;

    use crate::service::s3::S3;

    #[tokio::test]
    async fn test_delete_document() {
        let owner = Owner::from_principal_str("macro|user@example.com").unwrap();
        let mut mock = S3::default();
        mock.expect_delete_document()
            .with(eq(owner.clone()), eq("document_id"))
            .return_once(|_, _| Ok(()));

        let result = mock.delete_document(&owner, "document_id").await;

        assert!(result.is_ok());
    }
}
