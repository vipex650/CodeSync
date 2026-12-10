CREATE TABLE IF NOT EXISTS shared_projects (
  id UUID PRIMARY KEY,
  owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_project_id TEXT NOT NULL,
  name VARCHAR(160) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  files JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(owner_user_id, source_project_id)
);
CREATE TABLE IF NOT EXISTS shared_project_members (
  project_id UUID NOT NULL REFERENCES shared_projects(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role VARCHAR(16) NOT NULL CHECK (role IN ('owner','admin','collaborator')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(project_id, user_id)
);
CREATE TABLE IF NOT EXISTS invitations (
  id UUID PRIMARY KEY,
  invitation_type VARCHAR(20) NOT NULL CHECK (invitation_type IN ('shared_project','room')),
  shared_project_id UUID REFERENCES shared_projects(id) ON DELETE CASCADE,
  room_id UUID REFERENCES code_rooms(id) ON DELETE CASCADE,
  sender_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_email VARCHAR(320) NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  status VARCHAR(12) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','expired','cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  responded_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  CHECK ((invitation_type='shared_project' AND shared_project_id IS NOT NULL AND room_id IS NULL) OR (invitation_type='room' AND room_id IS NOT NULL AND shared_project_id IS NULL))
);
CREATE INDEX IF NOT EXISTS invitations_recipient_idx ON invitations(lower(recipient_email), status, created_at DESC);
CREATE INDEX IF NOT EXISTS invitations_sender_idx ON invitations(sender_user_id, status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS invitations_pending_project_recipient_idx ON invitations(shared_project_id, lower(recipient_email)) WHERE status='pending' AND shared_project_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS invitations_pending_room_recipient_idx ON invitations(room_id, lower(recipient_email)) WHERE status='pending' AND room_id IS NOT NULL;
