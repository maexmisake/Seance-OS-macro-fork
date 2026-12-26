#![recursion_limit = "256"]
#![deny(missing_docs)]
//! Image proxy service library for standalone execution and host composition.

mod api;
mod domain;
mod outbound;

use anyhow::Context;
use axum::Router;
use macro_auth::middleware::decode_jwt::JwtValidationArgs;
use macro_authorization_inbound::MacroAuthorizationState;
use macro_env::Environment;
use utoipa::OpenApi;

pub use api::context::AuthorizationService;

fn build_context(
    authorization_state: MacroAuthorizationState<AuthorizationService>,
    environment: Environment,
    jwt_validation_args: JwtValidationArgs,
) -> anyhow::Result<api::context::ApiContext> {
    let http_client = api::proxy::build_http_client().context("failed to build http client")?;
    let favicon_client =
        outbound::remote_image::build_http_client().context("failed to build favicon client")?;

    Ok(api::context::ApiContext {
        authorization_state,
        environment,
        logo_service: domain::LogoService::new(outbound::FaviconProvider(favicon_client)),
        http_client,
        jwt_validation_args,
    })
}

/// The complete image router, including scope checks. Serve with peer socket information.
pub fn router(
    authorization_state: MacroAuthorizationState<AuthorizationService>,
    environment: Environment,
    jwt_validation_args: JwtValidationArgs,
) -> anyhow::Result<Router> {
    let state = build_context(authorization_state, environment, jwt_validation_args)?;
    Ok(api::app(state))
}

/// Return the OpenAPI specification for the image proxy endpoints.
pub fn openapi() -> utoipa::openapi::OpenApi {
    api::swagger::ApiDoc::openapi()
}

/// Serve the standalone image proxy application on `port`, mounting routes at
/// both `/` and `/image-proxy` along with Swagger UI and CORS.
pub fn setup_and_serve(
    authorization_state: MacroAuthorizationState<AuthorizationService>,
    environment: Environment,
    jwt_validation_args: JwtValidationArgs,
    port: usize,
) -> impl Future<Output = anyhow::Result<()>> + Send {
    setup_and_serve_inner(authorization_state, environment, jwt_validation_args, port)
}

async fn setup_and_serve_inner(
    authorization_state: MacroAuthorizationState<AuthorizationService>,
    environment: Environment,
    jwt_validation_args: JwtValidationArgs,
    port: usize,
) -> anyhow::Result<()> {
    let state = build_context(authorization_state, environment, jwt_validation_args)?;
    api::setup_and_serve(state, port).await
}
