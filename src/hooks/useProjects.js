import { useEffect, useState } from "react";
import { loadCurrentProjectId, loadProjects, saveProjects } from "../lib/storage/localProjectStore.js";

export function useProjects(starterFiles) {
  const [projects, setProjects] = useState(() => loadProjects(starterFiles));
  const [currentProjectId, setCurrentProjectId] = useState(loadCurrentProjectId);

  useEffect(() => {
    saveProjects(projects);
  }, [projects]);

  return { projects, setProjects, currentProjectId, setCurrentProjectId };
}