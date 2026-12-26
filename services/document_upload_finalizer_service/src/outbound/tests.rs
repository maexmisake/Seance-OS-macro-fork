use super::*;
use aws_sdk_s3::config::{BehaviorVersion, Credentials, Region, retry::RetryConfig};
use wiremock::{Mock, MockServer, ResponseTemplate, matchers::method};

pub(super) fn s3_client(server: &MockServer) -> aws_sdk_s3::Client {
    let config = aws_sdk_s3::config::Builder::new()
        .behavior_version(BehaviorVersion::latest())
        .region(Region::new("us-east-1"))
        .credentials_provider(Credentials::new("test", "test", None, None, "test"))
        .endpoint_url(server.uri())
        .force_path_style(true)
        .retry_config(RetryConfig::disabled())
        .build();
    aws_sdk_s3::Client::from_conf(config)
}

#[tokio::test]
async fn markdown_errors_keep_the_s3_code_and_request_id_without_the_owner() {
    let server = MockServer::start().await;
    let key = "macro|user@example.com/note/42";
    Mock::given(method("GET"))
        .respond_with(
            ResponseTemplate::new(403)
                .insert_header("x-amz-request-id", "storage-request")
                .set_body_raw(
                    format!("<Error><Code>AccessDenied</Code><Message>{key}</Message></Error>"),
                    "application/xml",
                ),
        )
        .mount(&server)
        .await;
    let reader = S3DocumentObjectReader::new(s3_client(&server));
    let error = reader.read_utf8_object("storage", key).await.unwrap_err();
    // Plain `Display` is what a span's `err` field records.
    let diagnostic = error.to_string();
    assert!(diagnostic.contains("object note/42 in bucket storage"));
    assert!(diagnostic.contains("AccessDenied"));
    assert!(diagnostic.contains("storage-request"));
    assert!(!diagnostic.contains("user@example.com"));
}

#[test]
fn rejected_word_archives_keep_the_specific_reason_for_download() {
    use documents_core::content::DocumentContentFailure::*;

    let encrypted: Vec<u8> = "EncryptedPackage"
        .encode_utf16()
        .flat_map(u16::to_le_bytes)
        .collect();
    assert_eq!(word::unreadable(&encrypted), PasswordProtected);
    assert_eq!(word::unreadable(b"PK\x03\x04word/document.xml"), Damaged);
    assert_eq!(
        word::unreadable(b"PK\x03\x04xl/workbook.xml"),
        NotWordDocument
    );
    assert_eq!(word::unreadable(b"plain text"), NotWordDocument);
}

const OWNER: &str = "macro|owner@macro.com";
const DOCUMENT_ID: &str = "01a0914f-1fde-7873-80ba-6eef315d3b50";

fn owner() -> Owner {
    Owner::from_principal_str(OWNER).unwrap()
}

fn request(from: FileType, to: FileType) -> LegacyOfficeUpgradeRequest {
    LegacyOfficeUpgradeRequest {
        owner: owner(),
        document_id: DOCUMENT_ID.to_string(),
        source_version_id: 314,
        from,
        to,
    }
}

#[test]
fn convert_message_reads_the_version_and_writes_the_upgraded_key() {
    for (from, to, extension) in [
        (FileType::Ppt, FileType::Pptx, "pptx"),
        (FileType::Doc, FileType::Docx, "docx"),
        (FileType::Xls, FileType::Xlsx, "xlsx"),
    ] {
        let message =
            upgrade_convert_message(&request(from, to), "doc-storage", "job".to_string()).unwrap();

        assert_eq!(message.job_id, "job");
        assert_eq!(message.from_bucket, "doc-storage");
        assert_eq!(message.to_bucket, "doc-storage");
        assert_eq!(message.from_key, format!("{OWNER}/{DOCUMENT_ID}/314"));
        assert_eq!(
            message.to_key,
            format!("{OWNER}/{DOCUMENT_ID}/upgraded.{extension}")
        );
        assert_eq!(message.from_file_type, Some(from));
        assert_eq!(message.to_file_type, Some(to));
    }
}

#[test]
fn convert_message_round_trips_through_json() {
    let message = upgrade_convert_message(
        &request(FileType::Doc, FileType::Docx),
        "doc-storage",
        "job".to_string(),
    )
    .unwrap();

    let json = serde_json::to_value(&message).unwrap();
    assert_eq!(json["from_file_type"], "doc");
    assert_eq!(json["to_file_type"], "docx");
    let parsed: ConvertQueueMessage = serde_json::from_value(json).unwrap();
    assert_eq!(parsed.from_file_type, Some(FileType::Doc));
}

#[test]
fn convert_message_rejects_non_upgrade_targets() {
    assert!(
        upgrade_convert_message(
            &request(FileType::Pdf, FileType::Pdf),
            "doc-storage",
            "job".to_string()
        )
        .is_err()
    );
}

#[test]
fn versions_are_copied_into_document_storage() {
    assert_eq!(
        upgraded_object_destination(
            &owner(),
            DOCUMENT_ID,
            UpgradedObjectDestination::DocumentVersion { version_id: 77 },
            "doc-storage",
            "docx-upload",
        ),
        (
            "doc-storage".to_string(),
            format!("{OWNER}/{DOCUMENT_ID}/77")
        )
    );
}

#[test]
fn word_upgrades_are_staged_in_the_docx_bucket() {
    assert_eq!(
        upgraded_object_destination(
            &owner(),
            DOCUMENT_ID,
            UpgradedObjectDestination::DocxStaging { bom_id: 8 },
            "doc-storage",
            "docx-upload",
        ),
        (
            "docx-upload".to_string(),
            format!("{OWNER}/{DOCUMENT_ID}/8.docx")
        )
    );
}
