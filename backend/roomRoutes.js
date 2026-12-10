const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const Y = require("yjs");
const authMiddleware = require("./middleware/authMiddleware");

const ROOM_TTL_HOURS = 24;
const FILE_PATTERN = /^[\w.-]+\.(html|htm|css|js)$/i;
const LANGUAGE_BY_EXTENSION = { html: "html", htm: "html", css: "css", js: "javascript" };
const docsByRoom = new Map();
const persistQueues = new Map();
const RTC_WINDOW_MS = 10_000;
const RTC_MAX_EVENTS_PER_WINDOW = 80;

function validRtcSignal(signal) {
  if (!signal || typeof signal !== "object" || Array.isArray(signal)) return false;
  if (signal.description) {
    const { type, sdp } = signal.description;
    return ["offer", "answer"].includes(type) && typeof sdp === "string" && sdp.length <= 200_000 && Object.keys(signal).length === 1;
  }
  if (signal.candidate) {
    const candidate = signal.candidate;
    return typeof candidate === "object" && typeof candidate.candidate === "string" && candidate.candidate.length <= 2_000 && Object.keys(signal).length === 1;
  }
  return false;
}

function rtcIceServers() {
  const servers = [{ urls: "stun:stun.l.google.com:19302" }];
  const urls = (process.env.RTC_TURN_URLS || "").split(",").map((url) => url.trim()).filter(Boolean);
  if (urls.length) {
    const turn = { urls };
    if (process.env.RTC_TURN_USERNAME) turn.username = process.env.RTC_TURN_USERNAME;
    if (process.env.RTC_TURN_CREDENTIAL) turn.credential = process.env.RTC_TURN_CREDENTIAL;
    servers.push(turn);
  }
  return servers;
}

function allowSocketRate(socket, name, limit, windowMs) {
  const now = Date.now();
  const rate = socket.data[name] || { start: now, count: 0 };
  if (now - rate.start >= windowMs) { rate.start = now; rate.count = 0; }
  if (++rate.count > limit) return false;
  socket.data[name] = rate;
  return true;
}

function destroyRoomDocs(roomId) {
  const docs = docsByRoom.get(roomId);
  docs?.forEach((doc) => doc.destroy());
  docsByRoom.delete(roomId);
}

function normalizedCode(value) {
  return String(value || "").toUpperCase().replace(/[^A-Z0-9_-]/g, "");
}

function publicRoom(room) {
  return {
    id: room.id,
    code: room.room_code,
    name: room.room_name,
    hostName: room.host_name,
    projectId: room.local_project_id,
    projectName: room.project_name,
    status: room.status,
    createdAt: room.created_at,
    expiresAt: room.expires_at,
    endedAt: room.ended_at,
  };
}

function persistDocument(pool, roomId, fileName, doc) {
  const key = `${roomId}:${fileName}`;
  const previous = persistQueues.get(key) || Promise.resolve();
  const next = previous.catch(() => {}).then(() => pool.query(
    `UPDATE code_room_documents SET yjs_state = $3, updated_at = NOW()
     WHERE room_id = $1 AND file_name = $2`,
    [roomId, fileName, Buffer.from(Y.encodeStateAsUpdate(doc))]
  ));
  persistQueues.set(key, next);
  next.finally(() => { if (persistQueues.get(key) === next) persistQueues.delete(key); }).catch(() => {});
  return next;
}

