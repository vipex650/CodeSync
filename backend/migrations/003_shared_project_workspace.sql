UPDATE shared_project_members SET role='admin' WHERE role='owner';
ALTER TABLE shared_project_members DROP CONSTRAINT IF EXISTS shared_project_members_role_check;
ALTER TABLE shared_project_members ADD CONSTRAINT shared_project_members_role_check CHECK (role IN ('admin','collaborator'));
UPDATE shared_project_members m SET role='collaborator'
FROM shared_projects sp
WHERE sp.id=m.project_id AND m.role='admin' AND m.user_id<>sp.owner_user_id;
INSERT INTO shared_project_members(project_id,user_id,role)
SELECT id,owner_user_id,'admin' FROM shared_projects
ON CONFLICT(project_id,user_id) DO UPDATE SET role='admin';
CREATE UNIQUE INDEX IF NOT EXISTS shared_project_single_admin_idx
  ON shared_project_members(project_id) WHERE role='admin';

CREATE TABLE IF NOT EXISTS shared_project_documents (
  project_id UUID NOT NULL REFERENCES shared_projects(id) ON DELETE CASCADE,
  file_path VARCHAR(512) NOT NULL,
  language VARCHAR(24) NOT NULL DEFAULT 'plaintext',
  yjs_state BYTEA NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(project_id,file_path)
);
CREATE TABLE IF NOT EXISTS shared_project_folders (
  project_id UUID NOT NULL REFERENCES shared_projects(id) ON DELETE CASCADE,
  folder_path VARCHAR(512) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(project_id,folder_path)
);
CREATE INDEX IF NOT EXISTS shared_project_documents_updated_idx ON shared_project_documents(project_id,updated_at DESC);
CREATE INDEX IF NOT EXISTS shared_project_members_user_idx ON shared_project_members(user_id,project_id);
