# Found on the way, for later milestones

Notes from bringing Seance to one computer, choosing the V1 workspace and
consolidating the services in milestones 2–4. Delete an entry once it is done.

## Does not work here yet

Macro runs these in its cloud, and its own local setup leaves them out too.

| What you notice | What is missing |
| --- | --- |
| "Upload folder" is not offered. Files upload, several at once too | Something that unpacks it: `services/upload_extractor_lambda_trigger_service` and `services/upload_extractor_service`. Smallest fix: one local worker that reads a queue, as the upload finalizer has, fed by the bucket `bulk-upload-staging`. Then take `folder-upload` out of `VITE_SEANCE_OFF` |
| Old Word, Excel and PowerPoint files (`.doc`, `.xls`, `.ppt`) can be downloaded but not opened. Importing an `.xls` into a spreadsheet advises "Edit in Macro", which fails for the same reason | `services/convert_service`, which needs LibreOffice. Its requests already wait on `convert-service-queue`. For search to read the PDFs it makes, `announce_content` in the upload finalizer's `local_sqs.rs` has to accept `converted.pdf` as well |
| A PDF downloads without the marks made on it | The service behind the `pdf_export` job, which is not in Macro's repository |
| Trash never empties itself (Macro deletes after 30 days) | `services/deleted_item_poller_service`, every 4 hours. Old notifications also stay: `infra/stacks/notification-service/retention.ts`, hourly |
| No reminders. Only an email can have one, so this waits for Email | `{"operation":"sweep"}` on `reminder-dispatch-queue` once a minute. Calendar needs the same on `calendar-reminder-dispatch-queue` |
| Sign-in codes are the only emails. None about an unread notification or an invitation arrives | Those go out through Amazon (`crates/notifications/notification/outbound/src/email.rs`), which is not here. Each is tried five times and then put aside in `notification-dlq`. The switch "Email digest" in Settings comes back with `email` |
| An HTML page made by an agent has no preview. Nothing else makes such pages, so this waits for Agents. HTML files you upload do have one | `OVERRIDE_ARTIFACT_CONTENT_URL=http://artifacts.localhost:${SEANCE_PORT:-8090}` in `services.env`, and in the `Caddyfile` a second site `http://*.artifacts.localhost` that goes to `document-storage-service:8080` |
| A company's logo cannot be set from a file (CRM) | The services read the picture at `OVERRIDE_STATIC_FILE_SERVICE_URL`, where only Macro's cloud has it. Our front door does have it, at `/static-file`, once the `Caddyfile` also answers to the name `web`. Not tried yet |

## V1, still rough

- Nothing measures or limits storage. A full disk comes without a warning.
- An uploaded Excel file opens to look at. "Edit in Macro" makes a spreadsheet from it
  and leaves the file as it is. Why not the file itself: see `excel-editing` below.
- Search finds a spreadsheet by its name, not by what is in its cells.
- People cannot be found in the command palette: opening one opens a direct message,
  and those belong to channels.
- GIF search is off with the other outside companies: it sent what you typed to one,
  with Macro's key.
- A database answer saved in a document can be refreshed and renamed, but not asked
  anew. Its only editor is an AI prompt.
- Recent and Trash can look shorter than they are for an account with old items of
  hidden kinds: those are dropped after loading.
- An old mention of a hidden kind of item leads to Home.
- A word left out of a search (`spring -tomato`) is looked for inside items, but not
  inside one whose name already matches: that one is still listed.
- Only documents, tasks and snippets show what mentions them. A project lists only the
  database records that name it.
- Databases are in My Drive and in both searches, but not on Home or under Recent.
  They have no tags or properties of their own, and spreadsheets have no details panel.
- A database's board leaves out records that have nothing in the column it is grouped
  by, such as one without a status. Macro means it that way. The table shows them all.
- After "@", a project is offered twice: as itself and as its folder.
- An open **All tasks** list in a second tab can miss a newly created task until
  reload. The live update reached that tab on both milestone 3 and milestone 4.
  A status change on a task already in the list showed up immediately.
- Sound files have no player. They can only be downloaded.
- A phone has a bell but no Home button in its bottom bar. There is room for one
  (`components/app/mobile/mobile-dock-views.ts`). On a spreadsheet, the title and that bar
  cover the formula line and the sheet tabs.
- In the 20 languages besides English, a few texts still call an item shared or
  mention chats and teams.
- Deleting an account leaves the names of its folders in the search index
  (`search_processing_service/src/process/user.rs` has no step for them). Nobody else can
  find them there.
