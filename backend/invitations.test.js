const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeEmail, hashToken, emailPattern, safeToken, responseIssue } = require("./invitations");
const { USERNAME_PATTERN, normalizeUsername, usernameSearchPattern } = require("./usernames");

test("normalizes invitation addresses for identity and duplicate checks", () => {
  assert.equal(normalizeEmail("  Person@Example.COM "), "person@example.com");
  assert.equal(emailPattern.test(normalizeEmail("person@example.com")), true);
  assert.equal(emailPattern.test(normalizeEmail("not-an-email")), false);
});

test("invitation tokens are random opaque values and only hashes are stored", () => {
  const first = safeToken();
  const second = safeToken();
  assert.notEqual(first, second);
  assert.match(hashToken(first), /^[a-f0-9]{64}$/);
  assert.notEqual(hashToken(first), first);
});

test("recipient and pending-state checks gate responses", () => {
  const pending = { recipient_email: "person@example.com", status: "pending", expires_at: "2030-01-01T00:00:00Z" };
  assert.equal(responseIssue(pending, "other@example.com")?.status, 404);
  assert.equal(responseIssue({ ...pending, status: "accepted" }, "person@example.com")?.status, 409);
  assert.equal(responseIssue({ ...pending, status: "cancelled" }, "person@example.com")?.status, 409);
  assert.equal(responseIssue({ ...pending, status: "expired" }, "person@example.com")?.status, 409);
  assert.equal(responseIssue(pending, " PERSON@example.com ", new Date("2029-01-01T00:00:00Z")), null);
});

test("expired invitations cannot be accepted or declined", () => {
  const expired = { recipient_email: "person@example.com", status: "pending", expires_at: "2025-01-01T00:00:00Z" };
  assert.equal(responseIssue(expired, "person@example.com", new Date("2026-01-01T00:00:00Z"))?.status, 410);
});

test("username validation is normalized and enforces the account format", () => {
  assert.equal(normalizeUsername("  Dev_42 "), "dev_42");
  assert.equal(USERNAME_PATTERN.test(normalizeUsername("Dev_42")), true);
  assert.equal(USERNAME_PATTERN.test("2dev"), false);
  assert.equal(USERNAME_PATTERN.test("ab"), false);
  assert.equal(USERNAME_PATTERN.test("invalid-name"), false);
});

test("username search creates a safe, case-insensitive contains pattern", () => {
  assert.equal(usernameSearchPattern(" Dev "), "%dev%");
  assert.equal(usernameSearchPattern("a"), null);
  assert.equal(usernameSearchPattern("dev %"), null);
});

test("username-targeted invitations require the exact account id", () => {
  const invitation = { recipient_user_id: 42, recipient_email: "old@example.com", status: "pending", expires_at: "2030-01-01T00:00:00Z" };
  assert.equal(responseIssue(invitation, "new@example.com", new Date("2029-01-01"), 42), null);
  assert.equal(responseIssue(invitation, "old@example.com", new Date("2029-01-01"), 43)?.status, 404);
});
