const ROOM_CODE_PATTERN = /^[A-Z0-9_-]{12}$/i;
const INVITATION_PATH_PATTERN = /^\/join\/([A-Z0-9_-]{12})\/?$/i;

export function normalizeRoomCode(value, origin = window.location.origin) {
  const input = String(value || "").trim();
  if (ROOM_CODE_PATTERN.test(input)) return input.toUpperCase();

  let url;
  try {
    if (input.startsWith("/")) url = new URL(input, origin);
    else if (/^https?:\/\//i.test(input)) url = new URL(input);
  } catch {
    url = null;
  }

  const match = url && /^https?:$/.test(url.protocol) && url.pathname.match(INVITATION_PATH_PATTERN);
  if (match) return match[1].toUpperCase();
  throw new Error("Enter a valid 12-character CodeSync room code or an invitation URL ending in /join/:code.");
}

export function parseRoomRoute(pathname) {
  const match = String(pathname || "").match(/^\/(join|room)\/([^/]+)\/?$/i);
  if (!match) return null;
  let segment = match[2];
  try { segment = decodeURIComponent(segment); } catch {}
  try { segment = normalizeRoomCode(segment); } catch { segment = segment.toUpperCase(); }
  return { type: match[1].toLowerCase(), code: segment };
}
