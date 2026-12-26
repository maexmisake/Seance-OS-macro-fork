# document_storage_service

DSS composes document/item CRUD and cross-entity APIs; domains own policy.
Soup: `crates/graphql/graphql_soup`. Content: `crates/documents/collab_surface`, `services/sync_service`.

## Gotchas
- Dispatch [artifact](../../crates/documents/artifacts/AGENTS.md) hosts before auth and CORS.
- Reuse pools in request loaders. Clear properties before deletion to keep subtype metadata for retries.
- Ordinary Soup reads hit a lagging replica; read-after-write, calendar feed
  and CRM-scoped reads (consent, exclusions, member revocation) use the primary.
  Never retry a replica read on the primary.
- GraphQL refuses programs and every agent-session scope; REST `/items` and
  `/search` hide Macro sign-in emails from programs. A new sharing field must
  join `agent_correlation::context::refuse_sharing`.
- PR detail and Soup hydrate native stacks from PostgreSQL. Resolve optional
  record IDs within the source. Never fetch stacks from GitHub on reads.
- PostHog fails closed: `enable-time-tracking`, `enable-passwords-v1`,
  `enable-crm-thread-exclusions`, `enable-crm-multi-inbox`,
  `enable-crm-phone-numbers` writes (local stacks read them from the flags
  file); `disable-soup-sync-stream` fails open.
  Read `enable-soup-source-items` only at startup.
- Passwords: `OPENBAO_ADDRESS`, `PASSWORDS_JWT_ISSUER` and
  `PASSWORDS_JWT_KMS_KEY_ID` go together (partial config fails startup).
  OpenBao values outlive accounts and memberships.
  Vault actors need `CredentialOrigin::Session` from a human.
  `src/outbound/passwords_channels.rs` checks agent channel access.
  Agent credential delivery drains to `macro.passwords` every 2 s outside V1.
  [Local upgrade](../../infra/local/openbao/README.md#retained-volume-rsa-to-es256-upgrade)
- `/agent-approvals/agent` takes only an agent's API key; card routes a session.
- CORS keeps `x-macro-crm-access-signal` for older bundles only.
- Debug worker stacks are 8 MiB (`src/main.rs`); increase stack size rather
  than boxing futures for room.
- Keep defaults `connection_gateway`, `delete_document_worker` and `location_check` on locally.
- Keep dev primary pool limits in `src/db_pools.rs` (8 GiB shared).
- Folder duplicate/trash/restore/delete run on their own task so a dropped
  request can't stop them partway; realtime nudges follow commits on
  `event_broker_tracker` so shutdown drains them.
- DOCX exports key on part hashes; live exports key on room version and
  `DOCX_EXPORT_REVISION` (bump for new save output). Never reuse id-only
  archives. `/search` & gRPC (`rpc.rs`, :8447) share `search_lanes`.
- A new REST route registers in `src/api/swagger.rs` (query-only schemas
  too), then `bun run gen-api cloud-storage` in `apps/web`.
- `SELF_HOSTED` moves onboarding here from the harness and requires connectors.

## Checks
- `just rust-test -p document_storage_service` (MacroDB and
  Redis via `just run_dbs`, DynamoDB via `just ensure::ensure_dynamodb` here).
