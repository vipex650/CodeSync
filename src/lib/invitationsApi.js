const API_ORIGIN = "http://localhost:5000";

async function request(path, options = {}) {
  const token = localStorage.getItem("codesync-token")?.trim();
  if (!token) throw new Error("Log in with your CodeSync account to manage invitations.");
  const response = await fetch(`${API_ORIGIN}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "The invitation request failed.");
  return data;
}

export const invitationsApi = {
  list: (box) => request(`/api/invitations?box=${box}`),
  listSharedProjects: () => request("/api/shared-projects"),
  searchUsers: (username) => request(`/api/users/search?username=${encodeURIComponent(username)}`),
  createProject: (payload) => request("/api/invitations/shared-project", { method: "POST", body: JSON.stringify(payload) }),
  accept: (id) => request(`/api/invitations/${encodeURIComponent(id)}/accept`, { method: "POST", body: "{}" }),
  decline: (id) => request(`/api/invitations/${encodeURIComponent(id)}/decline`, { method: "POST", body: "{}" }),
  cancel: (id) => request(`/api/invitations/${encodeURIComponent(id)}/cancel`, { method: "POST", body: "{}" }),
};
