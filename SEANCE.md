# Seance OS

Seance OS is a self-hosted workspace where everything links to everything: for
one person now, for people and agents later. It is a modified version of
[Macro](https://github.com/macro-inc/macro), forked in December 2026 under the
same [AGPL-3.0 licence](LICENSE.txt). The git history shows every change.

Macro's own docs still explain the code: [CLAUDE.md](CLAUDE.md),
[docs/](docs/README.md) and [running locally](docs/development/running-locally.md).
Where they disagree with this file, this file wins.

## Direction

The workspace comes first and must work with no agent running. We keep what
Macro already does well, switch off what we don't need, and change it step by
step. Agents come later, as teammates with their own identity, permissions and
responsibilities. Vessel will handle remote machines. Hindsight stays the memory
system.

### Milestones

Milestones 1–5 are complete. V1 runs locally in Docker Desktop. The move to
Unraid has not started. Branding and interface changes can wait.

1. Establish the fork (done)
2. Run it in Docker Desktop on Windows (done). How to start, stop and rebuild it is
   in [self-host/README.md](self-host/README.md)
3. Cut the app down to V1 scope (done)
4. Consolidate containers and services (done). The [V1 stack](self-host/README.md#what-runs)
   has 17 running containers and two setup jobs.
5. Stabilize and prepare V1 (done). See [upgrades and rollback](self-host/README.md#upgrade-an-existing-installation)
   and [backup and recovery](self-host/README.md#your-data).
6. Deploy to Unraid
7. Introduce agents as teammates
8. Expand features gradually
9. Maintain, and track upstream

What we noticed and left for a later milestone is in
[docs/seance/later.md](docs/seance/later.md).

### V1 scope

- **Keep:** Home, Search, Drive, documents, databases, tasks, projects, canvas,
  spreadsheets, snippets, code files, notifications and settings; and what connects
  them: entities, @mentions, backlinks, properties, tags, events, one search, version
  history, split panes and the command palette. Of the settings: Account, Appearance,
  Notifications, Keyboard shortcuts, Tasks and Tags.
- **Defer:** calendar, forms, GitHub reviews, automations, skills, channels (looked at
  again in milestone 7), agents, email, calls, CRM, scheduling and WhatsApp;
  collaborative editing, advanced sharing, automatic tagging and AI memory. Of the
  settings: usage limits, downloads, teams, external integrations, machines, MCP
  server, API keys and bots.
- **Remove:** billing, account managers and the limits of Macro's paid plans.
- **Not decided:** passwords, the desktop and mobile apps. They stay as they are.

The first three lines are settled. Don't reopen them. The undecided Passwords
feature is the vault. [Workspace sign-in](self-host/README.md#sign-in) uses
one local username and password.

Left out along the way, because they need something that is deferred, missing or not
ready: making slides, Photoshop, Figma and Illustrator files (uploaded ones open),
changing an uploaded Excel file itself (it opens, and a spreadsheet can be made from it),
task statuses of your own besides Macro's seven, GIF search, uploading a whole folder at
once, and webhooks (addresses through which another app adds rows to a database).

The source for deferred features stays in the repository. The three switches below
control the app. The [self-hosted stack](self-host/README.md#what-runs) builds only
the services V1 uses. Before bringing a feature back, check its services and queues in
[later.md](docs/seance/later.md#when-a-hidden-feature-comes-back).

| Switch | What it does |
| --- | --- |
| `VITE_SEANCE_OFF` in [Dockerfile.web](self-host/images/Dockerfile.web) | Leaves features out of the app. Take a name out and rebuild. [seanceScope.ts](apps/web/src/lib/core/constant/seanceScope.ts) lists the names; new code asks it with `hasFeature` |
| `SELF_HOSTED` in [services.env](self-host/services.env) | Private teams, no plan limits, support channel or sample documents. Document storage handles onboarding. Account cleanup and background work use only V1 services |
| `FLAGPIG_OFF` in [docker-compose.yml](self-host/docker-compose.yml) | Macro's own switches. Needs no rebuild |

Without them nothing is hidden. Macro's own tests run that way.

Deferring collaborative editing means hiding multi-user editing. It does not mean
deleting `services/sync_service`: documents are stored through it.

Keep the internal team record, events, contacts, notification delivery and
document sync running. The personal workspace depends on them. Create the
owner on localhost before enabling
[private access](self-host/README.md#access-from-another-device).
Changing the live installation requires
separate approval from merging a pull request.

## Upstream baseline

| | |
| --- | --- |
| Upstream | `macro-inc/macro`, branch `main` |
| Pinned commit | `2d86135ba261d804377744ce93f55b950b24a2a0` |
| Dates | committed 14 December 2026, published and taken 23 December 2026 |
| Check it | `git merge-base main upstream/main` prints the pinned commit |

What to know about upstream:

- Macro now works in a private repository and publishes to the public one in
  large batches. The last one was 1,048 commits. Expect few, big updates.
- Pin commits, not release tags. Every public tag from `v2026.12.10.0` to
  `v2026.12.18.0` points at the same older commit, not at the code it shipped.
- Pull request numbers in upstream commits after 8 December 2026 belong to the
  private repository. They don't match public pull requests.

### Once per clone

```sh
git remote add -t main --no-tags upstream https://github.com/macro-inc/macro.git
git remote set-url --push upstream DISABLED
gh repo set-default maexmisake/Seance-OS-macro-fork
git config user.email "$(gh api user --jq '"\(.id)+\(.login)@users.noreply.github.com"')"
cp .githooks/pre-push .git/hooks/pre-push
```

The third line matters: on a fork, `gh pr create` can otherwise open the pull
request on Macro's repository. The last two keep private email addresses out of this
public repository: [Merging a pull request](#merging-a-pull-request).

### Taking an update

Update between milestones, or when we want a specific fix. Not on a schedule.

1. Look before merging. `merge-tree` lists the conflicts without changing any file
   or branch.

   ```sh
   git fetch origin main
   git fetch upstream main
   git merge-tree --write-tree --name-only --messages origin/main upstream/main
   git diff --stat origin/main...upstream/main -- LICENSE.txt CLAUDE.md docker docs/development
   ```

2. Merge on a branch.

   ```sh
   git switch --no-track -c seance/upstream-YYYY-MM-DD origin/main
   git merge --no-ff upstream/main
   ```

3. Resolve conflicts. In `CLAUDE.md`, `README.md` and `.gitattributes`, take Macro's
   new version and put our edits back. Keep our version of `.mcp.json`,
   `.cursor/mcp.json` and `opencode.json`. Files we deleted stay deleted. For
   `.github/workflows`, run the command in
   [github-actions.md](docs/seance/github-actions.md#after-every-update-from-macro),
   conflict or not.

   In all other code, take Macro's version and put our changes back.
   `git diff <pinned commit> origin/main -- <file>` shows them: mostly the check for
   hidden features, sometimes a fix. Hardly any test notices a lost check: the feature
   just shows again. So compare our changes before and after, in Git Bash, and look at
   every file this names:

   ```sh
   ours="apps crates infra packages services"
   diff <(git diff --numstat <pinned commit> origin/main -- $ours) \
     <(git diff --numstat upstream/main -- $ours)
   ```

   Macro may also have added a feature we defer: give it a name in `seanceScope.ts`, or
   hide it under one that is there.
4. Check that `LICENSE.txt` is unchanged, GitHub Actions is still off and the app
   still starts. Then update the pinned commit above and commit.
5. Open a pull request and [merge it](#merging-a-pull-request). Squash or
   rebase would make git forget the update and repeat every conflict next time.

Never use **Discard commits** in GitHub's "Sync fork" menu: it deletes our work.

Rehearsed in December 2026 with the 1,048-commit batch. With the fork's first edits,
one file conflicted: `CLAUDE.md`. With milestone 3 it is about 65 files besides the
workflow files, most of them in `apps/web/src`.

## GitHub Actions

One small workflow of our own is ready. Actions itself stays off for the whole
repository until the owner says yes:
[docs/seance/github-actions.md](docs/seance/github-actions.md).

## Working rules

For every agent working here. They come from what slowed V2 down.

1. Progress is what the owner can open and use, not pull requests, tests or
   reports.
2. Use what Macro already has before building anything. No rewrites, new
   frameworks or abstractions for later.
3. Finish the current milestone, then stop. Reopen a settled decision only with
   new evidence.
4. Switch a feature off before deleting it. Add files rather than editing
   Macro's: every Macro file we edit can conflict in the next update.
5. Try the risky part for real, in small, before building on it. Check a limit
   before claiming it.
6. One agent leads and edits. The reviewer gets a committed diff and only reads.
   Two agents never edit the same files.
7. Run the checks that cover your change, once. No test campaigns.
8. Work on a branch and open the pull request against this fork's `main`. Never
   force-push. Never deploy, add secrets or connect one of Macro's hosted
   services without approval. Merge only [as described below](#merging-a-pull-request).
9. Write "Seance" without an accent, for a reader who is not a developer.

These parts of Macro's guide don't apply here: the `run-ci` label and `CI gate`,
the contributor licence agreement, PostHog, a postmortem for every fix, and
`just x workflows`, which would write Macro's workflow files again.
Macro's tool servers (its hosted MCP server, PostHog, GoAlert, Datadog and a local
Grafana) are removed from `.mcp.json`, `.cursor/mcp.json` and `opencode.json`. Only
the local Chrome debugger is left.

### Merging a pull request

Never use GitHub's merge button, `gh pr merge`, GitHub's API or a merge tool such as
T3's `pull_request_merge`. GitHub then writes the merge commit itself and can put the
owner's private email address in it, for everyone to see. That happened with pull
request 3.

Once the owner approves, merge here and push:

```sh
git fetch origin && git switch main && git merge --ff-only origin/main
git merge --no-ff -m "Merge pull request #<number> from <branch>" origin/<branch>
git push origin main
```

The push first runs [.githooks/pre-push](.githooks/pre-push). It stops if a new commit
names an author, committer or co-author with anything but a no-reply address. Correct
the commit then; never skip the check with `--no-verify`. GitHub marks the pull request
as merged by itself.

### On Windows

- Git can only create symlinks when Windows Developer Mode is on. Without it,
  `AGENTS.md`, `.claude/skills` and about 960 other links are one-line text files
  that name their target. Open the target: `CLAUDE.md`,
  `.agents/skills/<name>/SKILL.md`.
- Macro's repository checks expect Linux, and several fail on Windows whatever you
  change. Run them on your last commit in Docker, from Git Bash:

  ```sh
  git archive HEAD | docker run --rm -i python:3.12-bookworm sh -c 'mkdir /r && cd /r &&
    tar x && git init -q && git add -Af && python3 checks/run.py'
  ```
