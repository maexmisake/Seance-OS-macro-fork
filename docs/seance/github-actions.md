# GitHub Actions on this fork

**Off for the whole repository until the owner says yes.** The switch is in
Settings → Actions → General. No workflow has ever run here.

## The one workflow we have

[`checks.yml`](../../.github/workflows/checks.yml) runs on GitHub's free machines,
may only read the repository and uses no secrets.

| Check | When | Command |
| --- | --- | --- |
| Repository rules | Pull requests and `main` | `env -u CI python3 checks/run.py` |
| Style | Pull requests and `main` | `bun run lint:ci` |
| Code rules | Pull requests and `main` | `bunx --yes @ast-grep/cli@0.44.1 scan` |
| Web types | Pull requests and `main` | `bun run --cwd apps/web type-check` |
| Known holes in Rust dependencies | Mondays | `cargo-deny --all-features --manifest-path Cargo.toml check advisories` |

All five passed on 24 December 2026 in containers on our own computer. They have not
run at GitHub yet.

- The repository rules need `CI` unset, because one of them otherwise asks for
  Macro's PostHog key.
- Style compares with `main`, so its checkout needs the full git history.
- The type check first compiles the parts of the app that are written in Rust,
  because their types are made on the way. That is slow, so the result is kept until
  those parts change.
- Macro runs its full Rust and browser suites on much larger machines than the free
  one. Run those on our own computer, for the code you touch.

## Switching it on

1. Settings → Actions → General → allow actions and reusable workflows.
2. Open the Actions tab and check that **Checks** is the only workflow listed.
3. Start it once by hand (**Run workflow**) and look at the result.

## After every update from Macro

We deleted Macro's 110 workflow files; git history keeps them. 39 deploy to Macro's
accounts, 25 release its apps, and some act without any secret: one merges Dependabot
pull requests straight into `main`, two try to publish Macro's package to npm.

An update can bring new ones, and those start switched on. So run this before step 4
of [Taking an update](../../SEANCE.md#taking-an-update), even when git reports no
conflict. It keeps our folder and drops Macro's changes to it. Then commit.

```sh
git rm -rfq .github/workflows && git checkout origin/main -- .github/workflows
```

Leave `.github/actions` and `.github/scripts` alone: tests in `tooling/xtask` read
them. `cargo x workflows --check` fails, because Macro makes its workflow files from
Rust code. We don't need it.
