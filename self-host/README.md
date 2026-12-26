# Run Seance OS on your computer

Everything runs inside Docker Desktop, on this computer only. Nothing is
reachable from your network or the internet, and nothing outside Docker is
changed.

You need Docker Desktop with 16 GB of memory and about 60 GB of free disk space.
On Windows the memory is the line `memory=16GB` under `[wsl2]` in the file
`.wslconfig` in your user folder.

**Already have Seance?** Use [Upgrade an existing installation](#upgrade-an-existing-installation)
so the old workers stop before the new ones start.

## Start it

Open PowerShell in this folder (`self-host`) and run:

```powershell
docker compose build
docker compose up -d --wait
```

The first command builds the app from source. Allow 30 to 60 minutes on the first
build. The second usually takes about a minute on a fresh installation.
It waits for the databases, both setup jobs and the app's health checks.

Then open **http://localhost:8090**.

## Upgrade an existing installation

Finish any uploads, close the app and keep your current `.env` file, port and
Compose project name. Before updating the checkout, note the revision with
`git rev-parse HEAD`. For the last version before milestone 4 it was `8d873572ab`.
Stop the previous version with `docker compose stop` in `self-host`. Check that
all its containers have stopped before taking an [offline copy](#your-data).

In `self-host`, run the following commands one at a time. Stop on an error.
The first removes this project's containers, including retired workers that
could otherwise take the new app's messages. It keeps the named volumes.

```powershell
docker compose down --remove-orphans
docker compose build
docker compose up -d --wait --remove-orphans
docker compose ps -a
```

Expect 18 running containers and two jobs, `secrets` and `provision`, that
exited with code 0. Reopen the app and reload any old tabs. Check a saved
document, a file download, search and the password vault before retiring a
backup. The data format is unchanged. Leave the old `seance_agent-git` volume
in place.

### Go back to milestone 3

If `provision` reports agent, routine or mailbox data, this installation still
needs the previous services to delete an account safely. Keep the data and go
back. The check looks for any such records, even old ones. Do not clear the
tables or remove volumes to get past the check.

Milestone 4 tags its local images `v1` so the old images are still available.
With a clean checkout, run these commands in `self-host`, substituting the
revision you saved if different. This changes the code you are running.

```powershell
docker compose down --remove-orphans
git switch --detach 8d873572ab
docker compose up -d --no-build --pull never --wait
```

If the old images are missing or you built an earlier untagged milestone 4
revision, rebuild from the old checkout with `docker compose build` before
running `docker compose up -d --wait`. Going back also restores the old
privileged code runner. Return to the updated branch before your next upgrade.

## Sign in

1. Type any email address, for example `me@seance.local`. Nothing is really sent,
   so it does not have to exist.
2. Open **http://localhost:8090/mailpit** in another tab. Every email Seance
   sends lands there, including the one with your code.
3. Type the code. The first time, you also name your workspace.

The same address always opens the same account, and a new address always gets a
workspace of its own. Accounts keep work apart, but they don't keep people out: anyone
who uses this computer can read the codes in the mailbox.

## Everyday commands

Run these in this folder.

| To | Run |
| --- | --- |
| Stop | `docker compose stop` |
| Start again | `docker compose up -d --wait` |
| See what is running | `docker compose ps` |
| Read what one part is saying | `docker compose logs --tail 100 document-storage-service` |
| Rebuild after the code changed | Follow [Upgrade an existing installation](#upgrade-an-existing-installation) |

If you don't stop it, it starts by itself whenever Docker Desktop does.

## Your data

Documents, files, accounts and passwords live in Docker volumes whose names
start with `seance_`. They survive stopping, restarting, rebuilding and
`docker compose down`.

**`docker compose down -v` deletes all of it.** So does removing those volumes
in Docker Desktop. Going back to an older image cannot recover a deleted volume.

For an offline copy, save all the project's volumes together while Seance is
stopped. Keep each volume's name, contents, ownership and permissions. Include
the secrets, file store, vault and both databases from the same stop. Without
the original keys, the vault may be unreadable. Protect the copy like the
workspace itself. A second volume in Docker Desktop will also be lost if you
reset Docker Desktop.

## What does not work

Some features are hidden until a later milestone: [SEANCE.md](../SEANCE.md#v1-scope)
lists them and says how to bring one back. Most of them also need an account with
another company.

These run only in Macro's cloud so far: uploading a whole folder at once (upload the
files in it instead), opening old Word, Excel and PowerPoint files (`.doc`, `.xls`,
`.ppt`; they can be downloaded), and emptying the Trash by itself.
[Found on the way](../docs/seance/later.md) says what each one is missing.

## If something is wrong

- **Port 8090 is taken.** Create a file named `.env` in this folder with the
  line `SEANCE_PORT=8091`, start again and use that number instead. Any free
  number works, except 3000.
- **Building says "Waiting for memory", or stops with "killed" or "signal: 9".**
  Stop Seance and retry when Docker has 12 GB free. A waiting build resumes by
  itself. To limit concurrent builds, use `docker compose --parallel 1 build`.
- **Startup was interrupted.** Run `docker compose up -d --wait` again.
  If setup still fails, check `docker compose logs secrets provision`.
- **A Word file is stuck processing.** After storage is back, run
  `docker compose up -d --wait`. Setup puts files still waiting in staging
  back on the Word queue, even if the original notification was lost.
  If the editor says the file is too large, use **File actions → Download**
  to get the original. Retrying won't change that limit.
- **One part keeps restarting.** `docker compose ps -a` shows which, and
  `docker compose logs --tail 100 <its name>` shows why.

## What runs

Only `web` publishes a port, on this computer's loopback address. No container
runs in privileged mode. Each name below works with `docker compose logs`.

| Containers | Responsibilities |
| --- | --- |
| `web`, `flagpig` | App and reverse proxy, feature switches and saved overrides |
| `authentication-service`, `fusionauth`, `fusionauth-db`, `mailpit` | Accounts, sign-in, separate identity database and local delivery of sign-in codes |
| `document-storage-service`, `sync-service`, `lexical-service` | Workspace APIs and onboarding, durable edits and history, text conversion |
| `workspace` | Live connections, notifications, contacts, static files and upload processing in one Rust process |
| `web-fetch` | Link previews and remote images in one process with no database network or certificate |
| `search-processing-service`, `search` | Read uploaded files, follow edits and maintain the search index |
| `postgres`, `redis`, `kafka`, `localstack`, `openbao` | Workspace records, cache and live connections, event delivery, files and queues and signing keys, password vaults |

The [two shared processes](../tooling/self_host/src/bin) reuse Macro's service
code. Each workspace API keeps its own port and access checks. If a listener,
the upload worker or either contacts worker exits, Docker restarts `workspace`
as a unit and the app reconnects. Word files have a separate queue so slow
imports don't block other files. Setup requeues files still in staging.

## For whoever maintains this

- [docker-compose.yml](docker-compose.yml) lists every container,
  [Caddyfile](Caddyfile) every address, [services.env](services.env) every
  setting that is not secret.
- [init/secrets.sh](init/secrets.sh) makes the installation's credentials in
  `seance_secrets`. Keep the vault, file store and both databases with that
  volume. Stored passwords need the original vault and signing keys.
- [init/provision.py](init/provision.py) brings the database, storage, queues
  and search up to date before every start.
- One full build fills the 20 GB that Docker keeps for reuse by default, so the
  next one can take just as long. `defaultKeepStorage` in Docker Desktop's
  settings, under Docker Engine, raises that limit.
- After taking an update from Macro, run `python self-host/scripts/check-drift.py`
  from the repository root. It lists what Macro added that is missing here.
- Started from Macro's [self-hosting pull request](https://github.com/macro-inc/macro/pull/6046).
