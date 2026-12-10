const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const authMiddleware = require("./middleware/authMiddleware");

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const normalizeEmail = (email) => String(email || "").trim().toLowerCase();
const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");
const safeToken = () => crypto.randomBytes(32).toString("base64url");
function responseIssue(invitation, recipientEmail, now = new Date(), userId = null) {
  if (!invitation) return { error: "Invitation not found.", status: 404 };
  const intendedRecipient = invitation.recipient_user_id
    ? String(invitation.recipient_user_id) === String(userId)
    : normalizeEmail(invitation.recipient_email) === normalizeEmail(recipientEmail);
  if (!intendedRecipient) return { error: "Invitation not found.", status: 404 };
  if (invitation.status !== "pending") return { error: "This invitation is no longer pending.", status: 409 };
  if (new Date(invitation.expires_at) <= now) return { error: "This invitation has expired.", status: 410 };
  return null;
}

async function deliverInvitation(email, url, subject, description) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) throw new Error("Email delivery is not configured. Set RESEND_API_KEY and EMAIL_FROM in backend/.env.");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [email], subject, html: `<p>${description}</p><p><a href="${url}">View invitation</a></p><p>If you do not have a CodeSync account, register first, then open this link after signing in.</p>` }),
  });
  if (!response.ok) throw new Error("The invitation email could not be delivered. Check the email provider configuration.");
}

async function notifySenderStatus(pool, invitationId, status) {
  try {
    const result = await pool.query(`SELECT sender.email FROM invitations i JOIN users sender ON sender.id=i.sender_user_id WHERE i.id=$1`, [invitationId]);
    const email = result.rows[0]?.email;
    if (!email || !process.env.APP_ORIGIN) return;
    await deliverInvitation(email, `${String(process.env.APP_ORIGIN).replace(/\/$/, "")}/#workspace/invitations`, "CodeSync invitation status updated", `An invitation you sent was ${status}.`);
  } catch {
    // State changes should not be rolled back when optional email delivery is unavailable.
  }
}

