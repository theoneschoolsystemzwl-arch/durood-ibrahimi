-- Empty isolated test database. No production Firebase data is copied here.
CREATE TABLE IF NOT EXISTS documents (
  document_path TEXT PRIMARY KEY NOT NULL,
  collection_path TEXT NOT NULL,
  document_id TEXT NOT NULL,
  owner_uid TEXT,
  data_json TEXT NOT NULL CHECK (json_valid(data_json)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0)
);
CREATE INDEX IF NOT EXISTS idx_documents_collection ON documents(collection_path, document_id);
CREATE INDEX IF NOT EXISTS idx_documents_owner_collection ON documents(owner_uid, collection_path);

-- Reserved for idempotent counter operations; no counter API is enabled yet.
CREATE TABLE IF NOT EXISTS operation_receipts (
  operation_id TEXT PRIMARY KEY NOT NULL,
  member_uid TEXT NOT NULL,
  operation_type TEXT NOT NULL,
  result_json TEXT NOT NULL CHECK (json_valid(result_json)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_operation_receipts_member ON operation_receipts(member_uid, created_at);

CREATE TABLE IF NOT EXISTS migration_batches (
  batch_id TEXT PRIMARY KEY NOT NULL,
  source_label TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('planned','running','verified','failed')),
  started_at TEXT,
  completed_at TEXT,
  notes TEXT
);