- Signing in works with an email code only. Google or another company needs a change
  in `features/auth` as well as the account with them.
- Seance never asks whether it may show notifications on your desktop. The switch in
  Settings → Notifications does work (`BrowserNotificationModal.tsx` stays quiet in a
  development build, which ours is).
- Macro's pages for its own developers still open if you type their address, such as
  `/app/component/ui`.

## When a hidden feature comes back

The [V1 deployment](../../self-host/README.md#what-runs) leaves the following
programs in the source tree. They no longer run, build or answer browser requests
in the default installation.

| Feature | What to restore alongside the app switch |
| --- | --- |
| Email and calendar | `email-service`, `email-pubsub-workers`, `calendar-service`, their certificates, queues and workers |
| Agents and AI editing | `agent-harness-service`, `ai-editing-worker` and any required storage. The old `agent-git` volume is untouched. Code execution needs a separate isolation review |
| WhatsApp | `whatsapp-session-service` and its session storage |
| External event subscriptions | `event-stream-service`, webhook delivery and the subscription sweeper. In-app updates already use Kafka, document storage and the connection gateway |

For each, check the image build, Compose, Caddy, service addresses, certificates
and the drift check. Move the relevant entries from `deferred_queues` to `queues`
in [resources.json](../../self-host/init/resources.json). Existing queues keep
their contents subject to normal retention. Check `spawn_full_stack_worker` and
the `self_hosted()` guards in the service entry points before restarting producers.

**Before enabling mail, agents or routines**, restore cleanup through their
owning services on both account deletion and signup recovery. Only then relax
`check_deferred_data` in [provision.py](../../self-host/init/provision.py).
The old services leave records that do not all disappear with a user profile.
Document storage now serves `/cognition/onboarding` through the same router and
tables as the harness. Keep one owner for those routes.

- **Sharing or teams:** new tasks and projects are visible to the whole team unless
  you say otherwise, new tags are personal, and the switches for both are hidden. Pick
  one rule before a second person joins. Until then nobody can be invited from the
  app, though an old invitation link still works, and no page can take a member out
  again. A workspace takes in nobody by the ending of their email address either
  (`email_code_signup.rs`, `create_user_webhook.rs`).
- **Channels:** an account from before milestone 3 still has a starred chat with Macro's
  support staff, and an unread message in it. Remove that chat then. Its people are
  still contacts of that account; `queries/contacts/directory-list.ts` keeps them out of
  what the app suggests, after "@" for example.
- **MCP server, Machines, Downloads and Scheduling:** what they show still names Macro's
  own servers. Put this installation's address there first (`mcpConstants.ts`,
  `runtime-setup-prompt.ts`, `desktop-downloads.ts`, `mentionHandlers.ts`,
  `BookingLinkMentionNode.ts`). `macrod`, the program for a machine, needs it in its own
  settings as well.
- **Email:** Gmail reports new mail only to a Google topic of your own, named in
  `GMAIL_GCP_QUEUE`. Without one, connecting a mailbox probably fails. Google cannot
  reach this computer, so something has to fetch the reports: Macro's local setup uses
  `seed_cli gmail forward`, with a Google key in `GMAIL_FORWARDER_SA_KEY`. Two more jobs
  run only in Macro's cloud. Without `services/email_scheduled_service` (every minute), no
  Gmail message set for later is sent. Without `services/email_refresh_service` (every
  hour), the reports stop after a week.
- **AI memory:** nothing fills it while `ENVIRONMENT=local`
  (`agent_harness_service/src/cognition/server.rs`).
- **AI and email:** nobody has a plan limit now. Two smaller limits are left, on free
  models and on a second mailbox; they depend on the role `self_serve`.
- **AI:** new tasks go to OpenAI again (to find duplicates) once `OPENAI_BASE_URL` is
  taken out of `services.env`.
- **WhatsApp, automatic tagging and AI suggestions:** a word less in `VITE_SEANCE_OFF`
  is not enough. WhatsApp also needs `enable-whatsapp-linked`, at `/flagpig/`. Tagging is
  two routines: "Tag new documents" comes with `automations`, "Tag new email" needs
  `email` as well. Suggestions need `enable-suggestions` and `enable-routine-suggestions`
  out of `FLAGPIG_OFF`.
- **Calls:** they need a call server (LiveKit), and none runs here. Point the `LIVEKIT_`
  lines in `services.env` at one, and take out the `RUST_LOG` line below them, which
  hides some of its errors.
