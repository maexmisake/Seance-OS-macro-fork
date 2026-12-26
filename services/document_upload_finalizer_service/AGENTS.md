# document_upload_finalizer_handler

Lambda that finalizes a document upload once the object lands in S3: resolves the file
type, upgrades legacy Office and `.xlsm` files (`documents_core::legacy_office_upgrade`)
and initializes markdown content. Production runs through the EventBridge adapter, local
development through a LocalStack SQS poller (`src/bin/local_worker.rs`); both normalize
into `app::ObjectCreated` and call `DocumentUploadFinalizer` (`src/app.rs`, ports in
`src/ports.rs`, adapters in `src/outbound.rs`). A separate self-hosted queue takes
Word staging events so a slow import cannot block uploads. Without a document
storage key only the ordinary queue runs and logs skipped search announcements.
Keep the owner out of error logs. Malformed keys are identified by a digest.
`src/outbound/word.rs` checks the owner and version, archives the original and
asks document storage to open it.
In Trash it keeps the original and defers opening until restore. A redelivery
must confirm the original before proceeding without a staged copy.
`document_text_extractor` extracts text and citations. `docx_unzip_handler`
runs the cloud DOCX unzip/BOM pipeline.

## Recipes

- New upgraded office format: `s3_key::UpgradedOfficeFormat` → `upgraded_file_type` in
  `src/app.rs` → `documents_core::legacy_office_upgrade`.

## Gotchas

- This Lambda is not the only writer of readiness: document storage's internal
  `upload-ready` route marks a just-uploaded document ready first when its uploader asks
  (an email attachment being opened). Both decide by `upload_alone_makes_ready` in
  `documents_core::upload_finalize`; a type that needs work beyond its bytes (Markdown,
  Word) must be left out of it. The Lambda then finds such a document ready and still
  requests a legacy Office upgrade.
