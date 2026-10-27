const PROJECTS_KEY = "codesync-projects-v1";
const LEGACY_FILES_KEY = "codesync-starter-files";
const LEGACY_NAME_KEY = "codesync-starter-project-name";

export function loadProjects(starterFiles) {
  try {
    const stored = JSON.parse(localStorage.getItem(PROJECTS_KEY));
    if (Array.isArray(stored) && stored.length) return stored;

    const oldFiles = JSON.parse(localStorage.getItem(LEGACY_FILES_KEY)) || starterFiles;
    const oldName = localStorage.getItem(LEGACY_NAME_KEY) || "My First Project";
    return [{ id: "project-" + Date.now(), name: oldName, files: oldFiles, updatedAt: new Date().toISOString() }];
  } catch {
    return [{ id: "project-" + Date.now(), name: "My First Project", files: starterFiles, updatedAt: new Date().toISOString() }];
  }
}

export function loadCurrentProjectId() {
  try {
    const stored = JSON.parse(localStorage.getItem(PROJECTS_KEY));
    return Array.isArray(stored) && stored[0]?.id ? stored[0].id : null;
  } catch {
    return null;
  }
}

export function saveProjects(projects) {
  try {
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
  } catch {
    // The dashboard still works for this session if storage is full.
  }
}