function createRoomRoutes({ app, pool, io }) {
  const schema = fs.readFileSync(path.join(__dirname, "rooms-schema.sql"), "utf8");

  async function cleanupExpiredRooms() {
    const client = await pool.connect();
    let expiredIds = [];
    try {
      await client.query("BEGIN");
      const result = await client.query(
        `UPDATE code_rooms SET status = 'expired', project_files = '{}'::jsonb, ended_at = NOW()
         WHERE status = 'active' AND expires_at <= NOW() RETURNING id`
      );
      expiredIds = result.rows.map((row) => row.id);
      if (expiredIds.length) {
        await client.query("UPDATE code_room_participants SET left_at=NOW() WHERE room_id=ANY($1::uuid[]) AND left_at IS NULL", [expiredIds]);
        await client.query("DELETE FROM code_room_documents WHERE room_id=ANY($1::uuid[])", [expiredIds]);
      }
      await client.query("COMMIT");
    } catch (error) { await client.query("ROLLBACK").catch(() => {}); throw error; }
    finally { client.release(); }
    for (const id of expiredIds) {
      io.to(`room:${id}`).emit("room-ended", { reason: "expired" });
      io.in(`room:${id}`).disconnectSockets(true);
      destroyRoomDocs(id);
    }
  }

  async function activeRoomByCode(code) {
    const result = await pool.query(
      `SELECT r.*, u.name AS host_name FROM code_rooms r
       JOIN users u ON u.id = r.host_user_id
       WHERE r.room_code = $1 AND r.status = 'active' AND r.expires_at > NOW()`,
      [normalizedCode(code)]
    );
    return result.rows[0] || null;
  }

  async function isMember(roomId, userId) {
    const result = await pool.query(
      `SELECT 1 FROM code_room_participants p JOIN code_rooms r ON r.id = p.room_id
       WHERE p.room_id = $1 AND p.user_id = $2 AND p.left_at IS NULL
         AND r.status = 'active' AND r.expires_at > NOW()`,
      [roomId, userId]
    );
    return result.rowCount > 0;
  }

  async function updateRtcPrimary(roomId, userId) {
    const clients = (await io.in(`room:${roomId}`).fetchSockets()).filter((client) => String(client.data.userId) === String(userId)).sort((a, b) => a.id.localeCompare(b.id));
    const primary = clients.find((client) => client.data.rtcPrimary) || clients[0];
    clients.forEach((client) => { const active = client.id === primary?.id; client.data.rtcPrimary = active; client.emit("rtc-primary", { active }); });
  }

  function onlineParticipants(roomId) {
    const socketIds = io.sockets.adapter.rooms.get(`room:${roomId}`) || new Set();
    return new Set([...socketIds].map((id) => io.sockets.sockets.get(id)?.data.userId).filter(Boolean));
  }

  async function roomState(room, userId) {
    if (!await isMember(room.id, userId)) return null;
    const [participants, storedDocs] = await Promise.all([
      pool.query(`SELECT p.user_id AS id, u.name, p.joined_at
        FROM code_room_participants p JOIN users u ON u.id = p.user_id
        WHERE p.room_id = $1 AND p.left_at IS NULL ORDER BY p.joined_at`, [room.id]),
      pool.query("SELECT file_name, language, yjs_state FROM code_room_documents WHERE room_id = $1 ORDER BY file_name", [room.id]),
    ]);
    const files = {};
    for (const file of storedDocs.rows) {
      const doc = new Y.Doc();
      Y.applyUpdate(doc, new Uint8Array(file.yjs_state));
      files[file.file_name] = { language: file.language, content: doc.getText("content").toString() };
      doc.destroy();
    }
    const onlineIds = onlineParticipants(room.id);
    return { ...publicRoom(room), hostId: room.host_user_id, files, participants: participants.rows.map((participant) => ({ ...participant, online: onlineIds.has(participant.id) })) };
  }

  app.post("/api/rooms", authMiddleware, async (req, res) => {
    const { name, projectId, projectName, files } = req.body || {};
    if (typeof name !== "string" || !name.trim() || name.trim().length > 80) return res.status(400).json({ message: "Room name must be between 1 and 80 characters." });
    if (typeof projectName !== "string" || !projectName.trim() || projectName.trim().length > 160) return res.status(400).json({ message: "A valid project name is required." });
    if (typeof projectId !== "string" || !projectId.trim() || projectId.length > 200) return res.status(400).json({ message: "A valid local project identifier is required." });
    if (!files || typeof files !== "object" || Array.isArray(files) || !Object.keys(files).length || Object.keys(files).length > 30) return res.status(400).json({ message: "Choose a project containing 1 to 30 supported files." });
    let totalBytes = 0;
    for (const [fileName, file] of Object.entries(files)) {
      if (!FILE_PATTERN.test(fileName) || !file || typeof file.content !== "string") return res.status(400).json({ message: "Rooms support HTML, CSS, and JavaScript files only." });
      totalBytes += Buffer.byteLength(file.content, "utf8");
    }
    if (totalBytes > 2_000_000) return res.status(413).json({ message: "The selected project is too large for a room (2 MB maximum)." });

    const client = await pool.connect();
    const roomId = crypto.randomUUID();
    const code = crypto.randomBytes(9).toString("base64url").toUpperCase();
    try {
      await client.query("BEGIN");
      const inserted = await client.query(
        `INSERT INTO code_rooms(id, room_code, room_name, host_user_id, local_project_id, project_name, project_files, expires_at)
         VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,NOW() + INTERVAL '${ROOM_TTL_HOURS} hours') RETURNING *`,
        [roomId, code, name.trim(), req.user.userId, projectId.trim(), projectName.trim(), JSON.stringify(Object.fromEntries(Object.entries(files).map(([fileName, file]) => [fileName, { language: LANGUAGE_BY_EXTENSION[fileName.split(".").pop().toLowerCase()], content: file.content }])))]
      );
      await client.query("INSERT INTO code_room_participants(room_id,user_id) VALUES($1,$2)", [roomId, req.user.userId]);
      for (const [fileName, file] of Object.entries(files)) {
        const doc = new Y.Doc();
        doc.getText("content").insert(0, file.content);
        await client.query("INSERT INTO code_room_documents(room_id,file_name,language,yjs_state) VALUES($1,$2,$3,$4)", [roomId, fileName, LANGUAGE_BY_EXTENSION[fileName.split(".").pop().toLowerCase()], Buffer.from(Y.encodeStateAsUpdate(doc))]);
        let roomDocs = docsByRoom.get(roomId);
        if (!roomDocs) docsByRoom.set(roomId, roomDocs = new Map());
        roomDocs.set(fileName, doc);
      }
      await client.query("COMMIT");
      const host = await pool.query("SELECT name FROM users WHERE id=$1", [req.user.userId]);
      res.status(201).json({ room: publicRoom({ ...inserted.rows[0], host_name: host.rows[0]?.name }) });
    } catch (error) {
      await client.query("ROLLBACK");
      destroyRoomDocs(roomId);
      console.error("Create room error:", error.message);
      res.status(500).json({ message: "Could not create the room." });
    } finally { client.release(); }
  });

  app.get("/api/rooms", authMiddleware, async (req, res) => {
    try {
      const [result, recentResult] = await Promise.all([pool.query(
        `SELECT r.*, u.name AS host_name
         FROM code_rooms r JOIN users u ON u.id=r.host_user_id
         JOIN code_room_participants me ON me.room_id=r.id AND me.user_id=$1 AND me.left_at IS NULL
         WHERE r.status='active' AND r.expires_at>NOW() ORDER BY r.created_at DESC`,
        [req.user.userId]
      ), pool.query(
        `SELECT r.*, u.name AS host_name FROM code_rooms r JOIN users u ON u.id=r.host_user_id
         JOIN code_room_participants me ON me.room_id=r.id AND me.user_id=$1
         WHERE r.status IN ('ended','expired') AND r.ended_at>NOW()-INTERVAL '7 days'
         ORDER BY r.ended_at DESC LIMIT 8`,
        [req.user.userId]
      )]);
      res.json({
        rooms: result.rows.map((room) => ({ ...publicRoom(room), participantCount: onlineParticipants(room.id).size, isHost: room.host_user_id === req.user.userId })),
        recentRooms: recentResult.rows.map((room) => ({ ...publicRoom(room), code: null, participantCount: 0, isHost: room.host_user_id === req.user.userId })),
      });
    } catch (error) { console.error("List rooms error:", error.message); res.status(500).json({ message: "Could not load rooms." }); }
  });

  // The unguessable room code is the invitation secret. JWTs are never included in links.
  app.get("/api/rooms/invitation/:code", async (req, res) => {
    try {
      const room = await activeRoomByCode(req.params.code);
      if (!room) return res.status(404).json({ message: "This room does not exist or has ended." });
      res.json({ room: publicRoom(room) });
    } catch (error) { console.error("Room invitation error:", error.message); res.status(500).json({ message: "Could not load this invitation." }); }
  });

  app.post("/api/rooms/:code/join", authMiddleware, async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const locked = await client.query(
        `SELECT r.*, u.name AS host_name FROM code_rooms r JOIN users u ON u.id=r.host_user_id
         WHERE r.room_code=$1 AND r.status='active' AND r.expires_at>NOW() FOR UPDATE OF r`,
        [normalizedCode(req.params.code)]
      );
      if (!locked.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ message: "This room does not exist or has ended." });
      }
      const room = locked.rows[0];
      await client.query(
        `INSERT INTO code_room_participants(room_id,user_id) VALUES($1,$2)
         ON CONFLICT(room_id,user_id) DO UPDATE SET joined_at=NOW(), left_at=NULL`,
        [room.id, req.user.userId]
      );
      await client.query("COMMIT");
      const details = await roomState(room, req.user.userId);
      if (!details) return res.status(404).json({ message: "This room has ended." });
      res.json({ room: details });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      console.error("Join room error:", error.message);
      res.status(500).json({ message: "Could not join the room." });
    } finally { client.release(); }
  });

  app.get("/api/rooms/:code", authMiddleware, async (req, res) => {
    try {
      const room = await activeRoomByCode(req.params.code);
      if (!room) return res.status(404).json({ message: "This room does not exist or has ended." });
      const details = await roomState(room, req.user.userId);
      if (!details) return res.status(403).json({ message: "Join this room to access its workspace." });
      res.json({ room: details });
    } catch (error) { console.error("Get room error:", error.message); res.status(500).json({ message: "Could not load the room." }); }
  });

  app.post("/api/rooms/:code/leave", authMiddleware, async (req, res) => {
    try {
      const room = await activeRoomByCode(req.params.code);
      if (!room) return res.status(404).json({ message: "This room is no longer active." });
      if (room.host_user_id === req.user.userId) return res.status(409).json({ message: "The host must end the room rather than leave it." });
      await pool.query("UPDATE code_room_participants SET left_at=NOW() WHERE room_id=$1 AND user_id=$2 AND left_at IS NULL", [room.id, req.user.userId]);
      const clients = await io.in(`room:${room.id}`).fetchSockets();
      clients.filter((client) => client.data.userId === req.user.userId).forEach((client) => client.disconnect(true));
      io.to(`room:${room.id}`).emit("participant-left", { userId: req.user.userId });
      res.json({ success: true });
    } catch (error) { console.error("Leave room error:", error.message); res.status(500).json({ message: "Could not leave the room." }); }
  });

  app.post("/api/rooms/:code/end", authMiddleware, async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query(
        `UPDATE code_rooms SET status='ended', ended_at=NOW(), project_files='{}'::jsonb
         WHERE room_code=$1 AND host_user_id=$2 AND status='active' AND expires_at>NOW() RETURNING id`,
        [normalizedCode(req.params.code), req.user.userId]
      );
      if (!result.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ message: "Room not found, inactive, or you are not its host." });
      }
      const roomId = result.rows[0].id;
      await client.query("DELETE FROM code_room_documents WHERE room_id=$1", [roomId]);
      await client.query("UPDATE code_room_participants SET left_at=NOW() WHERE room_id=$1 AND left_at IS NULL", [roomId]);
      await client.query("COMMIT");
      io.to(`room:${roomId}`).emit("room-ended", { reason: "host-ended" });
      io.in(`room:${roomId}`).disconnectSockets(true);
      destroyRoomDocs(roomId);
      res.json({ success: true });
    } catch (error) { await client.query("ROLLBACK").catch(() => {}); console.error("End room error:", error.message); res.status(500).json({ message: "Could not end the room." }); }
    finally { client.release(); }
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error("Authentication required"));
      const jwt = require("jsonwebtoken");
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      socket.data.userId = decoded.userId;
      next();
    } catch { next(new Error("Invalid or expired token")); }
  });

  io.on("connection", (socket) => {
    socket.on("join-room", async ({ code } = {}) => {
      try {
        const room = await activeRoomByCode(code);
        if (!room || !await isMember(room.id, socket.data.userId)) return socket.emit("room-error", { message: "Room access is not active. Join again from the invitation." });
        socket.data.roomId = room.id;
        socket.join(`room:${room.id}`);
        await updateRtcPrimary(room.id, socket.data.userId);
        const dbDocs = await pool.query("SELECT file_name, language, yjs_state FROM code_room_documents WHERE room_id=$1", [room.id]);
        let roomDocs = docsByRoom.get(room.id);
        if (!roomDocs) docsByRoom.set(room.id, roomDocs = new Map());
        for (const row of dbDocs.rows) {
          if (!roomDocs.has(row.file_name)) {
            const doc = new Y.Doc();
            Y.applyUpdate(doc, new Uint8Array(row.yjs_state));
            roomDocs.set(row.file_name, doc);
          }
        }
        const docs = [...roomDocs.entries()].map(([fileName, doc]) => ({ fileName, state: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64") }));
        const participants = await pool.query("SELECT p.user_id AS id,u.name FROM code_room_participants p JOIN users u ON u.id=p.user_id WHERE p.room_id=$1 AND p.left_at IS NULL", [room.id]);
        const onlineIds = onlineParticipants(room.id);
        socket.emit("room-joined", { room: publicRoom(room), docs, rtcPrimary: Boolean(socket.data.rtcPrimary), rtcIceServers: rtcIceServers(), participants: participants.rows.map((participant) => ({ ...participant, online: onlineIds.has(participant.id) })) });
        io.to(`room:${room.id}`).emit("presence", { participants: participants.rows.map((participant) => ({ ...participant, online: onlineIds.has(participant.id) })), changed: socket.data.userId });
      } catch (error) { console.error("Socket room join error:", error.message); socket.emit("room-error", { message: "Could not connect to the room." }); }
    });

    socket.on("doc-update", async ({ fileName, update } = {}) => {
      const roomId = socket.data.roomId;
      if (!roomId || typeof fileName !== "string" || typeof update !== "string" || update.length > 2_800_000) return;
      try {
        if (!await isMember(roomId, socket.data.userId)) return socket.emit("room-error", { message: "Room access has ended." });
        const roomDocs = docsByRoom.get(roomId);
        const doc = roomDocs?.get(fileName);
        if (!doc) return socket.emit("room-error", { message: "This file is not part of the room." });
        const binary = Buffer.from(update, "base64");
        if (binary.length > 2_000_000) return;
        Y.applyUpdate(doc, new Uint8Array(binary), socket.id);
        socket.to(`room:${roomId}`).emit("doc-update", { fileName, update });
        await persistDocument(pool, roomId, fileName, doc);
      } catch (error) { console.error("Room document update error:", error.message); }
    });

    socket.on("rtc-signal", async ({ targetUserId, signal } = {}) => {
      const roomId = socket.data.roomId;
      if (!roomId || !socket.data.rtcPrimary || targetUserId == null || !validRtcSignal(signal)) return;
      if (!allowSocketRate(socket, "rtcRate", RTC_MAX_EVENTS_PER_WINDOW, RTC_WINDOW_MS)) return;
      try {
        if (String(targetUserId) === String(socket.data.userId) || !await isMember(roomId, socket.data.userId) || !await isMember(roomId, targetUserId)) return;
        if (Buffer.byteLength(JSON.stringify(signal), "utf8") > 220_000) return;
        const recipients = await io.in(`room:${roomId}`).fetchSockets();
        const recipient = recipients.filter((client) => String(client.data.userId) === String(targetUserId)).sort((a, b) => a.id.localeCompare(b.id))[0];
        recipient?.emit("rtc-signal", { fromUserId: socket.data.userId, signal });
      } catch (error) { console.error("Room video signal error:", error.message); }
    });

    socket.on("rtc-leave", async ({ targetUserId } = {}) => {
      const roomId = socket.data.roomId;
      if (!roomId || !socket.data.rtcPrimary || targetUserId == null || String(targetUserId) === String(socket.data.userId) || !allowSocketRate(socket, "rtcRate", RTC_MAX_EVENTS_PER_WINDOW, RTC_WINDOW_MS)) return;
      try {
        if (!await isMember(roomId, socket.data.userId) || !await isMember(roomId, targetUserId)) return;
        const recipients = await io.in(`room:${roomId}`).fetchSockets();
        recipients.filter((client) => String(client.data.userId) === String(targetUserId)).forEach((client) => client.emit("rtc-leave", { fromUserId: socket.data.userId }));
      } catch (error) { console.error("Room video leave error:", error.message); }
    });

    socket.on("room-chat", async ({ text } = {}) => {
      const roomId = socket.data.roomId;
      if (!roomId || typeof text !== "string" || !text.trim() || text.length > 1000 || !allowSocketRate(socket, "chatRate", 30, 10_000)) return;
      try {
        if (!await isMember(roomId, socket.data.userId)) return;
        const users = await pool.query("SELECT name FROM users WHERE id=$1", [socket.data.userId]);
        io.to(`room:${roomId}`).emit("room-chat", { id: `${socket.id}-${Date.now()}`, userId: socket.data.userId, name: users.rows[0]?.name || "Room member", text: text.trim(), createdAt: new Date().toISOString() });
      } catch (error) { console.error("Room chat error:", error.message); }
    });

    socket.on("leave-room", () => socket.disconnect(true));
    socket.on("disconnect", async () => {
      const roomId = socket.data.roomId;
      if (!roomId) return;
      try {
        const remaining = await io.in(`room:${roomId}`).fetchSockets();
        if (!remaining.some((client) => String(client.data.userId) === String(socket.data.userId))) socket.to(`room:${roomId}`).emit("rtc-peer-left", { userId: socket.data.userId });
        else await updateRtcPrimary(roomId, socket.data.userId);
        const participants = await pool.query("SELECT p.user_id AS id,u.name FROM code_room_participants p JOIN users u ON u.id=p.user_id JOIN code_rooms r ON r.id=p.room_id WHERE p.room_id=$1 AND p.left_at IS NULL AND r.status='active'", [roomId]);
        const onlineIds = onlineParticipants(roomId);
        io.to(`room:${roomId}`).emit("presence", { participants: participants.rows.map((participant) => ({ ...participant, online: onlineIds.has(participant.id) })), changed: socket.data.userId });
      } catch {}
    });
  });

  app.locals.initializeRooms = async () => {
    await pool.query(schema);
    await cleanupExpiredRooms();
    const timer = setInterval(() => cleanupExpiredRooms().catch((error) => console.error("Room expiry cleanup error:", error.message)), 5 * 60 * 1000);
    timer.unref?.();
  };
}

module.exports = createRoomRoutes;
