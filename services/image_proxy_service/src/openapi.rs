fn main() {
    println!(
        "{}",
        image_proxy_service::openapi().to_pretty_json().unwrap()
    );
}