- **Agents and invitations:** whoever signs up with an address ending in `@macro.com`
  counts as Macro's staff and may do more (`is_macro_staff`).
- **Agents that run code:** the old privileged `code-execution-service` could reach
  the web proxy and through it the mailbox and files. Keep that service off until it
  can run without that access.
- **Slides:** take `enable-slides` out of `FLAGPIG_OFF` as well.
- **Task statuses of your own** (Settings → Tasks): Macro is still building them. Once one
  status was added or changed, tasks went missing from the board, the Gantt view had an
  ID as a heading, and "Set status" and the filter knew only the seven built-in ones. Try
  these again after an update from Macro, then take `enable-custom-task-statuses` out of
  `FLAGPIG_OFF`. Tasks made before the workspace have a list of their own, called "Yours".
- **Changing an uploaded Excel file itself** (`excel-editing`): Macro's editor for this
  was new when our copy was taken, and not ready. Files do not open in it: it waits for
  their location to name the sync service, which never happens
  (`block-spreadsheet/definition.ts`; `fetchFileDocumentOpenContext` does not wait).
  Once it was made to open them, formulas filled down in Excel were empty cells, so
  totals were wrong. By reading the code: named ranges are unknown, inserting a row
  leaves the formatting behind, and the downloaded file keeps its old totals. Look
  again after an update from Macro, with files made in Excel. Don't switch it on and off
  again: a file opened in it then shows as it was uploaded, and a copy made of that file
  shows nothing (`copy_synced_office` in `documents/core/src/service.rs`).
- **Anything that needs another company:** take its `=http://localhost:9` lines out of
  `services.env`, and put your own key in place of the `local-...` one. Never write a real
  key into `services.env`, which is public on GitHub: write it in `self-host/.env` and
  `NAME=${NAME:-local-...}` in `services.env`, as `SEANCE_PORT` does it. Signing in
  through another company also needs `fusionauth` on the network `services` again
  (`docker-compose.yml`).

## Deployment limits after milestone 4

