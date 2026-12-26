use super::*;
use aws_sdk_s3::config::{BehaviorVersion, Credentials, Region, retry::RetryConfig};
use entity_registry_core::OwnerGrantPolicy;
use entity_registry_db_utils::OwnedEntityRegistrar;
use macro_db_migrator::MACRO_DB_MIGRATIONS;
use model_owner::Owner;
use wiremock::matchers::{method, path, path_regex};
use wiremock::{Mock, MockServer, ResponseTemplate};

#[sqlx::test(migrator = "MACRO_DB_MIGRATIONS")]
async fn trash_keeps_the_original_and_restore_retries_the_import(pool: sqlx::PgPool) {
    let server = MockServer::start().await;
    let s3 = aws_sdk_s3::config::Builder::new()
        .behavior_version(BehaviorVersion::latest())
        .region(Region::new("us-east-1"))
        .credentials_provider(Credentials::new("test", "test", None, None, "test"))
        .endpoint_url(server.uri())
        .force_path_style(true)
        .retry_config(RetryConfig::disabled())
        .build();
    let registrar = OwnedEntityRegistrar::new(OwnerGrantPolicy::new(PgBotsRepo::new(pool.clone())));
    let uploads = WordUploads {
        repo: PgDocumentRepo::new(pool.clone(), registrar),
        s3: aws_sdk_s3::Client::from_conf(s3),
        staging: "staging".into(),
        storage: "storage".into(),
    };
    let storage = DocumentStorageServiceClient::new("test".into(), server.uri());
    let owner = Owner::from_principal_str("macro|user@example.com").unwrap();
    let id = sqlx::query_scalar!(
        r#"INSERT INTO "Document" (owner, name, "fileType", "deletedAt")
           VALUES ($1, 'Report', 'docx', NOW()) RETURNING id"#,
        owner.principal_id()
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    let version = sqlx::query_scalar!(
        r#"INSERT INTO "DocumentBom" ("documentId") VALUES ($1) RETURNING id"#,
        id
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    let key = build_docx_staging_bucket_document_key(&owner, &id, version);
    let copy = || {
        Mock::given(method("PUT")).and(path_regex(format!(r"^/storage/.+/{id}/original\.docx$")))
    };
    let delete = || {
        Mock::given(method("DELETE"))
            .and(path_regex(format!(r"^/staging/.+/{id}/{version}\.docx$")))
    };
    copy()
        .respond_with(
            ResponseTemplate::new(200).set_body_raw("<CopyObjectResult/>", "application/xml"),
        )
        .expect(1)
        .mount(&server)
        .await;
    delete()
        .respond_with(ResponseTemplate::new(204))
        .expect(1)
        .mount(&server)
        .await;
    assert!(matches!(
        uploads.finish(&key, &storage).await.unwrap(),
        UploadOutcome::AwaitingRestore
    ));
    server.verify().await;
    server.reset().await;

    sqlx::query!(
        r#"UPDATE "Document" SET "deletedAt" = NULL WHERE id = $1"#,
        id
    )
    .execute(&pool)
    .await
    .unwrap();
    copy()
        .respond_with(
            ResponseTemplate::new(404)
                .set_body_raw("<Error><Code>NoSuchKey</Code></Error>", "application/xml"),
        )
        .expect(2)
        .mount(&server)
        .await;
    // The default 404 on HEAD must leave the message for another delivery.
    assert!(uploads.finish(&key, &storage).await.is_err());
    Mock::given(method("HEAD"))
        .and(path_regex(format!(r"^/storage/.+/{id}/original\.docx$")))
        .respond_with(ResponseTemplate::new(200))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(path(format!("/documents/{id}/office/open")))
        .respond_with(ResponseTemplate::new(200))
        .expect(1)
        .mount(&server)
        .await;
    assert!(matches!(
        uploads.finish(&key, &storage).await.unwrap(),
        UploadOutcome::Finished
    ));

    sqlx::query!(
        r#"UPDATE "Document" SET "fileType" = 'pdf' WHERE id = $1"#,
        id
    )
    .execute(&pool)
    .await
    .unwrap();
    delete()
        .respond_with(ResponseTemplate::new(204))
        .expect(1)
        .mount(&server)
        .await;
    let wrong_owner = key.replace("user@example.com", "other@example.com");
    uploads.finish(&wrong_owner, &storage).await.unwrap();
    uploads.finish(&key, &storage).await.unwrap();
}
