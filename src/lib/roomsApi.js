import { normalizeRoomCode } from "./roomCode.js";

const API_ORIGIN = "http://localhost:5000";

async function request(path, options = {}) {
  const token = localStorage.getItem("codesync-token");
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
  invitation: (code) => request(`/api/rooms/invitation/${encodeURIComponent(normalizeRoomCode(code))}`),
  details: (code) => request(`/api/rooms/${encodeURIComponent(normalizeRoomCode(code))}`),
  create: (name, project) => request("/api/rooms", { method: "POST", body: JSON.stringify({ name, projectId: project.id, projectName: project.name, files: project.files }) }),
  join: (code) => request(`/api/rooms/${encodeURIComponent(normalizeRoomCode(code))}/join`, { method: "POST", body: "{}" }),
  leave: (code) => request(`/api/rooms/${encodeURIComponent(normalizeRoomCode(code))}/leave`, { method: "POST", body: "{}" }),
  end: (code) => request(`/api/rooms/${encodeURIComponent(normalizeRoomCode(code))}/end`, { method: "POST", body: "{}" }),
  socketOrigin: API_ORIGIN,
};

