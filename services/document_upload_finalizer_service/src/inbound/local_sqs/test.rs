use super::*;

#[tokio::test]
async fn missing_storage_credentials_do_not_retry_an_already_finalized_upload() {
    announce_content(None, "macro|user@example.com/doc/42")
        .await
        .unwrap();
}

#[test]
fn a_word_queue_without_storage_leaves_the_document_poller_running_alone() {
    let queue = || {
        Some(WordUploadQueueUrl::new_testing(
            "http://localhost:4566/word",
        ))
    };
    assert!(word_queue(queue(), None).is_none());

    let storage = DocumentStorageServiceClient::new("test".into(), "http://localhost:8080".into());
    assert!(word_queue(None, Some(&storage)).is_none());
    assert!(word_queue(queue(), Some(&storage)).is_some());
}
