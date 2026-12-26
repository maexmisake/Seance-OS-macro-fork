use super::*;
use tokio::sync::oneshot;

#[tokio::test(start_paused = true)]
async fn redis_loops_stop_on_drain_without_stopping_the_seen_recorder() {
    let background = TaskTracker::new();
    let shutdown = CancellationToken::new();
    let stopping = shutdown.child_token();
    let (started, has_started) = oneshot::channel();
    let (held, dropped) = oneshot::channel::<()>();

    spawn_until_shutdown(&background, &stopping, async move {
        let _held = held;
        started.send(()).unwrap();
        std::future::pending::<()>().await
    });
    has_started.await.unwrap();
    background.close();
    assert!(!background.is_empty());

    stopping.cancel();
    tokio::time::timeout(DRAIN_TIMEOUT, background.wait())
        .await
        .expect("the task stops once shutdown fires");
    assert!(!shutdown.is_cancelled());
    assert!(dropped.await.is_err(), "the task's state was dropped");
}
