use std::future::{pending, ready};

use super::*;

#[tokio::test]
async fn a_service_that_returns_fails_the_process() {
    let mut services = JoinSet::new();
    services.spawn(stopped("still running", pending()));
    services.spawn(stopped("contacts service", ready(Ok(()))));

    let error = until_first_exit(pending(), services).await.unwrap_err();

    assert_eq!(error.to_string(), "contacts service stopped");
}

#[tokio::test]
async fn a_service_that_panics_fails_the_process() {
    let mut services = JoinSet::new();
    services.spawn(async { panic!("port taken") });

    assert!(until_first_exit(pending(), services).await.is_err());
}

#[tokio::test]
async fn a_drained_gateway_ends_the_process_cleanly() {
    let mut services = JoinSet::new();
    services.spawn(stopped("still running", pending()));

    assert!(until_first_exit(ready(Ok(())), services).await.is_ok());
}
