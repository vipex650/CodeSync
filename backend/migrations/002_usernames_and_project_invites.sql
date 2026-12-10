ALTER TABLE users ADD COLUMN IF NOT EXISTS username VARCHAR(24);
UPDATE users SET username='user_' || id::text WHERE username IS NULL OR btrim(username)='';
ALTER TABLE users ALTER COLUMN username SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_unique_idx ON users(lower(username));

ALTER TABLE invitations ADD COLUMN IF NOT EXISTS recipient_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE invitations ALTER COLUMN token_hash DROP NOT NULL;
CREATE INDEX IF NOT EXISTS invitations_recipient_user_idx ON invitations(recipient_user_id, status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS invitations_pending_project_user_idx ON invitations(shared_project_id,recipient_user_id)
WHERE status='pending' AND shared_project_id IS NOT NULL AND recipient_user_id IS NOT NULL;

-- Retain legacy rows for history, but retire Code Room invitations; Rooms keep using Room Codes/links.
UPDATE invitations SET status='cancelled',cancelled_at=COALESCE(cancelled_at,NOW())
WHERE invitation_type='room' AND status='pending';
