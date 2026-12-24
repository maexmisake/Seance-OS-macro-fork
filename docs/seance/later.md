# Found on the way, for later milestones

Noticed while getting Seance to run on one computer (milestone 2, December
2026). Nothing here stops you from using it. Delete an entry once it is done.

## Does not work here yet

Macro runs these five in its cloud, and its own local setup leaves them out too.

| What you notice | What is missing |
| --- | --- |
| Uploading a Word file does nothing | `services/docx_unzip_service`, and the real job service: `services/websocket_service` is only a stand-in |
| Search finds an uploaded file by its name, not by the text inside | `services/search_upload_service`. The search service itself can already read the files |
| Reminders never go off | A message on `reminder-dispatch-queue` once a minute |
| An HTML page made in the app has no preview | An address of its own, set with `OVERRIDE_ARTIFACT_CONTENT_URL` |
| A company's logo cannot be set from a file (CRM) | The services read the picture at `OVERRIDE_STATIC_FILE_SERVICE_URL`, where only Macro's cloud has it. Our proxy does have it, at `http://web/static-file`; the app was not tried with that yet |

## Milestone 3: cut down to V1

- Start with the one small workflow planned in [github-actions.md](github-actions.md).
  Milestone 2 changed a single line of app code, so its checks were run by hand.
- Many features can be switched off without touching code: add their names to
  `FLAGPIG_OFF` in [docker-compose.yml](../../self-host/docker-compose.yml). All 220
  switches are in `feature-flags.json`. We run with Macro's choices for its own
  developers, which has 144 of them on.
- The app is Macro's development build. That is where the "Bypass" button and the
  `[L:0]` in the tab title come from.
- The welcome pages are Macro's marketing, prices included. They also ask GitHub
  for Macro's star count, the only outside address we saw the browser contact.
- The image service fetches the logos on the integrations page from
  `assets.pipedream.net`.
- When you make a team, "Allow @… emails to join" is on: everyone who signs up with
  the same address ending gets in and sees the team's passwords. Off is the safer
  start for a private Seance.
- Every new account gets Macro's sample documents and a "Macro Support" channel.
  Nobody reads it.
- Accounts are on Macro's Free plan, with its limits (5 GB of files), until billing
  is removed.

## Milestone 4: fewer containers

- `code-execution-service` runs code written by AI and is the only container with
  full rights over the machine Docker runs on. Nothing uses it without agents.
- `sync-service` and `ai-editing-worker` are made for Cloudflare. Here they run in
  its developer tool, `wrangler dev`.
- LocalStack stands in for Amazon's storage, queues and keys. Its free edition
  stopped at version 4.14.0, so it gets no more fixes.
- `whatsapp-session-service`, `calendar-service`, `email-service` and
  `email-pubsub-workers` only serve deferred features.

## Milestones 5 and 6: stabilize, then Unraid

- There is no backup or restore.
- Every service can read all private values, including the key that signs the
  services' certificates. One that was broken into could pose as any other. Give
  each service only what it needs.
- It is plain HTTP on this computer. Safari does not accept the sign-in cookies
  that way, and any other device needs HTTPS.
- The sign-in server learns Seance's address on the very first start only. If
  `SEANCE_PORT` changes later, signing in by email still works; signing in through
  another company, or connecting an AI client, will not until its list of return
  addresses is updated.
- Building needs about 14 GB of memory for the largest service. A small server
  should get finished images instead.

## Worth offering to Macro

- `infra/local/openbao/start.sh`: on a slow first start it took "not answering yet"
  for "new and empty" and stopped with an error. Being cut off during that first
  start left an empty file that stopped it for good.
- Search doesn't find the text of a project's description. The sync service hands it
  to the storage service, which answers 404.
- Drive's delete window says "permanently deleted", but the item goes to Trash and
  can be restored.
- Its local setup never finishes setting a channel picture. Nothing announces the
  files that reach `static-file-storage`, and the services read the setting
  `STATIC_FILE_SERVICE_S3_EVENT_QUEUE_URL` only with `OVERRIDE_` in front.
