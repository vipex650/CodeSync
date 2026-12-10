import { normalizeRoomCode } from "./roomCode.js";

const API_ORIGIN = "http://localhost:5000";

async function request(path, options = {}, { authenticated = true } = {}) {
  const token = localStorage.getItem("codesync-token")?.trim();
  if (authenticated && !token) {
    throw new Error("Log in with an account to create, join, or manage Code Rooms. Guest/demo sessions cannot access rooms.");
  }
  const response = await fetch(`${API_ORIGIN}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "The room request failed.");
  return data;
}

export const roomsApi = {
  list: () => request("/api/rooms"),
  invitation: (code) => request(`/api/rooms/invitation/${encodeURIComponent(normalizeRoomCode(code))}`, {}, { authenticated: false }),
  details: (code) => request(`/api/rooms/${encodeURIComponent(normalizeRoomCode(code))}`),
  create: (name, project) => request("/api/rooms", { method: "POST", body: JSON.stringify({ name, projectId: project.id, projectName: project.name, files: project.files }) }),
  join: (code) => request(`/api/rooms/${encodeURIComponent(normalizeRoomCode(code))}/join`, { method: "POST", body: "{}" }),
  leave: (code) => request(`/api/rooms/${encodeURIComponent(normalizeRoomCode(code))}/leave`, { method: "POST", body: "{}" }),
  end: (code) => request(`/api/rooms/${encodeURIComponent(normalizeRoomCode(code))}/end`, { method: "POST", body: "{}" }),
  socketOrigin: API_ORIGIN,
};

