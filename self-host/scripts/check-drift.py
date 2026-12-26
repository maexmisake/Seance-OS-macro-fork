#!/usr/bin/env python3
"""Lists what Macro's own local stack has that this one is missing.

Macro describes its local stack in Rust; the files here are written by hand
after it. Run this after taking an update from Macro:

    python self-host/scripts/check-drift.py
"""

import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[2]
HERE = ROOT / "self-host"
LOCAL = ROOT / "tooling/xtask/crates/xtask_local/src/local"

# Left out on purpose.
DEFERRED = {
    "agent_harness_service", "calendar_service", "code_execution_service",
    "email_service", "event_stream_service", "pubsub_workers", "whatsapp_session_service",
}
SHARED = {
    "connection_gateway_service": ("workspace", "connection_gateway"),
    "contacts_service": ("workspace", "contacts_service"),
    "document_upload_finalizer_local_worker": ("workspace", "document_upload_finalizer_handler"),
    "notification_service": ("workspace", "notification_service"),
    "static_file_service": ("workspace", "static_file_service"),
    "image_proxy_service": ("web_fetch", "image_proxy_service"),
    "unfurl_service": ("web_fetch", "unfurl_service"),
}
SKIPPED_ROUTES = {
    "/i": "sends usage tracking to outside companies",
    "/lexical": "the services ask lexical-service directly, and the app never does",
    "/websocket": "the upload queue now handles Word files",
    "/agent-harness": "agents",
    "/ai-editing": "agents",
    "/calendar": "calendar",
    "/cognition": "only onboarding is served, by document storage",
    "/email": "mailboxes",
    "/mcp": "outside clients",
    "/preview": "agent previews",
    "/scheduled-action": "routines",
}
SKIPPED_SETTINGS = {
    "SMTP_HOST": "no outbound mail",
    "SMTP_PORT": "no outbound mail",
    "GMAIL_LABEL_WRITE_BATCHES_ENABLED": "no mailbox workers",
    "GMAIL_GCP_QUEUE": "no mailbox workers",
    "ENABLE_EMAIL_SCHEDULED_QUEUE": "no mailbox workers",
    "ENABLE_GMAIL_OPS_QUEUE": "no mailbox workers",
    "IMAP_CREDENTIAL_KMS_KEY_ID": "no mailbox credentials",
    "EMAIL_SERVICE_CLOUDFRONT_DISTRIBUTION_URL": "no mailbox attachments",
    "EMAIL_SERVICE_CLOUDFRONT_SIGNER_PUBLIC_KEY_ID": "no mailbox attachments",
    "AUTHENTICATION_SERVICE_SECRET_KEY": "only the agent harness uses this alias",
    "FUSIONAUTH_API_KEY": "only the mailbox backfill uses this alias",
    "INTERNAL_CALL_SECRET": "no call transcription",
    "PREVIEW_SSH_HOST_KEY": "no agent previews",
    "TEAMMATES_OPERATOR_KEY": "no teammate runtime",
    "PIPEDREAM_WEBHOOK_SECRET": "no connector webhooks",
    "PIPEDREAM_WEBHOOK_URI": "no connector webhooks",
    "EMAIL_SERVICE_CLOUDFRONT_SIGNER_PRIVATE_KEY": "no mailbox attachments",
    "RUST_MIN_STACK": "only unoptimized builds need it",
    "COMPUTERS_AGENT_EFFECTS": "there are no agent computers here",
    "OTEL_EXPORTER_OTLP_ENDPOINT": "no tracing here",
    "OTEL_RESOURCE_ATTRIBUTES": "no tracing here",
    "OVERRIDE_TELEMETRY_INTAKE_URL": "no tracing here",
    "SYNC_SERVICE_OTEL_EXPORTER_OTLP_ENDPOINT": "no tracing here",
}
# Local additions, including the two dead-letter queues used in Macro's cloud.
OWN_QUEUES = {
    "notification-dlq": "takes a message that failed five times",
    "contacts-dlq": "holds a contact update after an hour of retries",
    "word-upload-queue": "slow imports must not block other uploads",
}

problems = []


def need(condition, problem):
    if not condition:
        problems.append(problem)


def read(path):
    return path.read_text(encoding="utf-8")


def found(pattern, text, at_least):
    """Every match. Too few means Macro reworded the file, not that it's empty."""
    matches = re.findall(pattern, text, re.S)
    if len(matches) < at_least:
        sys.exit(f"Found {len(matches)} matches for {pattern!r}, expected {at_least} or"
                 " more. Macro's files changed shape, so update this script.")
    return matches


inventory = read(LOCAL / "inventory.rs")
resources = read(LOCAL / "resources.rs")
queue_names = dict(found(r'pub (\w+) \{\s*local: "([^"]+)"',
                         read(ROOT / "crates/platform/events/macro_queues/src/lib.rs"), 20))
