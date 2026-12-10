const API_ORIGIN = "http://localhost:5000";

async function request(path, options = {}) {
  const token = localStorage.getItem("codesync-token")?.trim();
  if (!token) throw new Error("Log in with a CodeSync account to access Shared Projects.");
  const response = await fetch(`${API_ORIGIN}${path}`, {
    ...options,
    headers: {
      ...(options.body && !(options.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });
  if (options.responseType === "blob") {
    if (!response.ok) { const error = await response.json().catch(() => ({})); throw new Error(error.message || "The request failed."); }
    return response.blob();
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "The Shared Project request failed.");
  return data;
}

const json = (method, value) => ({ method, body: JSON.stringify(value) });
const idPath = (id) => `/api/shared-projects/${encodeURIComponent(id)}`;

export const sharedProjectsApi = {
  list: () => request("/api/shared-projects"),
  create: (project) => request("/api/shared-projects", json("POST", project)),
  details: (id) => request(idPath(id)),
  update: (id, changes) => request(idPath(id), json("PATCH", changes)),
  remove: (id) => request(idPath(id), { method: "DELETE" }),
  members: (id) => request(`${idPath(id)}/members`),
  removeMember: (id, userId) => request(`${idPath(id)}/members/${encodeURIComponent(userId)}`, { method: "DELETE" }),
  leave: (id) => request(`${idPath(id)}/leave`, json("POST", {})),
  transfer: (id, userId) => request(`${idPath(id)}/transfer-ownership`, json("POST", { userId })),
  export: (id) => request(`${idPath(id)}/export`, { responseType: "blob" }),
  addFile: (id, filePath, file) => request(`${idPath(id)}/files`, json("POST", { filePath, ...file })),
  renameFile: (id, oldPath, newPath) => request(`${idPath(id)}/files`, json("PATCH", { oldPath, newPath })),
  deleteFile: (id, filePath) => request(`${idPath(id)}/files`, json("DELETE", { filePath })),
  addFolder: (id, folderPath) => request(`${idPath(id)}/folders`, json("POST", { folderPath })),
  renameFolder: (id, oldPath, newPath) => request(`${idPath(id)}/folders`, json("PATCH", { oldPath, newPath })),
  deleteFolder: (id, folderPath) => request(`${idPath(id)}/folders`, json("DELETE", { folderPath })),
  socketOrigin: API_ORIGIN,
};
