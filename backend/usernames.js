const USERNAME_PATTERN = /^[a-z][a-z0-9_]{2,23}$/;
const normalizeUsername = (username) => String(username || "").trim().toLowerCase();
function usernameSearchPattern(query) {
  const normalized = normalizeUsername(query);
  if (normalized.length < 2 || normalized.length > 24 || !/^[a-z0-9_]+$/.test(normalized)) return null;
  return `%${normalized.replace(/[\\%_]/g, "\\$&")}%`;
}

module.exports = { USERNAME_PATTERN, normalizeUsername, usernameSearchPattern };
