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

Only the current milestone is work. The others are context.

1. Establish the fork (done)
2. **Run it in Docker Desktop on Windows** (current). How to start, stop and
   rebuild it is in [self-host/README.md](self-host/README.md)
3. Cut the app down to V1 scope
4. Consolidate containers and services
5. Stabilize and brand Seance OS V1
6. Deploy to Unraid
7. Introduce agents as teammates
8. Expand features gradually
9. Maintain, and track upstream

What we noticed and left for a later milestone is in
[docs/seance/later.md](docs/seance/later.md).

### V1 scope

- **Keep:** documents, databases, tasks, projects, canvases, spreadsheets, Drive,
  search, snippets, code files, notifications, and the entities, mentions,
  relationships, properties and events that connect them.
- **Defer:** agents, external integrations, email, calendar, calls, forms,
  automations, CRM, collaborative editing.
- **Evaluate when agents are introduced (milestone 7):** channels.
- **Remove:** billing, account managers.
- **Not decided, settle in milestone 3:** passwords, the desktop and mobile apps.

The first four lines are settled. Don't reopen them.

Deferring collaborative editing means hiding multi-user editing. It does not mean
deleting `services/sync_service`: documents are stored through it.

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
```

The last line matters: on a fork, `gh pr create` can otherwise open the pull
request on Macro's repository.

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
   `.cursor/mcp.json` and `opencode.json`. Files we deleted stay deleted.
4. Check that `LICENSE.txt` is unchanged, GitHub Actions is still off and the app
   still starts. Then update the pinned commit above and commit.
5. Open a pull request and merge it with **Create a merge commit**. Squash or
   rebase would make git forget the update and repeat every conflict next time.

Never use **Discard commits** in GitHub's "Sync fork" menu: it deletes our work.

Rehearsed on 23 December 2026 with the 1,048-commit batch and the fork's first
edits: one file conflicted, `CLAUDE.md`, in two places.

## GitHub Actions

Off for the whole repository, on purpose. Leave it off until the plan in
[docs/seance/github-actions.md](docs/seance/github-actions.md) says otherwise.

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
   services without approval.
9. Write "Seance" without an accent, for a reader who is not a developer.

These parts of Macro's guide don't apply here: the `run-ci` label and `CI gate`,
the contributor licence agreement, PostHog, and a postmortem for every fix.
Macro's tool servers (its hosted MCP server, PostHog, GoAlert, Datadog and a local
Grafana) are removed from `.mcp.json`, `.cursor/mcp.json` and `opencode.json`. Only
the local Chrome debugger is left.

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