constants = dict(found(r'const (\w+): &str = "([^"]+)"', resources, 10))
compose = read(HERE / "docker-compose.yml")
build = read(HERE / "images/Dockerfile.services")
caddyfile = read(HERE / "Caddyfile")
created = json.loads(read(HERE / "init/resources.json"))
settings = dict(re.findall(r"^([A-Z0-9_]+)=(.*)$", read(HERE / "services.env"), re.M))
private = set(re.findall(r"^export ([A-Z0-9_]+)=", read(HERE / "init/secrets.sh"), re.M))

# Services, and the address each one answers at.
for service in found(r"RustService \{\n(.*?)\n    \},", inventory, 20):
    if "Mode::Local" not in re.search(r"modes: &\[(.*?)\]", service).group(1):
        continue
    binary = re.search(r'cargo_bin: "(\w+)"', service).group(1)
    if binary in DEFERRED:
        continue
    if binary in SHARED:
        binary, library = SHARED[binary]
        launcher = read(ROOT / f"tooling/self_host/src/bin/{binary}.rs")
        need(f"{library}::" in launcher, f"{binary} does not run {library}")
    need(f"/app/out/{binary}\n" in compose, f"docker-compose.yml does not run {binary}")
    need(re.search(rf"\b{binary}\b", build),
         f"images/Dockerfile.services does not build {binary}")
need("/cognition/onboarding" in caddyfile, "Caddyfile has no onboarding route")
routes = found(r'path_prefix: Some\("([^"]+)"\)', inventory, 10)
special = re.search(r"\.chain\(\[(.*?)\]\)", read(LOCAL / "proxy.rs"), re.S)
routes += found(r'"(/[\w-]+)"', special.group(1) if special else "", 8)
for route in routes:
    need(route in SKIPPED_ROUTES or re.search(rf"{route}(/\*| )", caddyfile),
         f"Caddyfile has no route for {route}")

# Queues, buckets, tables and keys: made by init/provision.py, and named in the
# settings the way the services expect.
expected = {"queues": set(OWN_QUEUES), "buckets": set(), "tables": set()}
wanted = {"WORD_UPLOAD_QUEUE_URL": "http://localstack:4566/000000000000/word-upload-queue"}
lists = resources[resources.index("pub const QUEUES"):]
# Macro's list leaves out the OVERRIDE_ that this setting is only read with.
lists = lists.replace('"STATIC_FILE_SERVICE_S3', '"OVERRIDE_STATIC_FILE_SERVICE_S3')
for name, bindings in found(r"Queue \{[^{}]*?name: ([\w:]+),\s*bindings: &\[(.*?)\],\n    \}",
                            lists, 25):
    queue = queue_names[name.split("::")[1] if "::" in name else "DocumentUploadFinalizerQueue"]
    expected["queues"].add(queue)
    for key, form in found(r'\(\s*([\w:"]+),\s*(Name|Url),?\s*\)', bindings, 1):
        if "::" in key:
            key = "OVERRIDE" + re.sub(r"(?=[A-Z])", "_", key.split("::")[1]).upper()
        address = f"http://localstack:4566/000000000000/{queue}"
        key = key.strip('"')
        if queue not in created["deferred_queues"] or key in settings:
            wanted[key] = queue if form == "Name" else address
for kind, minimum in (("Bucket", 8), ("Table", 3)):
    for name, key in found(rf'{kind} \{{[^{{}}]*?name: ([\w"-]+),\s*env_key: "(\w+)"', lists, minimum):
        name = constants.get(name, name.strip('"'))
        expected[kind.lower() + "s"].add(name)
        if name not in created["deferred_buckets"]:
            wanted[key] = name
for kind, names in expected.items():
    enabled = set(created[kind])
    if kind == "queues":
        deferred = set(created["deferred_queues"])
        need(not enabled & deferred, "init/resources.json: queue both active and deferred")
        need(set(OWN_QUEUES) <= enabled, "init/resources.json: missing self-hosted queue")
        enabled |= deferred
    if kind == "buckets":
        deferred = set(created["deferred_buckets"])
        need(not enabled & deferred, "init/resources.json: bucket both active and deferred")
        enabled |= deferred
    need(names == enabled,
         f"init/resources.json: {kind} differ: {sorted(names ^ enabled)}")
aliases = {value for value in constants.values() if value.startswith("alias/")}
made = {*created["kms"]["encrypt"], *created["kms"]["sign"]}
need(not made.intersection(created["deferred_keys"]), "init/resources.json: key both active and deferred")
made.update(created["deferred_keys"])
need(aliases == made, f"init/resources.json: keys differ: {sorted(aliases ^ made)}")
for key, value in wanted.items():
    need(settings.get(key) == value, f"services.env should have {key}={value}")

# Every other setting: only that it is there.
for key in found(r'env\.insert\(\s*"([A-Z0-9_]+)"\.into\(\)',
                 read(LOCAL / "local_env.rs") + read(LOCAL / "env_layer.rs"), 100):
    need(key in settings or key in private or key in SKIPPED_SETTINGS,
         f"services.env has no {key}")

if problems:
    sys.exit("Missing here:\n" + "\n".join(f"  - {problem}" for problem in sorted(set(problems))))
print("Nothing is missing.")
