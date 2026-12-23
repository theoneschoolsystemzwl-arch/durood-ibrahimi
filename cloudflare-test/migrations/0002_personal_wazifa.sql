-- W2 personal-wazifa storage foundation.
-- Synthetic/test-only schema. No production records are imported.
-- API writes remain disabled until authorization and transaction parity tests pass.

CREATE TABLE IF NOT EXISTS member_wazifa_sequences (
  member_uid TEXT PRIMARY KEY NOT NULL
    CHECK (length(member_uid) BETWEEN 1 AND 128),
  sequence_value INTEGER NOT NULL DEFAULT 0
    CHECK (sequence_value >= 0),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS personal_wazifa_items (
  member_uid TEXT NOT NULL
    CHECK (length(member_uid) BETWEEN 1 AND 128),
  wazifa_id TEXT NOT NULL
    CHECK (
      length(wazifa_id) BETWEEN 10 AND 30
      AND wazifa_id NOT GLOB '*[^A-Za-z0-9]*'
    ),
  data_json TEXT NOT NULL CHECK (json_valid(data_json)),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (member_uid, wazifa_id),
  FOREIGN KEY (member_uid) REFERENCES member_wazifa_sequences(member_uid)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_personal_wazifa_items_member_updated
  ON personal_wazifa_items(member_uid, updated_at DESC);

CREATE TABLE IF NOT EXISTS personal_wazifa_sync_receipts (
  member_uid TEXT NOT NULL
    CHECK (length(member_uid) BETWEEN 1 AND 128),
  sync_id TEXT NOT NULL
    CHECK (length(sync_id) = 32 AND sync_id NOT GLOB '*[^0-9a-f]*'),
  wazifa_id TEXT NOT NULL
    CHECK (
      length(wazifa_id) BETWEEN 10 AND 30
      AND wazifa_id NOT GLOB '*[^A-Za-z0-9]*'
    ),
  reading_day TEXT NOT NULL
    CHECK (
      length(reading_day) = 10
      AND reading_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
      AND date(reading_day) = reading_day
    ),
  amount INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 1000),
  delta INTEGER NOT NULL CHECK (delta BETWEEN -1000 AND 1000 AND delta <> 0 AND abs(delta) = amount),
  result_json TEXT NOT NULL CHECK (json_valid(result_json)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (member_uid, sync_id),
  FOREIGN KEY (member_uid, wazifa_id)
    REFERENCES personal_wazifa_items(member_uid, wazifa_id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_personal_wazifa_receipts_member_task_day
  ON personal_wazifa_sync_receipts(member_uid, wazifa_id, reading_day);
