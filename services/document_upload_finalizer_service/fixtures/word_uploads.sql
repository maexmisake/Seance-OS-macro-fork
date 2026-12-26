INSERT INTO "Document" (id, owner, name, "fileType", "deletedAt") VALUES
    ('trashed', 'macro|user@example.com', 'In trash', 'docx', NOW()),
    ('restored', 'macro|user@example.com', 'Restored', 'docx', NULL),
    ('changed', 'macro|user@example.com', 'Changed type', 'pdf', NULL);

INSERT INTO "DocumentBom" (id, "documentId") VALUES (1, 'trashed'), (2, 'restored');
