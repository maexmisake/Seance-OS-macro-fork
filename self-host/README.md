# Run Seance OS on your computer

Seance runs in Docker Desktop. Only this computer can connect by default.
The app and files use one port. No mailbox or hosted account is required.

Use a recent Docker Desktop with Linux containers, 16 GB of memory and about
60 GB of free disk space. On Windows, set `memory=16GB` under `[wsl2]` in
`.wslconfig` in your user folder if needed. Backup and restore use Python 3.11
or later on the host, with no extra packages.

Run the PowerShell commands from **this folder** (`self-host`). Run one line
at a time and stop on an error. The examples use the default project
`seance`. If you already use a different name, keep it for every command,
including backups. Set `COMPOSE_PROJECT_NAME` in your private `.env` or use
`docker compose -p NAME` and `--project NAME` with the backup tool.
Environment variables in PowerShell take precedence over `.env`. Use a
fresh shell if a changed port or address does not take effect.

## Start it

For an existing installation, follow [the upgrade steps](#upgrade-an-existing-installation)
instead. For a new one, start Docker Desktop, then run

```powershell
docker compose config --quiet
docker compose --parallel 1 build
docker compose up -d --wait --no-build
docker compose ps -a
```

The first build downloads dependencies and may take an hour. Expect 17 running
containers and two setup jobs, `secrets` and `provision`, both exited with
code 0. Open **http://localhost:8090**. If the port is taken, put
`SEANCE_PORT=8091` in `.env` before starting and use that port everywhere.
Avoid port 3000, which the development tools reserve.

## Sign in

1. On the host, open **http://localhost:8090** and create the owner before
   setting up private access. The first person who completes this step owns
   the workspace. Use a trusted computer and keep the Docker socket private.
2. Choose a username of 1–32 letters (A–Z), numbers, underscores or hyphens.
   Case does not matter. Choose and confirm a password of 12–128 characters.
   Keep it in a password manager outside Seance. There is no email reset.
3. Choose **Create account** and finish the existing workspace setup.
   Registration closes. The next sign-in uses the same username and password.

The browser stays signed in across restarts. A session expires after 30 days
without refresh. Use **Settings → Account → Log out** to end it on that device.
Deleting the owner account removes its workspace and reopens setup on
localhost. Logging out keeps the account and does not reopen setup.
The local identity server stores a salted password hash. Seance still uses
an internal address ending in `@seance.invalid` for permissions. It sends no mail.

## Upgrade an existing installation

**Coming from email codes?** Start a fresh workspace. There is no account
migration. Back up and stop the old project using its own revision. Record its
name and keep its volumes and images. In the new checkout, set a different,
unused `COMPOSE_PROJECT_NAME` in `.env`, for example `seance-personal`, then
follow [Start it](#start-it). Keep that project name for future commands.
To go back, stop the new project, switch to the saved revision and use the
old project name explicitly. Never start the old code on the new volumes.

For updates between password-based versions, keep the same project name.

Finish uploads, let edits save, and close all tabs on every device. If your
browser warns that work is still being saved, stay on the page. Save your
`.env` privately and record the current revision and project name with your
backup. Keep the old images until the update is verified.

1. Start on a clean checkout of the fork's `main`. Check the revision and
   stop the old containers. `docker compose ps` should show none running.

   ```powershell
   git status --short --branch
   $previous = git rev-parse HEAD
   $previous
   docker compose stop
   docker compose ps
   ```

2. Back up the stopped workspace **before changing the checkout**. Choose
   a fresh folder outside the checkout on a private drive. After the update
   is approved and merged, get the new files.

   ```powershell
   $backup = "D:\Seance backups\before-$previous"
   python scripts/backup.py save "$backup"
   git pull --ff-only origin main
   docker compose config --quiet
   ```

3. After the tool reports a complete backup, remove old containers and build.
   This removes retired workers that could consume the new app's messages.
   The named volumes remain in place.

   ```powershell
   docker compose down --remove-orphans
   docker compose --parallel 1 build
   docker compose up -d --wait --no-build --remove-orphans
   docker compose ps -a
   ```

4. Check the container count and setup exit codes. In a fresh browser profile,
   sign in with your username and password. Reopen a document and its history, check a
   spreadsheet calculation and a database row, search for a saved phrase,
   download a file and verify a known vault entry. Check that a new edit
   survives a reload. Keep the backup even after these checks pass.

### Roll back to the previous version

Use these steps only between versions with compatible data and sign-in.
For the earlier email-code releases, use their own checkout and project.

Stop the private proxy first if configured. Save a second offline copy of
any new work before rolling back. If you opened a new PowerShell session,
set `$previous` to the saved revision first.

```powershell
docker compose stop
python scripts/backup.py save "D:\Seance backups\before-rollback"
docker compose down --remove-orphans
git switch --detach $previous
docker compose up -d --wait --no-build --pull never
docker compose ps -a
```

If an image is missing, run `docker compose --parallel 1 build` from the
old checkout, then `docker compose up -d --wait --no-build` with network
access to fetch any missing third-party images. Verify the same saved items. To move forward
again, stop it and switch back to `main` before following the upgrade steps.
For damaged data or an incompatible release, [restore the matching backup](#restore-a-backup)
under a new project name. Changing the code alone cannot undo data loss.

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

The ten active named volumes hold files, both databases, document rooms and
history, queues, search, cache, flag settings, the password vault and the
installation's keys. A normal `docker compose down` preserves them.
**Never use `docker compose down -v` or prune these volumes.** Leave any old
`seance_agent-git` volume and earlier backup volumes alone. They are outside
the active set.

### Make an offline backup

Close the app everywhere and let saves and uploads finish. Use a new path on
a private, preferably encrypted drive outside Docker Desktop and the checkout.
Do not start or recreate containers during the copy.

```powershell
docker compose stop
docker compose ps
python scripts/backup.py save "D:\Seance backups\daily-01"
docker compose up -d --wait --no-build
```

The tool refuses a running workspace and an existing destination. Keep
`workspace.tar.gz` and `manifest.json` together. Record `git rev-parse HEAD`
and keep your private `.env` alongside them. The archive includes the signing
keys and vault data in one snapshot. **It is not encrypted.** Restrict access
as carefully as you would to the running workspace. A second copy on another
disk protects against disk failure. Test a restore before relying on it.

### Restore a backup

Use only a trusted copy. The checksum detects damage, but anyone able to
replace both files could make them agree. Use a new project name, even if the
old workspace is stopped. Leave the original volumes intact.

1. Stop the original installation. Keep the private proxy off while checking
   recovery. Temporarily comment out `SEANCE_URL` in `.env` and unset it in
   your shell so localhost will open the recovered copy. Use the backup tool
   from the release that made the archive.

   ```powershell
   python scripts/backup.py restore "D:\Seance backups\daily-01" --project recovered
   ```

   The tool checks the checksum and volume set before creating volumes, then
   compares the extracted contents with the archive. It leaves the project
   stopped. If interrupted, **do not start the incomplete project**. Investigate
   the failure and retry with another unused name. Never remove the recovery
   marker to force a start.

2. Use the checkout matching the backed-up data and its sign-in method.
   Image names include the project name, so build for the new project.

   ```powershell
   docker compose -p recovered --parallel 1 build
   docker compose -p recovered up -d --wait --no-build
   docker compose -p recovered ps -a
   ```

3. Perform the same checks as after an upgrade. Use a fresh browser profile so
   it cannot show cached work from the original. Continue using `-p recovered`
   for this installation and `--project recovered` for its backups. Never edit
   both copies expecting them to synchronize. Once you have chosen which copy
   to keep, [restore private access](#access-from-another-device) for that
   project only.

## Access from another device

Keep the published port on `127.0.0.1`. **Do not publish port 8090 on the LAN
or internet.** Create the owner on localhost first. The local file store
assumes a trusted owner. A password alone cannot protect every file URL.

For your own devices, use an authenticated HTTPS reverse proxy on the same
host. Require a trusted device certificate or an equivalent private access
policy on **every path**, including files and WebSockets. Restrict the proxy
listener to your private network. The device must trust the server certificate
and resolve the chosen name to that listener.

For example, a separate Caddy proxy running on the host can use this site
once you have set up private DNS, firewall rules and a device certificate
authority. Replace the example name and path. Keep the device CA private key
off the proxy. The trust pool needs only the public CA certificate.

```caddyfile
https://workspace.test {
    tls internal {
        client_auth {
            mode require_and_verify
            trust_pool file /path/to/trusted-device-ca.pem
        }
    }
    reverse_proxy 127.0.0.1:8090
}
```

Install the proxy's server CA certificate and the individual device identity
on each trusted device. Other proxies must preserve the original `Host`,
support WebSocket upgrades and pass through cookies and authorization headers.

Set **one** address in `self-host/.env` and recreate the services with
`docker compose up -d --wait --no-build`. Use a lowercase HTTPS name without
a path, trailing slash or default `:443`. Include a nonstandard port if used.

```dotenv
SEANCE_URL=https://workspace.test
```

The local app now redirects to that address. Sign in with the same username
and password. The private address permits flag reads but denies changes.
Confirm an untrusted device cannot connect. On a trusted device, open a
document, edit it, reload it and upload a file. Check that copied links use
the private address. Remove `SEANCE_URL` and recreate the services to return to
local use. No proxy, certificate or network change is made by the installer.

## What does not work

[SEANCE.md](../SEANCE.md#v1-scope) lists the features left out. Upload files
individually or in batches. Whole folders and previews of legacy Office
formats (`.doc`, `.xls`, `.ppt`) are unavailable. Convert an uploaded Excel
workbook to edit a copy. PDF annotations stay in the workspace when you
download the original. Empty Trash manually.

If a browser warns about an unfinished save, stay on the page. After a failed
code-file save, keep the editor open. It retries once after five seconds and
when the browser comes back online. To retry manually, click in the editor
and then outside it.

If you see **Leave with unsaved changes?**, choose **Keep editing** to
stay in the file. If the file closes and the last save fails, choose
**Download draft** to keep a plain-text copy. Check the download before
choosing **Discard draft**. You can download it again while the notice is
open. The draft is held in memory for that login only. Dismissing the
notice, signing out or force-closing the browser can lose it.
If sign-out warns about unsaved edits, choose **Cancel** and finish
saving or download the draft first. A new login cannot recover it.
See [remaining limits](../docs/seance/later.md).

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
| `authentication-service`, `fusionauth`, `fusionauth-db` | Owner setup, local password sign-in, session cookies and the separate identity database |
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
  `seance_secrets`. Only setup sees the whole volume. Each reader gets its
  own read-only directory. Keep the vault, file store and both databases
  with that volume. Stored passwords need the original vault and signing keys.
- [init/provision.py](init/provision.py) brings the database, storage, queues
  and search up to date before every start.
- One full build fills the 20 GB that Docker keeps for reuse by default, so the
  next one can take just as long. `defaultKeepStorage` in Docker Desktop's
  settings, under Docker Engine, raises that limit.
- After taking an update from Macro, run `python self-host/scripts/check-drift.py`
  from the repository root. It lists what Macro added that is missing here.
- Started from Macro's [self-hosting pull request](https://github.com/macro-inc/macro/pull/6046).
