//! The self-hosted process: the gateway together with the notification, contacts
//! and static file services and the document upload finalizer.
//!
//! Each service keeps its own listener and its own auth layers. The gateway
//! listens on `PORT`, which every service reads, so the others get fixed ports.
#![recursion_limit = "256"]

use std::sync::Arc;

use anyhow::{Context, Result, anyhow};
use document_upload_finalizer_handler::{AppContext, inbound::local_sqs::run_local_sqs_worker};
use tokio::task::JoinSet;

#[cfg(test)]
#[path = "workspace/test.rs"]
mod test;

const NOTIFICATION_PORT: usize = 8081;
const CONTACTS_PORT: usize = 8082;
const STATIC_FILE_PORT: usize = 8083;

#[tokio::main]
async fn main() -> Result<()> {
    macro_entrypoint::MacroEntrypoint::default().init();

    let mut services = JoinSet::new();
    services.spawn(stopped(
        "notification service",
        notification_service::run(Some(NOTIFICATION_PORT)),
    ));
    services.spawn(stopped(
        "contacts service",
        contacts_service::run(Some(CONTACTS_PORT)),
    ));
    services.spawn(stopped(
        "static file service",
        static_file_service::run(Some(STATIC_FILE_PORT)),
    ));
    services.spawn(stopped("document upload finalizer", async {
        let context = Arc::new(AppContext::from_env().await?);
        run_local_sqs_worker(context).await
    }));

    until_first_exit(connection_gateway::run(), services).await
}

/// Waits for a service that should never return and says why it did.
async fn stopped(name: &'static str, service: impl Future<Output = Result<()>>) -> anyhow::Error {
    match service.await.context(name) {
        Ok(()) => anyhow!("{name} stopped"),
        Err(error) => error,
    }
}

/// Only the gateway handles the shutdown signal, so only its end can be a clean
/// one. The others keep running while it drains.
async fn until_first_exit(
    gateway: impl Future<Output = Result<()>>,
    mut services: JoinSet<anyhow::Error>,
) -> Result<()> {
    tokio::select! {
        drained = gateway => drained,
        Some(exit) = services.join_next() => Err(exit.unwrap_or_else(anyhow::Error::from)),
    }
}
