use serde_json::json;
use shared_types::document::response::{CreateDocumentRequest, EMAIL_ATTACHMENT_NOT_FOUND_CODE};
use wiremock::{
    Mock, MockServer, ResponseTemplate,
    matchers::{method, path},
};

use super::CreateDocumentInternalError;
use crate::DocumentStorageServiceClient;

#[tokio::test]
async fn upload_errors_report_status_without_echoing_the_response_body() {
    let server = MockServer::start().await;
    let client = DocumentStorageServiceClient::new("test".into(), server.uri());
    Mock::given(wiremock::matchers::any())
        .respond_with(ResponseTemplate::new(503).set_body_string("private response"))
        .expect(3)
        .mount(&server)
        .await;

    for error in [
        client.get_document_basic("doc").await.unwrap_err(),
        client
            .publish_document_content_uploaded("doc", super::FileType::Pdf, None)
            .await
            .unwrap_err(),
        client
            .open_word_upload("doc", "macro|user@example.com")
            .await
            .unwrap_err(),
    ] {
        assert!(error.to_string().contains("503"));
        assert!(!format!("{error:#}").contains("private response"));
    }
}

#[tokio::test]
async fn word_uploads_distinguish_bad_files_from_retryable_failures() {
    let server = MockServer::start().await;
    let client = DocumentStorageServiceClient::new("internal-key".into(), server.uri());
    let owner = "macro|user@example.com";
    for (status, result) in [
        (200, Some(true)),
        (400, Some(false)),
        (413, Some(true)),
        (503, None),
    ] {
        let id = status.to_string();
        Mock::given(method("POST"))
            .and(path(format!("/documents/{id}/office/open")))
            .and(wiremock::matchers::header(
                "x-document-storage-service-user-id",
                owner,
            ))
            .and(wiremock::matchers::header(
                "x-document-storage-service-auth-key",
                "internal-key",
            ))
            .respond_with(ResponseTemplate::new(status))
            .expect(1)
            .mount(&server)
            .await;
        assert_eq!(client.open_word_upload(&id, owner).await.ok(), result);
    }
}

async fn create_answered_by(response: ResponseTemplate) -> Result<(), CreateDocumentInternalError> {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/internal/documents"))
        .respond_with(response)
        .expect(1)
        .mount(&server)
        .await;
    let request = CreateDocumentRequest {
        id: None,
        sha: "sha".to_string(),
        document_name: "contract".to_string(),
        file_type: Some("pdf".to_string()),
        mime_type: Some("application/pdf".to_string()),
        document_family_id: None,
        branched_from_id: None,
        branched_from_version_id: None,
        job_id: None,
        project_id: None,
        team_id: None,
        created_at: None,
        email_attachment_id: Some(uuid::Uuid::from_u128(0xA77)),
        is_task: false,
        skip_history: true,
    };
    DocumentStorageServiceClient::new("internal-key".into(), server.uri())
        .create_document_internal(request, "macro|user@example.com")
        .await
        .map(|_| ())
}

#[tokio::test]
async fn a_missing_email_attachment_is_its_own_error() {
    let result = create_answered_by(ResponseTemplate::new(404).set_body_json(json!({
        "code": EMAIL_ATTACHMENT_NOT_FOUND_CODE,
        "message": "email attachment not found",
    })))
    .await;

    assert!(
        matches!(
            result,
            Err(CreateDocumentInternalError::EmailAttachmentNotFound)
        ),
        "got {result:?}"
    );
}

#[tokio::test]
async fn any_other_not_found_stays_a_failure() {
    let result = create_answered_by(
        ResponseTemplate::new(404).set_body_json(json!({ "message": "document not found: x" })),
    )
    .await;

    assert!(
        matches!(result, Err(CreateDocumentInternalError::Internal(_))),
        "got {result:?}"
    );
}

async fn upload_ready_answered_by(response: ResponseTemplate) -> anyhow::Result<bool> {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/internal/documents/uploaded-document/upload-ready"))
        .respond_with(response)
        .expect(1)
        .mount(&server)
        .await;
    DocumentStorageServiceClient::new("internal-key".to_string(), server.uri())
        .mark_document_upload_ready("uploaded-document")
        .await
}

#[tokio::test]
async fn upload_ready_posts_to_the_internal_route() {
    assert!(
        upload_ready_answered_by(ResponseTemplate::new(200))
            .await
            .unwrap()
    );
}

#[tokio::test]
async fn upload_ready_reports_bytes_storage_does_not_hold() {
    assert!(
        !upload_ready_answered_by(ResponseTemplate::new(409))
            .await
            .unwrap()
    );
}

#[tokio::test]
async fn upload_ready_fails_on_any_other_answer() {
    assert!(
        upload_ready_answered_by(ResponseTemplate::new(500))
            .await
            .is_err()
    );
}
