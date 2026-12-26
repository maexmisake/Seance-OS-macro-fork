//! The static file service: its HTTP API and the poller of its upload events.
#![recursion_limit = "256"]
#![deny(missing_docs)]

use anyhow::Context;
use macro_auth::middleware::decode_jwt::JwtValidationArgs;

mod api;
mod config;
mod model;
mod service;

use config::Config;

/// Serves the API and runs the workers until serving fails.
///
/// The caller initializes telemetry.
pub fn run(port: Option<usize>) -> impl Future<Output = anyhow::Result<()>> + Send {
    serve(port)
}

async fn serve(port: Option<usize>) -> anyhow::Result<()> {
    let mut config = Config::from_env().context("missing environment variables")?;
    if let Some(port) = port {
        config.port = port;
    }

    let aws_config = macro_aws_config::get_macro_aws_config().await;
    let secretsmanager_client = secretsmanager_client::SecretsManager::new(
        aws_sdk_secretsmanager::Client::new(&aws_config),
    );

    let jwt_validation_args =
        JwtValidationArgs::new_with_secret_manager(config.environment, &secretsmanager_client)
            .await?;

    api::setup_and_serve(config, jwt_validation_args).await
}
