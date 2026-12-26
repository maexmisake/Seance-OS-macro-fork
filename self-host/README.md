# Run Seance OS on your computer

Seance runs in Docker Desktop. Only this computer can connect by default.
The app, sign-in mailbox and files use one port. No hosted account is required.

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

The first build downloads dependencies and may take an hour. Expect 18 running
containers and two setup jobs, `secrets` and `provision`, both exited with
code 0. Open **http://localhost:8090**. If the port is taken, put
`SEANCE_PORT=8091` in `.env` before starting and use that port everywhere.
Avoid port 3000, which the development tools reserve.

## Sign in

1. Type an address you will remember. It need not be a real email address.
2. On the host, open **http://localhost:8090/mailpit/** in another tab.
3. Enter the code in the app. On first use, name your workspace.

The same address opens the same account. A new address creates a separate
workspace. Anyone with access to the local mailbox can sign in. Use a trusted
computer. Keep the mailbox and the Docker socket private.

## Upgrade an existing installation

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

2. After the update is approved and merged, get the new files. This also
   supplies the backup tool if you are upgrading from milestone 4. The ten
   active volumes have the same names in both releases. Back up the stopped
   workspace **before starting anything**. Choose a fresh folder outside the
   checkout on a private drive.

   ```powershell
   git pull --ff-only origin main
   docker compose config --quiet
   $backup = "D:\Seance backups\before-$previous"
   python scripts/backup.py save "$backup"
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
   sign in with your usual address. Reopen a document and its history, check a
   spreadsheet calculation and a database row, search for a saved phrase,
   download a file and verify a known vault entry. Check that a new edit
   survives a reload. Keep the backup even after these checks pass.

For subsequent updates, take the [offline backup](#your-data) **before**
changing the checkout if the incoming release changes storage or volume names.

### Roll back to milestone 4

The upgrade from milestone 4 keeps the data format and original keys. The
new local images use `v1.1`, preserving the earlier `v1` tags. For this
specific pair of releases, the old code can reopen the upgraded volumes.

Stop the private proxy first if configured. Save a second offline copy of
any new work before rolling back. If you opened a new PowerShell session,
set `$previous` to the saved revision first. For the milestone 4 release,
run `$previous = "54ef36fe6e"`.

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
access to fetch any missing third-party images. Use localhost only on
milestone 4. Verify the same saved items. To move forward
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

2. Use the checkout matching the backed-up data. For a pre-upgrade milestone 4
   backup, restore with the new tool first, then switch to the saved old revision.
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
or internet.** The local file store assumes a trusted owner. An account code
alone is insufficient protection for this installation.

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

The local app now redirects to that address. Sign in from the device and read
the code **on the host** at `http://localhost:8090/mailpit/`. The private address
permits the app to read flags but denies the mailbox and flag administration.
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
