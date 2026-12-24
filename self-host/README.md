# Run Seance OS on your computer

Everything runs inside Docker Desktop, on this computer only. Nothing is
reachable from your network or the internet, and nothing outside Docker is
changed.

You need Docker Desktop with 16 GB of memory and about 60 GB of free disk space.
On Windows the memory is the line `memory=16GB` under `[wsl2]` in the file
`.wslconfig` in your user folder.

## Start it

Open PowerShell in this folder (`self-host`) and run:

```powershell
docker compose build
docker compose up -d --wait
```

The first command compiles everything from source, which takes 30 to 60 minutes.
The second one is done when Seance is ready to use, after about a minute.

Then open **http://localhost:8090**.

## Sign in

1. Choose to continue with email and type any address, for example
   `me@seance.local`. Nothing is really sent, so it does not have to exist.
2. Open **http://localhost:8090/mailpit** in another tab. Every email Seance
   sends lands there, including the one with your code.
3. Type the code.

The same address always opens the same account. Two things to know:

- Accounts keep work apart, but they don't keep people out: anyone who uses this
  computer can read the codes in the mailbox.
- A second address with the same ending, like `you@seance.local`, joins the first
  one's team and sees what that team shares, passwords included. For a separate
  team, use another ending or switch this off: "Allow @seance.local emails to join"
  while making the first team, or later Settings → Members → "Auto-join on domain".

## Everyday commands

Run these in this folder.

| To | Run |
| --- | --- |
| Stop | `docker compose stop` |
| Start again | `docker compose up -d --wait` |
| See what is running | `docker compose ps` |
| Read what one part is saying | `docker compose logs --tail 100 document-storage-service` |
| Rebuild after the code changed | `docker compose stop`, then both commands under "Start it" |

If you don't stop it, it starts by itself whenever Docker Desktop does.

## Your data

Documents, files, accounts and passwords live in Docker volumes whose names
start with `seance_`. They survive stopping, restarting, rebuilding and
`docker compose down`.

**`docker compose down -v` deletes all of it.** So does removing those volumes
in Docker Desktop. There is no backup yet.

## What does not work

These need an account with another company, so they are off: AI (every model),
Google sign-in, Gmail and Google Calendar, sending real email, calls, payments
and phone notifications. The parts of the app that use them are still visible.

These run only in Macro's cloud so far: uploading Word files, searching the text
inside uploaded files (their names are found) and reminders.
[Found on the way](../docs/seance/later.md) says what each one is missing.

## If something is wrong

- **Port 8090 is taken.** Create a file named `.env` in this folder with the
  line `SEANCE_PORT=8091`, start again and use that number instead.
- **Building says "Waiting for memory", or stops with "killed" or "signal: 9".**
  Something else is using Docker's memory. Stop Seance (`docker compose stop`)
  and any other containers. A waiting build goes on by itself; start a stopped
  one again.
- **The very first start was cut off, and now it never gets ready.** Nothing of
  yours is stored yet, so start over: `docker compose down -v`, then
  `docker compose up -d --wait`. Never do this once you have signed in: it
  deletes everything.
- **One part keeps restarting.** `docker compose ps -a` shows which, and
  `docker compose logs --tail 100 <its name>` shows why.

## For whoever maintains this

- [docker-compose.yml](docker-compose.yml) lists every container,
  [Caddyfile](Caddyfile) every address, [services.env](services.env) every
  setting that is not secret.
- Passwords and keys are made on the first start by
  [init/secrets.sh](init/secrets.sh) and live only in the `seance_secrets`
  volume.
- [init/provision.py](init/provision.py) brings the database, storage, queues
  and search up to date before every start.
- One full build fills the 20 GB that Docker keeps for reuse by default, so the
  next one can take just as long. `defaultKeepStorage` in Docker Desktop's
  settings, under Docker Engine, raises that limit.
- After taking an update from Macro, run `python self-host/scripts/check-drift.py`
  from the repository root. It lists what Macro added that is missing here.
- Started from Macro's [self-hosting pull request](https://github.com/macro-inc/macro/pull/6046).
