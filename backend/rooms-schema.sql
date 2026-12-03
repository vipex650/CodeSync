CREATE TABLE IF NOT EXISTS code_rooms (
  id UUID PRIMARY KEY,
  room_code VARCHAR(16) NOT NULL UNIQUE,
  room_name VARCHAR(80) NOT NULL,
  host_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  local_project_id TEXT,
  project_name VARCHAR(160) NOT NULL,
  project_files JSONB NOT NULL DEFAULT '{}'::jsonb,
  status VARCHAR(12) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended', 'expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ
);

ALTER TABLE code_rooms ADD COLUMN IF NOT EXISTS local_project_id TEXT;

CREATE INDEX IF NOT EXISTS code_rooms_active_expiry_idx ON code_rooms(status, expires_at);
CREATE INDEX IF NOT EXISTS code_rooms_host_idx ON code_rooms(host_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS code_room_participants (
  room_id UUID NOT NULL REFERENCES code_rooms(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  left_at TIMESTAMPTZ,
  PRIMARY KEY (room_id, user_id)
);

CREATE TABLE IF NOT EXISTS code_room_documents (
  room_id UUID NOT NULL REFERENCES code_rooms(id) ON DELETE CASCADE,
  file_name VARCHAR(255) NOT NULL,
  language VARCHAR(24) NOT NULL,
  yjs_state BYTEA NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (room_id, file_name)
);
