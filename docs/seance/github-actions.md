# GitHub Actions on this fork

**Decision: off for the whole repository.** The switch is in Settings → Actions →
General. No workflow has ever run here.

Reviewed on 23 December 2026 at the pinned upstream commit. We read all 110
workflow files. What they "would" do is predicted from that, not observed.

## What we inherited

| Group | Files | For this fork |
| --- | --- | --- |
| Useful checks | 14 | Adapt later, see the plan |
| Hosting and deployment | 39 | Keep off. They deploy to Macro's accounts |
| App and SDK releases | 25 | Keep off. They build and publish Macro's apps |
| Team process | 19 | Keep off. Macro's merge queue, labels and contributor agreement |
| Tests for deferred features | 13 | Keep off until we need the feature |

- 83 of the 110 run only on private machines that Macro rents. Here they would
  wait for a machine that never comes.
- They name 28 different secrets. This repository has none, and needs none.
- Macro's own release sync (`sync-public-releases`) refuses to publish unless
  Actions is off on its public repository.

## Why we can't just switch it on

These would act without any secret or private machine:

- `dependabot-auto-merge` merges Dependabot's minor and patch updates straight
  into `main` if Dependabot is on as well. `main` has no protection to stop it.
- `release-sdk` and `publish-sdk` try to publish Macro's package to npm. The first
  starts when the SDK version changes on `main`, which an upstream update can do.
  The second starts on an `sdk-v*` tag. npm should refuse us, but the files don't
  check whose repository they are in.
- `export-ci-telemetry` tries to sign in to Macro's cloud account after other
  workflows finish.
- `ci-gate-reminder` puts a "pending" mark on every pull request, and nothing here
  can clear it.

`dev-deploy-alert` would also run, and fail each time. `sdk-check` would simply
work. Neither does harm.

## Plan

Do this in one pull request, with the first change to app code (about milestone
3). Until then, run checks locally.

1. Delete the inherited files in `.github/workflows`. Git history keeps them.
   Switching them off one by one is not enough: an upstream update can add new
   ones, and those start switched on.
2. Add one workflow of our own, on GitHub's standard `ubuntu-latest` machine, with
   read-only permission and no secrets. Add these checks in this order, each only
   once it passes:

   | Check | Command |
   | --- | --- |
   | Repository rules | `env -u CI python3 checks/run.py` |
   | Web types and style | `bun install --frozen-lockfile && bun run --cwd apps/web type-check && bun run lint:ci` |
   | Known holes in Rust dependencies, weekly | `cargo-deny --all-features --manifest-path Cargo.toml check advisories` |
   | Code rules | `bunx --yes @ast-grep/cli@0.44.1 scan` |

   Only the first has been run so far. It needs `CI` unset, because one check
   otherwise asks for Macro's PostHog key. `lint:ci` compares with `main`, so its
   checkout needs the full git history (`fetch-depth: 0`).
3. Switch Actions on and confirm that only our workflow is listed.

Good to know when doing it:

- Macro runs its full Rust and browser suites on much larger machines than the
  free one. Run those locally, for the code you touch.
- Leave `.github/actions` and `.github/scripts` alone. Tests in `tooling/xtask` read
  them.
- `cargo x workflows --check` will fail, because Macro generates these files from
  Rust code. We don't need it.
- From then on, every upstream merge needs this before step 4 of
  [Taking an update](../../SEANCE.md#taking-an-update), even when git reports no
  conflict. It keeps our folder and drops Macro's changes to it. Then commit.

  ```sh
  git rm -rfq .github/workflows && git checkout origin/main -- .github/workflows
  ```

## All 110 files

**Useful checks (14):** build_web_app, cargo_deny, cargo_deny_advisories,
cargo_workspace_dependency_check, check_generated, check_node_modules_nix,
cloud_storage_tests, code_check_cloud_storage, code_check_conventions,
code_check_proto, code_check_repository, sdk-check, web-app-check-main,
web-app-tests

**Hosting and deployment (39):** agent-runtime-rollout, build-rust-ci-image,
cancel_stuck_cloud_storage_deploys, check_deploy_nix_sources, cleanup_preview,
code_check_infra, deploy-analytics-proxy-dev, deploy-monitoring,
deploy-observability, deploy-openbao, deploy-pulumi-stack, deploy-service-generic,
deploy_ai_editing_worker, deploy_all_services, deploy_fusionauth_instance,
deploy_mcp_chatgpt_worker, deploy_on_push, deploy_sdk_docs, deploy_sync_service,
deploy_transcription_agent, deploy_web_app, deploy_website, dev-deploy-alert,
ensure_daytona_snapshot, export-ci-telemetry, export-datadog-observability,
firecracker-image-rollout, migrate-macro-db, observability_aws,
observability_cluster, observability_image, posthog_flag_drift, pulumi_preview_pr,
push_local_stack_binaries, release-production, reusable_deploy_service,
reusable_preview_service, teammate-runtime-release, web_preview

**App and SDK releases (25):** alert-native-build-failures, android-apk-on-release,
android-play-publish, android-play-release, android-release-drift,
android-release-watch, build_agent_daemon_on_tag, build_appimage_on_tag,
build_cef_codecs, build_desktop_on_tag, build_dmg_on_tag, check_tauri_lockfiles,
desktop-release-watch, desktop_check, desktop_qa_macos, desktop_windows,
ios-app-store-publish, ios-app-store-release, ios-release-drift, ios-release-watch,
ios_preview, publish-android-play, publish-sdk, release-sdk, sync-public-releases

**Team process (19):** assign-author, assign-labels, ci-gate-fork, ci-gate-label,
ci-gate-reminder, cla, dependabot-auto-merge, deploy_cla_worker, main_tests,
native-check-label, pr-ci, pr-privacy-check, release-label-check, train_bisect,
train_coordinator, train_e2e, train_rust, train_static, train_web

**Tests for deferred features (13):** agent_language_check, agent_language_nightly,
captcha_vision_lab, channels_e2e, check_teammate_runtime_version,
code_check_analytics_proxy, code_check_transcription, connectors_e2e, email_e2e,
email_e2e_browser, email_e2e_full_stack, test_macro_box_vm, test_macrod_update
