//! One password account for a self-hosted workspace. FusionAuth owns the
//! password and runs the usual signup hooks.

use super::{
    ApiContext,
    middleware::{self, rate_limit::login_code},
    utils::{create_access_token_cookie, create_refresh_token_cookie, default_redirect_url},
};
use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, Request, State},
    http::{HeaderMap, StatusCode, header},
    middleware::Next,
    response::{IntoResponse, Response},
    routing::{get, post},
};
use fusionauth::{error::FusionAuthClientError, user::create::User};
use macro_auth::middleware::decode_jwt::validate_macro_access_token;
use macro_middleware::tracking::ClientIp;
use shared_types::response::EmptyResponse;
use tower_cookies::{CookieManagerLayer, Cookies};

// Reserve one unique FusionAuth username, but give each new owner a fresh
// id so signup recovery can distinguish retries from a deleted account.
pub(super) const OWNER: &str = "seance-owner";

pub(super) fn router(state: &ApiContext) -> Router<ApiContext> {
    Router::new()
        .route("/setup", get(status).post(setup))
        .route("/password", post(login))
        .layer(DefaultBodyLimit::max(4096))
        .layer(CookieManagerLayer::new())
        .layer(axum::middleware::from_fn_with_state(
            state.authorization_state.clone(),
            middleware::refuse_program_sign_in::handler,
        ))
        .layer(axum::middleware::from_fn(login_deadline))
}

// A stalled identity service must release the setup lock and let the browser retry.
async fn login_deadline(request: Request, next: Next) -> Result<Response, StatusCode> {
    tokio::time::timeout(std::time::Duration::from_secs(60), next.run(request))
        .await
        .map_err(|_| StatusCode::SERVICE_UNAVAILABLE)
}

#[derive(serde::Deserialize)]
struct Credentials {
    username: String,
    password: String,
}

fn username(input: &str) -> Result<String, StatusCode> {
    let name = input.trim();
    if !(1..=32).contains(&name.len())
        || !name
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_'))
    {
        return Err(StatusCode::BAD_REQUEST);
    }
    Ok(name.to_ascii_lowercase())
}

// The workspace keys permissions by email. No mail is sent to this local id.
fn local_address(name: &str) -> String {
    format!("{name}@seance.invalid")
}

fn valid_password(password: &str) -> bool {
    (12..=128).contains(&password.chars().count()) && !password.trim().is_empty()
}

fn check_origin(headers: &HeaderMap, setup: bool) -> Result<(), StatusCode> {
    let expected = default_redirect_url();
    if headers.get(header::ORIGIN).and_then(|h| h.to_str().ok())
        != Some(expected.origin().ascii_serialization().as_str())
        || (setup && expected.host_str() != Some("localhost"))
    {
        return Err(StatusCode::FORBIDDEN);
    }
    Ok(())
}

async fn owner_id(ctx: &ApiContext) -> Result<Option<String>, StatusCode> {
    match ctx.auth_client.get_user_id_by_username(OWNER).await {
        Ok(id) => Ok(Some(id)),
        Err(FusionAuthClientError::UserDoesNotExist) => Ok(None),
        Err(_) => Err(StatusCode::SERVICE_UNAVAILABLE),
    }
}

async fn status(State(ctx): State<ApiContext>) -> Result<impl IntoResponse, StatusCode> {
    Ok((
        [(header::CACHE_CONTROL, "no-store")],
        Json(serde_json::json!({ "setup_required": owner_id(&ctx).await?.is_none() })),
    ))
}

async fn setup(
    State(ctx): State<ApiContext>,
    ip: ClientIp,
    headers: HeaderMap,
    cookies: Cookies,
    Json(input): Json<Credentials>,
) -> Result<Response, Response> {
    check_origin(&headers, true).map_err(IntoResponse::into_response)?;
    let name = username(&input.username).map_err(IntoResponse::into_response)?;
    if !valid_password(&input.password) {
        return Err(StatusCode::BAD_REQUEST.into_response());
    }
    // V1 runs one auth process. Serialize setup here to avoid duplicate signup webhooks.
    static SETUP: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
    let guard = SETUP.lock().await;
    if owner_id(&ctx)
        .await
        .map_err(IntoResponse::into_response)?
        .is_some()
    {
        return Err(StatusCode::CONFLICT.into_response());
    }
    let email = local_address(&name);
    let id = ctx
        .auth_client
        .create_user(
            User {
                email: email.as_str().into(),
                username: Some(OWNER.into()),
                password: input.password.as_str().into(),
                data: None,
            },
            true,
            ip.origin_ip(),
        )
        .await
        .map_err(|error| match error {
            FusionAuthClientError::UserAlreadyExists => StatusCode::CONFLICT.into_response(),
            _ => StatusCode::SERVICE_UNAVAILABLE.into_response(),
        })?;
    drop(guard);
    sign_in(&ctx, cookies, &id, &email, &input.password).await
}

async fn login(
    State(ctx): State<ApiContext>,
    headers: HeaderMap,
    cookies: Cookies,
    Json(input): Json<Credentials>,
) -> Result<Response, Response> {
    check_origin(&headers, false).map_err(IntoResponse::into_response)?;
    let name = username(&input.username).map_err(IntoResponse::into_response)?;
    admit_login(&ctx.macro_cache_client)
        .await
        .map_err(IntoResponse::into_response)?;
    let id = owner_id(&ctx)
        .await
        .map_err(IntoResponse::into_response)?
        .ok_or_else(|| StatusCode::UNAUTHORIZED.into_response())?;
    sign_in(&ctx, cookies, &id, &local_address(&name), &input.password).await
}

async fn admit_login(cache: &macro_cache_client::MacroCache) -> Result<(), login_code::Refused> {
    // The shared counters normalize an address. All names share the same limit.
    login_code::admit(cache, &local_address(OWNER)).await
}

async fn sign_in(
    ctx: &ApiContext,
    cookies: Cookies,
    owner_id: &str,
    email: &str,
    password: &str,
) -> Result<Response, Response> {
    let mut result = ctx.auth_client.password_login(email, password).await;
    // user.create.complete normally registers the owner. It can arrive after setup returns.
    if matches!(result, Err(FusionAuthClientError::UserNotRegistered)) {
        match ctx.auth_client.register_user(owner_id).await {
            Ok(()) | Err(FusionAuthClientError::UserAlreadyRegistered) => {}
            Err(_) => return Err(StatusCode::SERVICE_UNAVAILABLE.into_response()),
        }
        result = ctx.auth_client.password_login(email, password).await;
    }
    let (access, refresh) = result.map_err(|error| match error {
        FusionAuthClientError::IncorrectCode | FusionAuthClientError::UserDoesNotExist => {
            StatusCode::UNAUTHORIZED.into_response()
        }
        _ => StatusCode::SERVICE_UNAVAILABLE.into_response(),
    })?;
    let claims = validate_macro_access_token(&access, &ctx.jwt_args)
        .map_err(|_| StatusCode::SERVICE_UNAVAILABLE.into_response())?;
    if claims.fusion_user_id != owner_id || claims.email != email {
        return Err(StatusCode::UNAUTHORIZED.into_response());
    }
    cookies.add(create_access_token_cookie(&access));
    cookies.add(create_refresh_token_cookie(&refresh));
    Ok(Json(EmptyResponse::default()).into_response())
}

#[cfg(test)]
mod test;
