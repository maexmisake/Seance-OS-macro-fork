use super::*;

macro_env_var::maybe_env_var! {
    struct RedisUrl;
}

#[tokio::test]
async fn the_shared_counter_accepts_the_owner_key() {
    let redis = RedisUrl::new();
    let cache = macro_cache_client::MacroCache::new(
        redis
            .as_ref()
            .and_then(RedisUrl::value)
            .unwrap_or("redis://127.0.0.1:6379"),
    );
    assert_eq!(admit_login(&cache).await, Ok(()));
    let key = local_address(OWNER);
    cache.delete_code_rate_limit(&key).await.unwrap();
    cache.delete_daily_code_rate_limit(&key).await.unwrap();
}

#[test]
fn usernames_have_one_local_identity() {
    assert_eq!(username("  My_Name-1 ").as_deref(), Ok("my_name-1"));
    assert!(username(&"a".repeat(32)).is_ok());
    for invalid in ["", "  ", "a b", "a/b", &"a".repeat(33)] {
        assert_eq!(username(invalid), Err(StatusCode::BAD_REQUEST));
    }
    assert!(username(&local_address("owner")).is_err());
}

#[test]
fn password_bounds_count_characters() {
    assert!(!valid_password(&"é".repeat(11)));
    assert!(!valid_password(&" ".repeat(12)));
    assert!(valid_password(&"é".repeat(12)));
    assert!(valid_password(&"a".repeat(128)));
    assert!(!valid_password(&"a".repeat(129)));
}