function createInvitationRoutes({ app, pool }) {
  const schemas = ["001_invitations.sql", "002_usernames_and_project_invites.sql"]
    .map((file) => fs.readFileSync(path.join(__dirname, "migrations", file), "utf8"));

  async function expirePending(client = pool) {
    await client.query(`UPDATE invitations i SET status='expired'
      WHERE i.invitation_type='shared_project' AND i.status='pending' AND i.expires_at<=NOW()`);
  }

  async function recipientIdentity(client, userId) {
    const result = await client.query("SELECT email FROM users WHERE id=$1", [userId]);
    return normalizeEmail(result.rows[0]?.email);
  }

  async function respondToInvitation(client, invitationId, userId, action) {
    const email = await recipientIdentity(client, userId);
    const result = await client.query("SELECT * FROM invitations WHERE id=$1 FOR UPDATE", [invitationId]);
    const invitation = result.rows[0];
    const issue = responseIssue(invitation, email, new Date(), userId);
    if (issue?.status === 410 && invitation) {
      await client.query("UPDATE invitations SET status='expired' WHERE id=$1", [invitation.id]);
    }
    if (issue) return issue;
    if (invitation.invitation_type !== "shared_project") return { error: "This invitation is no longer supported.", status: 410 };
    if (invitation.recipient_user_id && invitation.recipient_user_id !== userId) return { error: "Invitation not found.", status: 404 };
    if (action === "accept") {
      await client.query(`INSERT INTO shared_project_members(project_id,user_id,role) VALUES($1,$2,'collaborator')
        ON CONFLICT(project_id,user_id) DO NOTHING`, [invitation.shared_project_id, userId]);
    }
    await client.query("UPDATE invitations SET status=$2, responded_at=NOW() WHERE id=$1", [invitation.id, action === "accept" ? "accepted" : "declined"]);
    return { invitation };
  }

  app.locals.initializeInvitations = async () => {
    for (const schema of schemas) await pool.query(schema);
    await expirePending();
    const timer = setInterval(() => expirePending().catch((error) => console.error("Invitation expiry cleanup error:", error.message)), 5 * 60 * 1000);
    timer.unref?.();
  };

  app.post("/api/invitations/shared-project", authMiddleware, async (req, res) => {
    const { project, sharedProjectId } = req.body || {};
    const recipientUserId = req.body?.recipientUserId;
    const recipientEmail = normalizeEmail(req.body?.recipientEmail);
    const userRecipient = recipientUserId !== undefined && recipientUserId !== null;
    const emailRecipient = Boolean(recipientEmail);
    if (userRecipient === emailRecipient) return res.status(400).json({ message: "Choose one CodeSync user or one unregistered email address." });
    if (userRecipient && !Number.isInteger(Number(recipientUserId))) return res.status(400).json({ message: "Choose a valid CodeSync user." });
    if (emailRecipient && (!emailPattern.test(recipientEmail) || recipientEmail.length > 320)) return res.status(400).json({ message: "Enter a valid recipient email address." });
    const useExistingProject = Boolean(sharedProjectId);
    if (useExistingProject && !/^[0-9a-f-]{36}$/i.test(sharedProjectId)) return res.status(400).json({ message: "Choose a valid Shared Project." });
    if (!useExistingProject && (!project || typeof project.id !== "string" || typeof project.name !== "string" || !project.name.trim() || project.name.length > 160 || !project.files || typeof project.files !== "object" || Array.isArray(project.files))) return res.status(400).json({ message: "Choose a valid project to share." });
    if (!useExistingProject && (Object.keys(project.files).length > 30 || Buffer.byteLength(JSON.stringify(project.files), "utf8") > 2_000_000)) return res.status(413).json({ message: "The project exceeds the supported size." });
    let email = recipientEmail;
    let intendedUserId = null;
    if (userRecipient) {
      const userResult = await pool.query("SELECT id,email FROM users WHERE id=$1", [Number(recipientUserId)]);
      if (!userResult.rowCount) return res.status(404).json({ message: "CodeSync user not found." });
      intendedUserId = userResult.rows[0].id;
      email = normalizeEmail(userResult.rows[0].email);
      if (String(intendedUserId) === String(req.user.userId)) return res.status(400).json({ message: "You cannot invite yourself." });
    } else {
      const registered = await pool.query("SELECT 1 FROM users WHERE lower(email)=$1", [email]);
      if (registered.rowCount) return res.status(409).json({ message: "This email already belongs to a CodeSync user. Search for their username instead." });
    }
    const client = await pool.connect();
    const token = emailRecipient ? safeToken() : null;
    let invitation;
    try {
      await client.query("BEGIN");
      await expirePending(client);
      let projectId;
      if (useExistingProject) {
        const accessible = await client.query(`SELECT sp.id FROM shared_projects sp
          JOIN shared_project_members m ON m.project_id=sp.id
          WHERE sp.id=$1 AND m.user_id=$2 AND m.role='admin' FOR UPDATE OF sp`, [sharedProjectId, req.user.userId]);
        if (!accessible.rowCount) { await client.query("ROLLBACK"); return res.status(403).json({ message: "Only the Shared Project Admin can invite developers." }); }
        projectId = accessible.rows[0].id;
      } else {
        const shared = await client.query(`INSERT INTO shared_projects(id,owner_user_id,source_project_id,name,files)
          VALUES($1,$2,$3,$4,$5::jsonb) ON CONFLICT(owner_user_id,source_project_id) DO UPDATE
          SET name=EXCLUDED.name,files=EXCLUDED.files,updated_at=NOW() RETURNING id`,
        [crypto.randomUUID(), req.user.userId, project.id, project.name.trim(), JSON.stringify(project.files)]);
        projectId = shared.rows[0].id;
        await client.query(`INSERT INTO shared_project_members(project_id,user_id,role) VALUES($1,$2,'admin') ON CONFLICT(project_id,user_id) DO UPDATE SET role='admin'`, [projectId, req.user.userId]);
      }
      const inserted = await client.query(`INSERT INTO invitations(id,invitation_type,shared_project_id,sender_user_id,recipient_email,recipient_user_id,token_hash,expires_at)
        VALUES($1,'shared_project',$2,$3,$4,$5,$6,NOW()+INTERVAL '7 days') RETURNING id`, [crypto.randomUUID(), projectId, req.user.userId, email, intendedUserId, token ? hashToken(token) : null]);
      invitation = inserted.rows[0];
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      if (error.code === "23505") return res.status(409).json({ message: "A pending invitation already exists for this email and project." });
      console.error("Create project invitation error:", error.message);
      return res.status(500).json({ message: "Could not create the invitation." });
    } finally { client.release(); }
    if (userRecipient) return res.status(201).json({ invitationId: invitation.id, message: "Invitation sent to CodeSync user." });
    const url = `${String(process.env.APP_ORIGIN || "").replace(/\/$/, "")}/invitation/${token}`;
    try {
      if (!process.env.APP_ORIGIN) throw new Error("Set APP_ORIGIN in backend/.env to the frontend origin.");
      await deliverInvitation(email, url, "You have a CodeSync project invitation", "You have been invited to collaborate on a shared CodeSync project.");
      res.status(201).json({ invitationId: invitation.id, message: "Invitation sent." });
    } catch (error) {
      await pool.query("UPDATE invitations SET status='cancelled',cancelled_at=NOW() WHERE id=$1 AND status='pending'", [invitation.id]).catch(() => {});
      res.status(503).json({ message: error.message });
    }
  });

  app.get("/api/invitations", authMiddleware, async (req, res) => {
    try {
      await expirePending();
      const box = req.query.box === "sent" ? "sent" : "received";
      const email = await recipientIdentity(pool, req.user.userId);
      const values = box === "sent" ? [req.user.userId] : [req.user.userId, email];
      const where = box === "sent" ? "i.sender_user_id=$1" : "(i.recipient_user_id=$1 OR (i.recipient_user_id IS NULL AND lower(i.recipient_email)=$2))";
      const result = await pool.query(`SELECT i.id,i.invitation_type,i.recipient_email,i.status,i.created_at,i.expires_at,
        u.name AS sender_name,u.username AS sender_username,recipient.name AS recipient_name,recipient.username AS recipient_username,
        sp.name AS project_name,sp.name AS target_name
        FROM invitations i JOIN users u ON u.id=i.sender_user_id
        LEFT JOIN users recipient ON recipient.id=i.recipient_user_id OR (i.recipient_user_id IS NULL AND lower(recipient.email)=lower(i.recipient_email))
        JOIN shared_projects sp ON sp.id=i.shared_project_id
        WHERE i.invitation_type='shared_project' AND ${where} ORDER BY i.created_at DESC`, values);
      res.json({ invitations: result.rows });
    } catch (error) { console.error("List invitations error:", error.message); res.status(500).json({ message: "Could not load invitations." }); }
  });

  app.get("/api/invitations/link/:token", authMiddleware, async (req, res) => {
    try {
      await expirePending();
      const email = await recipientIdentity(pool, req.user.userId);
      const result = await pool.query(`SELECT i.id,i.invitation_type,i.recipient_email,i.recipient_user_id,i.status,i.expires_at,u.name AS sender_name,u.username AS sender_username,
        sp.name AS target_name FROM invitations i JOIN users u ON u.id=i.sender_user_id
        JOIN shared_projects sp ON sp.id=i.shared_project_id WHERE i.token_hash=$1 AND i.invitation_type='shared_project'`, [hashToken(req.params.token)]);
      const invite = result.rows[0];
      if (!invite) return res.status(404).json({ message: "Invitation link is invalid." });
      if (invite.recipient_user_id ? String(invite.recipient_user_id) !== String(req.user.userId) : normalizeEmail(invite.recipient_email) !== email) return res.status(403).json({ message: "Sign in using the recipient account for this invitation." });
      if (invite.status !== "pending") return res.status(410).json({ message: `This invitation is ${invite.status}.` });
      res.json({ invitation: invite });
    } catch (error) { console.error("Validate invitation link error:", error.message); res.status(500).json({ message: "Could not validate this invitation." }); }
  });

  app.post("/api/invitations/:id/:action", authMiddleware, async (req, res) => {
    if (!['accept','decline'].includes(req.params.action)) return res.status(404).json({ message: "Not found." });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await respondToInvitation(client, req.params.id, req.user.userId, req.params.action);
      if (result.error) { await client.query("COMMIT"); return res.status(result.status).json({ message: result.error }); }
      await client.query("COMMIT");
      await notifySenderStatus(pool, req.params.id, req.params.action === "accept" ? "accepted" : "declined");
      res.json({ success: true, status: req.params.action === "accept" ? "accepted" : "declined" });
    } catch (error) { await client.query("ROLLBACK").catch(() => {}); console.error("Respond to invitation error:", error.message); res.status(500).json({ message: "Could not update invitation." }); }
    finally { client.release(); }
  });

  app.post("/api/invitations/link/:token/respond", authMiddleware, async (req, res) => {
    if (!['accept','decline'].includes(req.body?.action)) return res.status(400).json({ message: "Choose accept or decline." });
    const lookup = await pool.query("SELECT id FROM invitations WHERE token_hash=$1", [hashToken(req.params.token)]);
    if (!lookup.rowCount) return res.status(404).json({ message: "Invitation link is invalid." });
    req.params.id = lookup.rows[0].id;
    req.params.action = req.body.action;
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await respondToInvitation(client, req.params.id, req.user.userId, req.params.action);
      if (result.error) { await client.query("COMMIT"); return res.status(result.status).json({ message: result.error }); }
      await client.query("COMMIT");
      await notifySenderStatus(pool, req.params.id, req.params.action === "accept" ? "accepted" : "declined");
      res.json({ success: true, status: req.params.action === "accept" ? "accepted" : "declined" });
    } catch (error) { await client.query("ROLLBACK").catch(() => {}); console.error("Respond to linked invitation error:", error.message); res.status(500).json({ message: "Could not update invitation." }); }
    finally { client.release(); }
  });

  app.post("/api/invitations/:id/cancel", authMiddleware, async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await expirePending(client);
      const result = await client.query(`SELECT i.*,sp.owner_user_id FROM invitations i
        JOIN shared_projects sp ON sp.id=i.shared_project_id
        WHERE i.id=$1 AND i.invitation_type='shared_project' FOR UPDATE OF i`, [req.params.id]);
      const invitation = result.rows[0];
      if (!invitation) { await client.query("ROLLBACK"); return res.status(404).json({ message: "Invitation not found." }); }
      const projectAccess = await client.query("SELECT role FROM shared_project_members WHERE project_id=$1 AND user_id=$2", [invitation.shared_project_id, req.user.userId]);
      const authorized = invitation.sender_user_id === req.user.userId || invitation.owner_user_id === req.user.userId || projectAccess.rows[0]?.role === "admin";
      if (!authorized) { await client.query("ROLLBACK"); return res.status(403).json({ message: "You cannot cancel this invitation." }); }
      if (invitation.status !== "pending") { await client.query("ROLLBACK"); return res.status(409).json({ message: "Only pending invitations can be cancelled." }); }
      await client.query("UPDATE invitations SET status='cancelled',cancelled_at=NOW() WHERE id=$1", [invitation.id]);
      await client.query("COMMIT");
      await notifySenderStatus(pool, invitation.id, "cancelled");
      res.json({ success: true, status: "cancelled" });
    } catch (error) { await client.query("ROLLBACK").catch(() => {}); console.error("Cancel invitation error:", error.message); res.status(500).json({ message: "Could not cancel invitation." }); }
    finally { client.release(); }
  });
}

module.exports = { createInvitationRoutes, normalizeEmail, hashToken, emailPattern, safeToken, responseIssue };
