use super::{health, mount_at_root_and_prefix, until_first_exit};
use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use tokio::{sync::oneshot, task::JoinSet};
use tower::ServiceExt;

#[tokio::test]
async fn health_is_reachable_at_root_and_gateway_prefix() {
    for path in ["/health", "/contacts/health"] {
        let response = mount_at_root_and_prefix(health::router())
            .oneshot(
                Request::builder()
                    .uri(path)
                    .method("GET")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();

        assert_eq!(response.status(), StatusCode::OK, "{path}");
    }
}

#[tokio::test]
async fn unprefixed_unknown_path_is_not_rewritten_onto_the_prefix() {
    let response = mount_at_root_and_prefix(health::router())
        .oneshot(
            Request::builder()
                .uri("/missing")
                .method("GET")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();

    assert_eq!(response.status(), StatusCode::NOT_FOUND);
}

/// A worker that runs until aborted. The receiver resolves once it is dropped.
fn spawn_endless(workers: &mut JoinSet<()>) -> oneshot::Receiver<()> {
    let (alive, dropped) = oneshot::channel::<()>();
    workers.spawn(async move {
        let _alive = alive;
        std::future::pending::<()>().await;
    });
    dropped
}

#[tokio::test]
async fn a_returned_worker_fails_the_service_and_cancels_its_sibling() {
    let mut workers = JoinSet::new();
    let sibling = spawn_endless(&mut workers);
    workers.spawn(async {});

    let error = until_first_exit(std::future::pending(), workers)
        .await
        .unwrap_err();

    assert_eq!(error.to_string(), "contacts worker stopped");
    assert!(sibling.await.is_err());
}

#[tokio::test]
async fn a_panicked_worker_fails_the_service_and_cancels_its_sibling() {
    let mut workers = JoinSet::new();
    let sibling = spawn_endless(&mut workers);
    workers.spawn(async { panic!("boom") });

    let error = until_first_exit(std::future::pending(), workers)
        .await
        .unwrap_err();

    assert_eq!(error.to_string(), "contacts worker failed");
    assert!(sibling.await.is_err());
}

#[tokio::test]
async fn a_failed_server_cancels_the_workers() {
    let mut workers = JoinSet::new();
    let worker = spawn_endless(&mut workers);

    let error = until_first_exit(async { Err(anyhow::anyhow!("serve failed")) }, workers)
        .await
        .unwrap_err();

    assert_eq!(error.to_string(), "serve failed");
    assert!(worker.await.is_err());
}
