const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const Y = require("yjs");
const authMiddleware = require("./middleware/authMiddleware");
const { makeZip } = require("./zipArchive");

const docsByProject = new Map();
const persistQueues = new Map();
const MAX_FILE_BYTES = 2_000_000;
const MAX_PROJECT_BYTES = 8_000_000;
const MAX_FILE_COUNT = 250;
const LANGUAGE_BY_EXTENSION = { html: "html", htm: "html", css: "css", js: "javascript", jsx: "javascript", ts: "typescript", tsx: "typescript", json: "json", md: "markdown", txt: "plaintext", yml: "yaml", yaml: "yaml", xml: "xml", svg: "xml", py: "python", java: "java", c: "c", cpp: "cpp", sql: "sql" };

function safePath(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 512) return null;
  const normalized = value.trim().replace(/\\/g, "/");
  const pieces = normalized.split("/");
  if (normalized.startsWith("/") || pieces.some((part) => !part || part === "." || part === ".." || ["__proto__", "prototype", "constructor"].includes(part.toLowerCase()) || /[\u0000-\u001f:*?"<>|]/.test(part))) return null;
  return normalized;
}

function languageFor(filePath) {
  return LANGUAGE_BY_EXTENSION[filePath.split("/").pop().split(".").pop().toLowerCase()] || "plaintext";
}

function encodeUpdate(update) { return Buffer.from(update).toString("base64"); }
function decodeUpdate(update) { return new Uint8Array(Buffer.from(update, "base64")); }

function makeDoc(content = "") {
  const doc = new Y.Doc();
  if (content) doc.getText("content").insert(0, content);
  return doc;
}

function createSharedProjectRoutes({ app, pool, io }) {
  const schema = fs.readFileSync(path.join(__dirname, "migrations", "003_shared_project_workspace.sql"), "utf8");

  async function memberRole(client, projectId, userId) {
    const result = await client.query("SELECT role FROM shared_project_members WHERE project_id=$1 AND user_id=$2", [projectId, userId]);
    return result.rows[0]?.role || null;
  }

  async function requireMember(client, projectId, userId, adminOnly = false) {
    const role = await memberRole(client, projectId, userId);
    return role && (!adminOnly || role === "admin") ? role : null;
  }

  async function addFolderAncestors(client, projectId, filePath) {
    const pieces = filePath.split("/");
    for (let length = 1; length < pieces.length; length += 1) {
      await client.query("INSERT INTO shared_project_folders(project_id,folder_path) VALUES($1,$2) ON CONFLICT DO NOTHING", [projectId, pieces.slice(0, length).join("/")]);
    }
  }

  async function initializeProjectState(projectId) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const project = await client.query("SELECT files FROM shared_projects WHERE id=$1 FOR UPDATE", [projectId]);
      if (!project.rowCount) { await client.query("ROLLBACK"); return null; }
      const existing = await client.query("SELECT file_path FROM shared_project_documents WHERE project_id=$1", [projectId]);
      const knownPaths = new Set(existing.rows.map((row) => row.file_path));
      const legacyFiles = project.rows[0].files || {};
      for (const [rawPath, file] of Object.entries(legacyFiles)) {
        const filePath = safePath(rawPath);
        if (!filePath || knownPaths.has(filePath) || !file || typeof file.content !== "string") continue;
        const doc = makeDoc(file.content);
        await client.query(`INSERT INTO shared_project_documents(project_id,file_path,language,yjs_state)
          VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`, [projectId, filePath, file.language || languageFor(filePath), Buffer.from(Y.encodeStateAsUpdate(doc))]);
        await addFolderAncestors(client, projectId, filePath);
        doc.destroy();
      }
      await client.query("COMMIT");
    } catch (error) { await client.query("ROLLBACK").catch(() => {}); throw error; }
    finally { client.release(); }

    if (!docsByProject.has(projectId)) {
      const [documentRows, folderRows] = await Promise.all([
        pool.query("SELECT file_path,language,yjs_state FROM shared_project_documents WHERE project_id=$1 ORDER BY file_path", [projectId]),
        pool.query("SELECT folder_path FROM shared_project_folders WHERE project_id=$1 ORDER BY folder_path", [projectId]),
      ]);
      const docs = new Map();
      for (const row of documentRows.rows) {
        const doc = new Y.Doc();
        Y.applyUpdate(doc, new Uint8Array(row.yjs_state), "stored-state");
        docs.set(row.file_path, { doc, language: row.language });
      }
      docsByProject.set(projectId, docs);
      return { docs, folders: folderRows.rows.map((row) => row.folder_path) };
    }
    const folderRows = await pool.query("SELECT folder_path FROM shared_project_folders WHERE project_id=$1 ORDER BY folder_path", [projectId]);
    return { docs: docsByProject.get(projectId), folders: folderRows.rows.map((row) => row.folder_path) };
  }

  function serializeState(projectId, folders = []) {
    const docs = docsByProject.get(projectId) || new Map();
    const files = {};
    const documents = [];
    for (const [filePath, entry] of docs) {
      files[filePath] = { language: entry.language, content: entry.doc.getText("content").toString() };
      documents.push({ filePath, language: entry.language, state: encodeUpdate(Y.encodeStateAsUpdate(entry.doc)) });
    }
    return { files, documents, folders };
  }

  async function loadProjectForMember(projectId, userId) {
    const access = await pool.query(`SELECT sp.id,sp.name,sp.description,sp.created_at,sp.updated_at,sp.owner_user_id,m.role
      FROM shared_projects sp JOIN shared_project_members m ON m.project_id=sp.id
      WHERE sp.id=$1 AND m.user_id=$2`, [projectId, userId]);
    if (!access.rowCount) return null;
    const state = await initializeProjectState(projectId);
    if (!state) return null;
    return { ...access.rows[0], ...serializeState(projectId, state.folders) };
  }

  async function getMembers(projectId) {
    const result = await pool.query(`SELECT u.id,u.name,u.username,m.role,m.joined_at
      FROM shared_project_members m JOIN users u ON u.id=m.user_id
      WHERE m.project_id=$1 ORDER BY CASE m.role WHEN 'admin' THEN 0 ELSE 1 END,m.joined_at`, [projectId]);
    const online = new Set();
    for (const socketId of io.sockets.adapter.rooms.get(`shared-project:${projectId}`) || []) {
      const socket = io.sockets.sockets.get(socketId);
      if (socket?.data.userId != null) online.add(String(socket.data.userId));
    }
    return result.rows.map((member) => ({ ...member, online: online.has(String(member.id)) }));
  }

  function roomName(projectId) { return `shared-project:${projectId}`; }
  async function broadcastPresence(projectId) {
    io.to(roomName(projectId)).emit("shared-project-presence", { members: await getMembers(projectId) });
  }
  async function broadcastStructure(projectId) {
    const docs = docsByProject.get(projectId);
    docs?.forEach(({ doc }) => doc.destroy());
    docsByProject.delete(projectId);
    io.to(roomName(projectId)).emit("shared-project-structure-changed");
  }

  async function persistDocument(projectId, filePath, entry, userId, update, origin) {
    const key = `${projectId}:${filePath}`;
    const previous = persistQueues.get(key) || Promise.resolve();
    const next = previous.catch(() => {}).then(async () => {
      const client = await pool.connect();
      const candidate = new Y.Doc();
      try {
        Y.applyUpdate(candidate, Y.encodeStateAsUpdate(entry.doc), "current-state");
        Y.applyUpdate(candidate, update, "incoming-update");
        const content = candidate.getText("content").toString();
        if (Buffer.byteLength(content, "utf8") > MAX_FILE_BYTES) return false;
        await client.query("BEGIN");
        const access = await client.query("SELECT 1 FROM shared_project_members WHERE project_id=$1 AND user_id=$2 FOR KEY SHARE", [projectId, userId]);
        if (!access.rowCount) throw new Error("Shared project access was revoked before this change could be saved.");
        const project = await client.query("SELECT files FROM shared_projects WHERE id=$1 FOR UPDATE", [projectId]);
        if (!project.rowCount) throw new Error("The Shared Project no longer exists.");
        const snapshot = project.rows[0].files || {};
        const fileBytes = Object.entries(snapshot).reduce((total, [path, file]) => total + (path === filePath ? 0 : Buffer.byteLength(String(file?.content || ""), "utf8")), 0);
        if (fileBytes + Buffer.byteLength(content, "utf8") > MAX_PROJECT_BYTES) {
          await client.query("ROLLBACK");
          return false;
        }
        Y.applyUpdate(entry.doc, update, origin);
        snapshot[filePath] = { language: entry.language, content };
        await client.query(`INSERT INTO shared_project_documents(project_id,file_path,language,yjs_state,updated_at)
          VALUES($1,$2,$3,$4,NOW()) ON CONFLICT(project_id,file_path) DO UPDATE
          SET language=EXCLUDED.language,yjs_state=EXCLUDED.yjs_state,updated_at=NOW()`,
        [projectId, filePath, entry.language, Buffer.from(Y.encodeStateAsUpdate(entry.doc))]);
        await client.query("UPDATE shared_projects SET files=$2::jsonb,updated_at=NOW() WHERE id=$1", [projectId, JSON.stringify(snapshot)]);
        await client.query("COMMIT");
        return true;
      } catch (error) { await client.query("ROLLBACK").catch(() => {}); throw error; }
      finally { candidate.destroy(); client.release(); }
    });
    persistQueues.set(key, next);
    next.finally(() => { if (persistQueues.get(key) === next) persistQueues.delete(key); }).catch(() => {});
    return next;
  }

  async function flushProject(projectId) {
    const pending = [...persistQueues.entries()].filter(([key]) => key.startsWith(`${projectId}:`)).map(([, promise]) => promise.catch(() => {}));
    await Promise.all(pending);
  }

  async function memberCount(projectId) {
    const result = await pool.query("SELECT COUNT(*)::int AS count FROM shared_project_members WHERE project_id=$1", [projectId]);
    return result.rows[0]?.count || 0;
  }

  app.locals.initializeSharedProjects = () => pool.query(schema);

  app.get("/api/shared-projects", authMiddleware, async (req, res) => {
    try {
      const result = await pool.query(`SELECT sp.id,sp.source_project_id,sp.name,sp.description,sp.created_at,sp.updated_at,
        sp.owner_user_id,m.role,(SELECT COUNT(*)::int FROM shared_project_members mc WHERE mc.project_id=sp.id) AS member_count
        FROM shared_projects sp JOIN shared_project_members m ON m.project_id=sp.id
        WHERE m.user_id=$1 ORDER BY sp.updated_at DESC`, [req.user.userId]);
      const projects = await Promise.all(result.rows.map(async (project) => ({
        ...project,
        online_count: (await getMembers(project.id)).filter((member) => member.online).length,
      })));
      res.json({ projects });
    } catch (error) { console.error("List shared projects error:", error.message); res.status(500).json({ message: "Could not load shared projects." }); }
  });

  app.post("/api/shared-projects", authMiddleware, async (req, res) => {
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
    const sourceFiles = req.body?.files;
    if (!name || name.length > 160 || description.length > 2000) return res.status(400).json({ message: "Enter a project name (up to 160 characters) and a description (up to 2,000 characters)." });
    if (!sourceFiles || typeof sourceFiles !== "object" || Array.isArray(sourceFiles) || !Object.keys(sourceFiles).length || Object.keys(sourceFiles).length > MAX_FILE_COUNT) return res.status(400).json({ message: "A project must contain 1 to 250 files." });
    let totalBytes = 0;
    const files = {};
    for (const [rawPath, file] of Object.entries(sourceFiles)) {
      const filePath = safePath(rawPath);
      if (!filePath || !file || typeof file.content !== "string") return res.status(400).json({ message: "Project files must have safe relative paths and text contents." });
      const bytes = Buffer.byteLength(file.content, "utf8"); totalBytes += bytes;
      if (bytes > MAX_FILE_BYTES || totalBytes > MAX_PROJECT_BYTES) return res.status(413).json({ message: "The project exceeds the supported file size." });
      files[filePath] = { language: typeof file.language === "string" ? file.language.slice(0, 24) : languageFor(filePath), content: file.content };
    }
    const projectId = crypto.randomUUID();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(`INSERT INTO shared_projects(id,owner_user_id,source_project_id,name,description,files)
        VALUES($1,$2,$3,$4,$5,$6::jsonb)`, [projectId, req.user.userId, `shared-${projectId}`, name, description, JSON.stringify(files)]);
      await client.query("INSERT INTO shared_project_members(project_id,user_id,role) VALUES($1,$2,'admin')", [projectId, req.user.userId]);
      const docs = new Map();
      for (const [filePath, file] of Object.entries(files)) {
        const doc = makeDoc(file.content);
        await client.query("INSERT INTO shared_project_documents(project_id,file_path,language,yjs_state) VALUES($1,$2,$3,$4)", [projectId, filePath, file.language, Buffer.from(Y.encodeStateAsUpdate(doc))]);
        await addFolderAncestors(client, projectId, filePath);
        docs.set(filePath, { doc, language: file.language });
      }
      docsByProject.set(projectId, docs);
      await client.query("COMMIT");
      res.status(201).json({ project: { id: projectId, name, description, role: "admin", member_count: 1 } });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      docsByProject.get(projectId)?.forEach(({ doc }) => doc.destroy()); docsByProject.delete(projectId);
      console.error("Create shared project error:", error.message);
      res.status(500).json({ message: "Could not create the shared project." });
    } finally { client.release(); }
  });

  app.get("/api/shared-projects/:id", authMiddleware, async (req, res) => {
    try {
      const project = await loadProjectForMember(req.params.id, req.user.userId);
      if (!project) return res.status(404).json({ message: "Shared project not found." });
      project.members = await getMembers(project.id);
      res.json({ project });
    } catch (error) { console.error("Get shared project error:", error.message); res.status(500).json({ message: "Could not load the shared project." }); }
  });

  app.get("/api/shared-projects/:id/members", authMiddleware, async (req, res) => {
    try {
      if (!await requireMember(pool, req.params.id, req.user.userId)) return res.status(404).json({ message: "Shared project not found." });
      res.json({ members: await getMembers(req.params.id) });
    } catch (error) { console.error("List shared project members error:", error.message); res.status(500).json({ message: "Could not load project members." }); }
  });

  app.patch("/api/shared-projects/:id", authMiddleware, async (req, res) => {
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
    if (!name || name.length > 160 || description.length > 2000) return res.status(400).json({ message: "Enter a valid name and description." });
    try {
      const result = await pool.query(`UPDATE shared_projects sp SET name=$3,description=$4,updated_at=NOW()
        WHERE sp.id=$1 AND EXISTS(SELECT 1 FROM shared_project_members m WHERE m.project_id=sp.id AND m.user_id=$2 AND m.role='admin')
        RETURNING id,name,description,updated_at`, [req.params.id, req.user.userId, name, description]);
      if (!result.rowCount) return res.status(404).json({ message: "Shared project not found or you are not an Admin." });
      io.to(roomName(req.params.id)).emit("shared-project-metadata", result.rows[0]);
      res.json({ project: result.rows[0] });
    } catch (error) { console.error("Update shared project error:", error.message); res.status(500).json({ message: "Could not update the shared project." }); }
  });

  app.delete("/api/shared-projects/:id", authMiddleware, async (req, res) => {
    try {
      await flushProject(req.params.id);
      const result = await pool.query(`DELETE FROM shared_projects sp WHERE sp.id=$1
        AND EXISTS(SELECT 1 FROM shared_project_members m WHERE m.project_id=sp.id AND m.user_id=$2 AND m.role='admin') RETURNING id`, [req.params.id, req.user.userId]);
      if (!result.rowCount) return res.status(404).json({ message: "Shared project not found or you are not an Admin." });
      const sockets = await io.in(roomName(req.params.id)).fetchSockets();
      sockets.forEach((socket) => { socket.emit("shared-project-access-revoked"); socket.disconnect(true); });
      docsByProject.get(req.params.id)?.forEach(({ doc }) => doc.destroy()); docsByProject.delete(req.params.id);
      res.json({ success: true });
    } catch (error) { console.error("Delete shared project error:", error.message); res.status(500).json({ message: "Could not delete the shared project." }); }
  });

  app.delete("/api/shared-projects/:id/members/:userId", authMiddleware, async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const role = await requireMember(client, req.params.id, req.user.userId, true);
      if (!role) { await client.query("ROLLBACK"); return res.status(404).json({ message: "Shared project not found or you are not an Admin." }); }
      const removed = await client.query(`DELETE FROM shared_project_members WHERE project_id=$1 AND user_id=$2 AND role='collaborator' RETURNING user_id`, [req.params.id, req.params.userId]);
      if (!removed.rowCount) { await client.query("ROLLBACK"); return res.status(404).json({ message: "Collaborator not found." }); }
      await client.query("COMMIT");
      const sockets = (await io.in(roomName(req.params.id)).fetchSockets()).filter((socket) => String(socket.data.userId) === String(req.params.userId));
      sockets.forEach((socket) => { socket.emit("shared-project-access-revoked"); socket.disconnect(true); });
      await broadcastPresence(req.params.id);
      res.json({ success: true });
    } catch (error) { await client.query("ROLLBACK").catch(() => {}); console.error("Remove shared project member error:", error.message); res.status(500).json({ message: "Could not remove this collaborator." }); }
    finally { client.release(); }
  });

  app.post("/api/shared-projects/:id/leave", authMiddleware, async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const memberRoleValue = await memberRole(client, req.params.id, req.user.userId);
      if (!memberRoleValue) { await client.query("ROLLBACK"); return res.status(404).json({ message: "Shared project membership not found." }); }
      if (memberRoleValue === "admin") { await client.query("ROLLBACK"); return res.status(409).json({ message: "Transfer ownership before leaving this project." }); }
      await client.query("DELETE FROM shared_project_members WHERE project_id=$1 AND user_id=$2", [req.params.id, req.user.userId]);
      await client.query("COMMIT");
      const sockets = (await io.in(roomName(req.params.id)).fetchSockets()).filter((socket) => String(socket.data.userId) === String(req.user.userId));
      sockets.forEach((socket) => { socket.emit("shared-project-access-revoked"); socket.disconnect(true); });
      await broadcastPresence(req.params.id);
      res.json({ success: true });
    } catch (error) { await client.query("ROLLBACK").catch(() => {}); console.error("Leave shared project error:", error.message); res.status(500).json({ message: "Could not leave the shared project." }); }
    finally { client.release(); }
  });

  app.post("/api/shared-projects/:id/transfer-ownership", authMiddleware, async (req, res) => {
    const targetUserId = Number(req.body?.userId);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) return res.status(400).json({ message: "Choose a valid Collaborator." });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const project = await client.query("SELECT owner_user_id FROM shared_projects WHERE id=$1 FOR UPDATE", [req.params.id]);
      if (!project.rowCount) { await client.query("ROLLBACK"); return res.status(404).json({ message: "Shared project not found." }); }
      if (String(project.rows[0].owner_user_id) !== String(req.user.userId) || await memberRole(client, req.params.id, req.user.userId) !== "admin") { await client.query("ROLLBACK"); return res.status(403).json({ message: "Only the current Admin can transfer ownership." }); }
      const target = await client.query("SELECT user_id FROM shared_project_members WHERE project_id=$1 AND user_id=$2 AND role='collaborator' FOR UPDATE", [req.params.id, targetUserId]);
      if (!target.rowCount) { await client.query("ROLLBACK"); return res.status(400).json({ message: "Ownership can only be transferred to an existing Collaborator." }); }
      await client.query("UPDATE shared_project_members SET role='collaborator' WHERE project_id=$1 AND user_id=$2", [req.params.id, req.user.userId]);
      await client.query("UPDATE shared_project_members SET role='admin' WHERE project_id=$1 AND user_id=$2", [req.params.id, targetUserId]);
      await client.query("UPDATE shared_projects SET owner_user_id=$2,updated_at=NOW() WHERE id=$1", [req.params.id, targetUserId]);
      await client.query("COMMIT");
      io.to(roomName(req.params.id)).emit("shared-project-presence", { members: await getMembers(req.params.id) });
      res.json({ success: true, ownerUserId: targetUserId });
    } catch (error) { await client.query("ROLLBACK").catch(() => {}); console.error("Transfer shared project ownership error:", error.message); res.status(500).json({ message: "Could not transfer project ownership." }); }
    finally { client.release(); }
  });

  app.get("/api/shared-projects/:id/export", authMiddleware, async (req, res) => {
    try {
      const project = await loadProjectForMember(req.params.id, req.user.userId);
      if (!project) return res.status(404).json({ message: "Shared project not found." });
      const archive = makeZip(Object.fromEntries(Object.entries(project.files).map(([filePath, file]) => [filePath, file.content])), project.folders);
      const downloadName = (project.name || "shared-project").replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "") || "shared-project";
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${downloadName}.zip"`);
      res.send(archive);
    } catch (error) { console.error("Export shared project error:", error.message); res.status(500).json({ message: "Could not export the shared project." }); }
  });

  app.post("/api/shared-projects/:id/files", authMiddleware, async (req, res) => {
    const filePath = safePath(req.body?.filePath);
    const content = req.body?.content ?? "";
    if (!filePath || typeof content !== "string") return res.status(400).json({ message: "Enter a valid relative file path and text content." });
    if (Buffer.byteLength(content, "utf8") > MAX_FILE_BYTES) return res.status(413).json({ message: "This file exceeds the 2 MB limit." });
    try {
      if (!await requireMember(pool, req.params.id, req.user.userId)) return res.status(404).json({ message: "Shared project not found." });
      await flushProject(req.params.id);
      await initializeProjectState(req.params.id);
      if (docsByProject.get(req.params.id)?.has(filePath)) return res.status(409).json({ message: "A file with that path already exists." });
      const doc = makeDoc(content);
      const language = languageFor(filePath);
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        if (!await requireMember(client, req.params.id, req.user.userId)) { await client.query("ROLLBACK"); return res.status(404).json({ message: "Shared project not found." }); }
        const snapshotResult = await client.query("SELECT files FROM shared_projects WHERE id=$1 FOR UPDATE", [req.params.id]);
        if (!snapshotResult.rowCount) { await client.query("ROLLBACK"); return res.status(404).json({ message: "Shared project not found." }); }
        const snapshot = snapshotResult.rows[0].files || {};
        if (Object.keys(snapshot).length >= MAX_FILE_COUNT) { await client.query("ROLLBACK"); return res.status(409).json({ message: "A project can contain at most 250 files." }); }
        const fileBytes = Object.values(snapshot).reduce((total, file) => total + Buffer.byteLength(String(file?.content || ""), "utf8"), 0);
        if (fileBytes + Buffer.byteLength(content, "utf8") > MAX_PROJECT_BYTES) { await client.query("ROLLBACK"); return res.status(413).json({ message: "The project exceeds the supported total size." }); }
        if (Object.hasOwn(snapshot, filePath)) { await client.query("ROLLBACK"); return res.status(409).json({ message: "A file with that path already exists." }); }
        const folderCollision = await client.query("SELECT 1 FROM shared_project_folders WHERE project_id=$1 AND folder_path=$2", [req.params.id, filePath]);
        if (folderCollision.rowCount) { await client.query("ROLLBACK"); return res.status(409).json({ message: "A folder with that path already exists." }); }
        await client.query("INSERT INTO shared_project_documents(project_id,file_path,language,yjs_state) VALUES($1,$2,$3,$4)", [req.params.id, filePath, language, Buffer.from(Y.encodeStateAsUpdate(doc))]);
        snapshot[filePath] = { language, content };
        await client.query("UPDATE shared_projects SET files=$2::jsonb,updated_at=NOW() WHERE id=$1", [req.params.id, JSON.stringify(snapshot)]);
        await addFolderAncestors(client, req.params.id, filePath);
        await client.query("COMMIT");
      } catch (error) { await client.query("ROLLBACK").catch(() => {}); throw error; }
      finally { client.release(); }
      const docs = docsByProject.get(req.params.id); docs?.set(filePath, { doc, language });
      await broadcastStructure(req.params.id);
      res.status(201).json({ success: true });
    } catch (error) { console.error("Create shared project file error:", error.message); res.status(error.code === "23505" ? 409 : 500).json({ message: error.code === "23505" ? "A file with that path already exists." : "Could not create the file." }); }
  });

  app.patch("/api/shared-projects/:id/files", authMiddleware, async (req, res) => {
    const oldPath = safePath(req.body?.oldPath); const newPath = safePath(req.body?.newPath);
    if (!oldPath || !newPath) return res.status(400).json({ message: "Enter valid relative file paths." });
    try {
      if (!await requireMember(pool, req.params.id, req.user.userId)) return res.status(404).json({ message: "Shared project not found." });
      await flushProject(req.params.id); await initializeProjectState(req.params.id);
      const docs = docsByProject.get(req.params.id); const entry = docs?.get(oldPath);
      if (!entry) return res.status(404).json({ message: "File not found." });
      if (docs.has(newPath) || (await pool.query("SELECT 1 FROM shared_project_folders WHERE project_id=$1 AND folder_path=$2", [req.params.id, newPath])).rowCount) return res.status(409).json({ message: "An item with that path already exists." });
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        if (!await requireMember(client, req.params.id, req.user.userId)) { await client.query("ROLLBACK"); return res.status(404).json({ message: "Shared project not found." }); }
        const project = await client.query("SELECT files FROM shared_projects WHERE id=$1 FOR UPDATE", [req.params.id]);
        const snapshot = project.rows[0].files || {};
        const file = snapshot[oldPath] || { language: entry.language, content: entry.doc.getText("content").toString() };
        await client.query("UPDATE shared_project_documents SET file_path=$3,updated_at=NOW() WHERE project_id=$1 AND file_path=$2", [req.params.id, oldPath, newPath]);
        await client.query("UPDATE shared_projects SET files=(files-$2) || jsonb_build_object($3,$4::jsonb),updated_at=NOW() WHERE id=$1", [req.params.id, oldPath, newPath, JSON.stringify(file)]);
        await addFolderAncestors(client, req.params.id, newPath);
        await client.query("COMMIT");
      } catch (error) { await client.query("ROLLBACK").catch(() => {}); throw error; }
      finally { client.release(); }
      docs.delete(oldPath); docs.set(newPath, entry);
      await broadcastStructure(req.params.id);
      res.json({ success: true });
    } catch (error) { console.error("Rename shared project file error:", error.message); res.status(500).json({ message: "Could not rename the file." }); }
  });

  app.delete("/api/shared-projects/:id/files", authMiddleware, async (req, res) => {
    const filePath = safePath(req.body?.filePath);
    if (!filePath) return res.status(400).json({ message: "Enter a valid relative file path." });
    try {
      if (!await requireMember(pool, req.params.id, req.user.userId)) return res.status(404).json({ message: "Shared project not found." });
      await flushProject(req.params.id); await initializeProjectState(req.params.id);
      if (!docsByProject.get(req.params.id)?.has(filePath)) return res.status(404).json({ message: "File not found." });
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        if (!await requireMember(client, req.params.id, req.user.userId)) { await client.query("ROLLBACK"); return res.status(404).json({ message: "Shared project not found." }); }
        await client.query("DELETE FROM shared_project_documents WHERE project_id=$1 AND file_path=$2", [req.params.id, filePath]);
        await client.query("UPDATE shared_projects SET files=files-$2,updated_at=NOW() WHERE id=$1", [req.params.id, filePath]);
        await client.query("COMMIT");
      } catch (error) { await client.query("ROLLBACK").catch(() => {}); throw error; }
      finally { client.release(); }
      const docs = docsByProject.get(req.params.id); docs.get(filePath)?.doc.destroy(); docs.delete(filePath);
      await broadcastStructure(req.params.id);
      res.json({ success: true });
    } catch (error) { console.error("Delete shared project file error:", error.message); res.status(500).json({ message: "Could not delete the file." }); }
  });

  app.post("/api/shared-projects/:id/folders", authMiddleware, async (req, res) => {
    const folderPath = safePath(req.body?.folderPath);
    if (!folderPath) return res.status(400).json({ message: "Enter a valid relative folder path." });
    const client = await pool.connect();
    try {
      await flushProject(req.params.id);
      await client.query("BEGIN");
      if (!await requireMember(client, req.params.id, req.user.userId)) { await client.query("ROLLBACK"); return res.status(404).json({ message: "Shared project not found." }); }
      const [files, folders] = await Promise.all([
        client.query("SELECT 1 FROM shared_project_documents WHERE project_id=$1 AND file_path=$2", [req.params.id, folderPath]),
        client.query("SELECT 1 FROM shared_project_folders WHERE project_id=$1 AND folder_path=$2", [req.params.id, folderPath]),
      ]);
      if (files.rowCount || folders.rowCount) { await client.query("ROLLBACK"); return res.status(409).json({ message: "An item with that path already exists." }); }
      const pieces = folderPath.split("/");
      for (let length=1;length<=pieces.length;length+=1) await client.query("INSERT INTO shared_project_folders(project_id,folder_path) VALUES($1,$2) ON CONFLICT DO NOTHING", [req.params.id,pieces.slice(0,length).join("/")]);
      await client.query("UPDATE shared_projects SET updated_at=NOW() WHERE id=$1", [req.params.id]);
      await client.query("COMMIT");
      await broadcastStructure(req.params.id);
      res.status(201).json({ success: true });
    } catch (error) { await client.query("ROLLBACK").catch(() => {}); console.error("Create shared project folder error:", error.message); res.status(500).json({ message: "Could not create the folder." }); }
    finally { client.release(); }
  });

  app.patch("/api/shared-projects/:id/folders", authMiddleware, async (req, res) => {
    const oldPath = safePath(req.body?.oldPath); const newPath = safePath(req.body?.newPath);
    if (!oldPath || !newPath) return res.status(400).json({ message: "Enter valid relative folder paths." });
    const client = await pool.connect();
    try {
      if (newPath === oldPath) return res.json({ success: true });
      if (newPath.startsWith(`${oldPath}/`) || oldPath.startsWith(`${newPath}/`)) return res.status(400).json({ message: "A folder cannot be moved inside itself or one of its parent folders." });
      await flushProject(req.params.id);
      await client.query("BEGIN");
      if (!await requireMember(client, req.params.id, req.user.userId)) { await client.query("ROLLBACK"); return res.status(404).json({ message: "Shared project not found." }); }
      const folderResult = await client.query("SELECT folder_path FROM shared_project_folders WHERE project_id=$1 AND (folder_path=$2 OR LEFT(folder_path,LENGTH($2)+1)=$2||'/') ORDER BY folder_path", [req.params.id, oldPath]);
      if (!folderResult.rowCount) { await client.query("ROLLBACK"); return res.status(404).json({ message: "Folder not found." }); }
      const folders = folderResult.rows.map((row) => row.folder_path);
      const fileResult = await client.query("SELECT file_path FROM shared_project_documents WHERE project_id=$1 AND LEFT(file_path,LENGTH($2)+1)=$2||'/'", [req.params.id, oldPath]);
      const renamedFolders = folders.map((folder) => folder === oldPath ? newPath : newPath + folder.slice(oldPath.length));
      const collision = await client.query(`SELECT 1 FROM shared_project_folders WHERE project_id=$1 AND (folder_path=$2 OR LEFT(folder_path,LENGTH($2)+1)=$2||'/')
        UNION ALL SELECT 1 FROM shared_project_documents WHERE project_id=$1 AND (file_path=$2 OR LEFT(file_path,LENGTH($2)+1)=$2||'/') LIMIT 1`, [req.params.id,newPath]);
      if (collision.rowCount) { await client.query("ROLLBACK"); return res.status(409).json({ message: "An item with that path already exists." }); }
      const project = await client.query("SELECT files FROM shared_projects WHERE id=$1 FOR UPDATE", [req.params.id]);
      const snapshot = project.rows[0].files || {};
      for (const oldFile of fileResult.rows.map((row) => row.file_path)) {
        const newFile = newPath + oldFile.slice(oldPath.length);
        await client.query("UPDATE shared_project_documents SET file_path=$3,updated_at=NOW() WHERE project_id=$1 AND file_path=$2", [req.params.id,oldFile,newFile]);
        if (snapshot[oldFile]) { snapshot[newFile] = snapshot[oldFile]; delete snapshot[oldFile]; }
      }
      await client.query("DELETE FROM shared_project_folders WHERE project_id=$1 AND (folder_path=$2 OR LEFT(folder_path,LENGTH($2)+1)=$2||'/')", [req.params.id,oldPath]);
      for (const folder of renamedFolders) {
        await client.query("INSERT INTO shared_project_folders(project_id,folder_path) VALUES($1,$2) ON CONFLICT DO NOTHING", [req.params.id,folder]);
      }
      await client.query("UPDATE shared_projects SET files=$2::jsonb,updated_at=NOW() WHERE id=$1", [req.params.id,JSON.stringify(snapshot)]);
      await client.query("COMMIT");
      const docs=docsByProject.get(req.params.id);
      if (docs) for (const oldFile of fileResult.rows.map((row)=>row.file_path)) { const entry=docs.get(oldFile); if(entry){docs.delete(oldFile);docs.set(newPath+oldFile.slice(oldPath.length),entry);} }
      await broadcastStructure(req.params.id);
      res.json({ success: true });
    } catch (error) { await client.query("ROLLBACK").catch(() => {}); console.error("Rename shared project folder error:", error.message); res.status(500).json({ message: "Could not rename the folder." }); }
    finally { client.release(); }
  });

  app.delete("/api/shared-projects/:id/folders", authMiddleware, async (req, res) => {
    const folderPath = safePath(req.body?.folderPath);
    if (!folderPath) return res.status(400).json({ message: "Enter a valid relative folder path." });
    const client = await pool.connect();
    try {
      await flushProject(req.params.id);
      await client.query("BEGIN");
      if (!await requireMember(client, req.params.id, req.user.userId)) { await client.query("ROLLBACK"); return res.status(404).json({ message: "Shared project not found." }); }
      const folders=await client.query("SELECT folder_path FROM shared_project_folders WHERE project_id=$1 AND (folder_path=$2 OR LEFT(folder_path,LENGTH($2)+1)=$2||'/')",[req.params.id,folderPath]);
      if(!folders.rowCount){await client.query("ROLLBACK");return res.status(404).json({message:"Folder not found."});}
      const docs=await client.query("SELECT file_path FROM shared_project_documents WHERE project_id=$1 AND LEFT(file_path,LENGTH($2)+1)=$2||'/'",[req.params.id,folderPath]);
      const project=await client.query("SELECT files FROM shared_projects WHERE id=$1 FOR UPDATE",[req.params.id]);
      const snapshot=project.rows[0].files||{}; for(const row of docs.rows) delete snapshot[row.file_path];
      await client.query("DELETE FROM shared_project_documents WHERE project_id=$1 AND LEFT(file_path,LENGTH($2)+1)=$2||'/'",[req.params.id,folderPath]);
      await client.query("DELETE FROM shared_project_folders WHERE project_id=$1 AND (folder_path=$2 OR LEFT(folder_path,LENGTH($2)+1)=$2||'/')",[req.params.id,folderPath]);
      await client.query("UPDATE shared_projects SET files=$2::jsonb,updated_at=NOW() WHERE id=$1",[req.params.id,JSON.stringify(snapshot)]);
      await client.query("COMMIT");
      const cache=docsByProject.get(req.params.id); if(cache) for(const row of docs.rows){cache.get(row.file_path)?.doc.destroy();cache.delete(row.file_path);}
      await broadcastStructure(req.params.id); res.json({success:true});
    } catch(error){await client.query("ROLLBACK").catch(()=>{});console.error("Delete shared project folder error:",error.message);res.status(500).json({message:"Could not delete the folder."});}
    finally{client.release();}
  });

  io.on("connection", (socket) => {
    socket.on("join-shared-project", async ({ projectId } = {}) => {
      try {
        if (socket.data.sharedProjectId && socket.data.sharedProjectId !== projectId) socket.leave(roomName(socket.data.sharedProjectId));
        if (typeof projectId !== "string" || !await requireMember(pool, projectId, socket.data.userId)) return socket.emit("shared-project-error", { message: "Shared project access is not available." });
        await initializeProjectState(projectId);
        socket.data.sharedProjectId = projectId;
        socket.join(roomName(projectId));
        const result = await pool.query("SELECT id,name,description,updated_at FROM shared_projects WHERE id=$1", [projectId]);
        socket.emit("shared-project-joined", { project: result.rows[0], ...serializeState(projectId), members: await getMembers(projectId) });
        await broadcastPresence(projectId);
      } catch (error) { console.error("Shared project socket join error:", error.message); socket.emit("shared-project-error", { message: "Could not connect to the shared project." }); }
    });

    socket.on("shared-project-update", async ({ filePath, update } = {}) => {
      const projectId = socket.data.sharedProjectId;
      if (!projectId || !safePath(filePath) || typeof update !== "string" || update.length > 2_800_000) return;
      try {
        if (!await requireMember(pool, projectId, socket.data.userId)) return socket.emit("shared-project-access-revoked");
        const entry = docsByProject.get(projectId)?.get(filePath);
        if (!entry) return socket.emit("shared-project-error", { message: "This file is no longer part of the project." });
        const bytes = Buffer.from(update, "base64"); if (bytes.length > 2_800_000) return;
        const saved = await persistDocument(projectId, filePath, entry, socket.data.userId, new Uint8Array(bytes), socket.id);
        if (!saved) {
          socket.emit("shared-project-save-error", { filePath, message: "This change exceeds the Shared Project storage limit." });
          socket.emit("shared-project-reload-required");
          return;
        }
        socket.to(roomName(projectId)).emit("shared-project-update", { filePath, update });
        socket.emit("shared-project-saved", { filePath, updatedAt: new Date().toISOString() });
      } catch (error) { console.error("Shared project document update error:", error.message); socket.emit("shared-project-save-error", { filePath, message: "A change could not be saved to the server." }); }
    });

    socket.on("disconnect", async () => {
      const projectId = socket.data.sharedProjectId;
      if (projectId) await broadcastPresence(projectId).catch(() => {});
    });
  });
}

module.exports = { createSharedProjectRoutes, safePath, languageFor, makeDoc };