V1 runs [18 containers and two setup jobs](../../self-host/README.md#what-runs).
The main remaining savings need changes to how data is stored or how services
prove their identity. No stored files, volumes or keys need moving for this update.

- **Documents.** `sync-service` stores edits and version history in the worker's
  local storage. A lighter runner than `wrangler dev` must reopen the same rooms,
  D1 database and snapshots. Test it against an offline copy first. Lexical converts
  content with Bun and JavaScript libraries that the worker does not provide.
- **Identity.** Combining the two PostgreSQL servers would require a tested
  migration from PostgreSQL 16 to 18 and separate database owners. The sign-in
  server currently gets administrator rights on its own database server. It
  must never get those rights over the workspace. The local mailbox still
  delivers the codes used to sign in.
- **Live changes and search.** Kafka feeds the app's lists, notifications and
  search. Redis keeps short-lived state and delivers live changes. Plain Redis
  7.4.7 could not open the existing Redis Stack file because it contains module
  records. Keep the modules until there is a tested migration. Search still
  needs its own index and ICU analysis. Its file reader uses native PDF code,
  so a crash there stays separate from saving documents. The standalone
  upload worker can run without a document storage key. It warns when it
  cannot announce a file to search. The installer supplies that key.
- **Files and passwords.** LocalStack provides S3, SQS, DynamoDB and KMS.
  Replacing the frozen 4.14 release means preserving object keys and URLs,
  pending jobs, metadata and the signing key trusted by OpenBao. The vault
  keeps password data separately. Replacing one emulator with four servers
  would add upkeep.
- **Shared processes.** `workspace` has one runtime and separate listeners.
  Sharing database pools too would need a common limit that leaves enough
  connections for live updates during uploads. The process watches the upload
  and contacts workers. Other queue consumers lack individual health checks.
  A failed listener or supervised worker restarts the whole group.
  The three services using different RPC identities stay apart. `web-fetch`
  has outside network access and a smaller set of credentials. The feature
  switchboard keeps its own writable settings away from the proxy and the
  services handling documents.
- **Word imports.** A temporary error leaves the original in staging. Retries
  slow to one every four minutes. If the message expires, [running setup
  again](../../self-host/README.md#if-something-is-wrong) requeues staged files.
  Moving a pending upload to Trash preserves the original. After restore,
  the next retry can take up to four minutes. If the queue message expired
  while the file was in Trash, opening it starts the import from the original.
  A file too large for the editor stays pending in the database, as before.
  The editor explains the limit and offers the original for download. The
  upload indicator can stay visible for another 15 seconds. The old job
  socket's cloud-only PDF operations remain unavailable.
- **Permanent deletion.** Both the stored files and any remaining Word
  uploads must be removed before the queue can discard a deletion. If one
  bucket fails, the worker still tries the other. A prolonged storage outage
  can outlast queue retention. Check for leftover files after such an outage.
- **Account cleanup.** If someone reuses a deleted address immediately, the
  old cleanup job can see the new profile and refuse to delete its contact
  lists. After 120 failed deliveries
  (about an hour), `contacts-dlq` holds failed updates, including ones caught
  in a prolonged outage. Check the cause before replaying any of them. Never
  replay a deletion against a new account.

## Milestones 5 and 6: stabilize, then Unraid

- "Macro" is still in the tab title, the sign-in page, the "/" menu, themes and
  messages.
- There is no built-in backup or restore. Keep a [manual offline copy](../../self-host/README.md#your-data)
  outside Docker Desktop to survive a reset or disk failure.
- `web-fetch` receives only the keys it needs. Other services still mount the
  shared secrets volume, including the key that signs the services' certificates.
  Give each service only what it needs.
- The browser still asks other companies for a few things: Google for the fonts of an
  uploaded PowerPoint, Figma or Illustrator file, Loom or Supercut for their player
  when you rest on a link to one, and the sites you link to or keep passwords for.
- Most services can reach the internet but don't need to. The network `data` has no
  way out. Keep network access for `web` and `web-fetch` and check the rest
  before taking it away.
- The mailbox (`axllent/mailpit:v1.20`) is from 2024 and has known holes. The front door
  keeps other websites away from them, but take a newer version.
- A website that knows your email address can use up the 100 sign-in tries of a day, and
  lock you out until the next. Refusing requests marked `Sec-Fetch-Site: cross-site` at
  `/auth/oauth/passwordless/` would stop it.
- The sign-in cookies also go along when another website asks for something
  (`SameSite=None`, because of `ENVIRONMENT=local`; Macro's cloud uses `Strict`:
  `services/authentication_service/src/api/utils.rs`). The front door refuses such a
  request only when it names its page. A picture or a link on another website names none.
- It is plain HTTP on this computer. Safari does not accept the sign-in cookies
  that way, and any other device needs HTTPS.
- Seance answers only as `localhost` and `127.0.0.1`, and refuses requests that name
  another page. A name on the network, HTTPS and the desktop app each have to be let in
  at the top of the `Caddyfile`.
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
- "My Drive" in a project's Location section opened a page that no longer exists,
  and the whole app showed an error. Fixed here, in `project-location-picker.tsx`.
- "Open original" on a picture just put into a document does nothing until you open the
  document again. Until then it is shown from the browser's memory.
- Its local setup never finishes setting a channel picture. Nothing announces the
  files that reach `static-file-storage`, and the services read the setting
  `STATIC_FILE_SERVICE_S3_EVENT_QUEUE_URL` only with `OVERRIDE_` in front.
- What is wrong with its new editor for uploaded Excel files: `excel-editing`, above.
- A healthy Word file crashed the reader when an "&" stood shortly before an accented
  letter, a dash or a curly quote, as in "R&D team’s". Fixed here, in
  `docx_engine/src/xml/escape.rs`.
- A Word file with a flat drawn line whose text wrapping is "Top and Bottom" never
  finished opening, and held up every other Word file in that browser tab. Fixed here, in
  `docx_engine/src/layout/flow/body/floats.rs`.
- Beside a drawing with that wrapping, a Word file's text can move to the next page too
  early. A picture just below the top of a page can cover the first line
  (`docx_engine/src/layout/flow/body/paragraphs.rs`). Only the view is wrong.
- A picture over about 0.6 MB in a spreadsheet was more than the sync service could store
  at once. Nothing added after it was saved any more, without a word. Fixed here, in
  `services/sync_service/src`: `outbound/storage.rs`, `socket/protocol.rs` and `state.rs`.
- With its local setup, Home's list takes seconds once there are about a hundred items:
  the database there lacks `jit = off`, which its cloud has. Set here.
- With its local setup, "Make a copy" of an uploaded file made an empty one, and
  copied or downloaded Markdown linked to Macro's development site. Both are fixed here.
- A Word file that cannot be opened (password, damaged) could not be downloaded
  either, although the original is kept. Fixed here, in `export_document.rs`.
