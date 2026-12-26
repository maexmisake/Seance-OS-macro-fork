#![recursion_limit = "256"]

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    macro_entrypoint::MacroEntrypoint::default().init();
    unfurl_service::run(|_| Ok(axum::Router::new())).await
}
