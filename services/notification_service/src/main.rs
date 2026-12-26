#![recursion_limit = "256"]

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    macro_entrypoint::MacroEntrypoint::default().init();
    notification_service::run(None).await
}
