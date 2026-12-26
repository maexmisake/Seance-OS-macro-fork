#![recursion_limit = "256"]

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    macro_entrypoint::MacroEntrypoint::default().init();
    connection_gateway::run().await
}
