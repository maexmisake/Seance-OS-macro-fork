//! Link previews and image downloads share a listener and sign-in verification.

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    macro_entrypoint::MacroEntrypoint::default().init();
    unfurl_service::run(|state| {
        let images = image_proxy_service::router(
            state.authorization_state.clone(),
            state.environment,
            state.jwt_validation_args.clone(),
        )?;
        Ok(axum::Router::new().nest("/image-proxy", images))
    })
    .await
}
