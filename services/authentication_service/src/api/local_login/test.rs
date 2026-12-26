use super::*;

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
