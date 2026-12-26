use super::*;
use aws_sdk_s3::config::{BehaviorVersion, Credentials, Region, retry::RetryConfig};
use entity_registry_core::OwnerGrantPolicy;
use entity_registry_db_utils::OwnedEntityRegistrar;
use macro_db_migrator::MACRO_DB_MIGRATIONS;
use model_owner::Owner;
use wiremock::matchers::{method, path, path_regex};
use wiremock::{Mock, MockServer, ResponseTemplate};

#[sqlx::test(
    migrator = "MACRO_DB_MIGRATIONS",
    fixtures(path = "../../../fixtures", scripts("word_uploads"))
)]
async fn word_uploads_preserve_recoverable_files_and_discard_stale_copies(pool: sqlx::PgPool) {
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
    let copy = |id: &str| {
        Mock::given(method("PUT")).and(path_regex(format!(r"^/storage/.+/{id}/original\.docx$")))
    };
    let delete = |id: &str, version: i64| {
        Mock::given(method("DELETE"))
            .and(path_regex(format!(r"^/staging/.+/{id}/{version}\.docx$")))
    };

    let key = build_docx_staging_bucket_document_key(&owner, "trashed", 1);
    copy("trashed")
        .respond_with(
            ResponseTemplate::new(200).set_body_raw("<CopyObjectResult/>", "application/xml"),
        )
        .expect(1)
        .mount(&server)
        .await;
    delete("trashed", 1)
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

    let key = build_docx_staging_bucket_document_key(&owner, "restored", 2);
    copy("restored")
        .respond_with(
            ResponseTemplate::new(404)
                .set_body_raw("<Error><Code>NoSuchKey</Code></Error>", "application/xml"),
        )
        .expect(2)
        .mount(&server)
        .await;
    // The default 404 on HEAD must leave the message for another delivery.
    let Err(missing) = uploads.finish(&key, &storage).await else {
        panic!("neither bucket has the file")
    };
    assert!(
        missing
            .to_string()
            .contains("checking original Word upload")
    );
    assert!(!format!("{missing:#}").contains("user@example.com"));
    Mock::given(method("HEAD"))
        .and(path_regex(r"^/storage/.+/restored/original\.docx$"))
        .respond_with(ResponseTemplate::new(200))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(path("/documents/restored/office/open"))
        .respond_with(ResponseTemplate::new(200))
        .expect(1)
        .mount(&server)
        .await;
    assert!(matches!(
        uploads.finish(&key, &storage).await.unwrap(),
        UploadOutcome::Finished
    ));

    let key = build_docx_staging_bucket_document_key(&owner, "changed", 3);
    delete("changed", 3)
        .respond_with(ResponseTemplate::new(204))
        .expect(1)
        .mount(&server)
        .await;
    let wrong_owner = key.replace("user@example.com", "other@example.com");
    uploads.finish(&wrong_owner, &storage).await.unwrap();
    uploads.finish(&key, &storage).await.unwrap();
}
