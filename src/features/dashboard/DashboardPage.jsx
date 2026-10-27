import React from "react";
import {
  Code2, CirclePlus, FolderOpen, Search, Save, Clock3, Trash2, ArrowRight,
  Sparkles, Plus
} from "lucide-react";

export default function DashboardPage({ projects, setView, handleLogout, createProject, deleteProject, openProject, dashboardSearch, setDashboardSearch }) {
  const filteredProjects = projects.filter((project) => project.name.toLowerCase().includes(dashboardSearch.toLowerCase()));

  return (<div className="dashboard-page">
        <header className="dashboard-topbar">
          <button className="landing-brand dashboard-brand" onClick={() => setView("landing")}><span className="landing-logo"><Code2 size={21} /></span>Code<span>Sync</span></button>
          <div className="dashboard-top-actions"><button className="auth-back" onClick={handleLogout}>Logout</button><span className="local-badge"><span className="status-dot" /> Browser storage</span><button className="yellow-button" onClick={createProject}><CirclePlus size={17}/> New project</button></div>
        </header>
        <main className="dashboard-main">
          <div className="dashboard-heading"><div><div className="eyebrow"><span className="eyebrow-dot"/> YOUR WORKSPACE</div><h1>My <span>Projects.</span></h1><p>Pick up where you left off, or start building something new.</p></div><div className="project-count"><FolderOpen size={18}/><strong>{projects.length}</strong><span>{projects.length === 1 ? "project" : "projects"}</span></div></div>
          <div className="dashboard-toolbar"><div className="dashboard-search"><Search size={17}/><input value={dashboardSearch} onChange={(event) => setDashboardSearch(event.target.value)} placeholder="Search your projects…" aria-label="Search projects"/></div><span className="dashboard-storage-note"><Save size={14}/> Automatically saved on this device</span></div>
          {filteredProjects.length ? <div className="project-grid">{filteredProjects.map((project) => {
            const names = Object.keys(project.files || {});
            const stamp = project.updatedAt ? new Date(project.updatedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "Not yet saved";
            return <article className="project-card" key={project.id}><div className="project-card-art"><div className="project-card-icon"><Code2 size={23}/></div><span className="project-card-language">HTML · CSS · JS</span><div className="project-art-lines"><i/><i/><i/><i/></div></div><div className="project-card-content"><div className="project-card-title"><h2>{project.name}</h2><button className="project-delete" title={`Delete ${project.name}`} aria-label={`Delete ${project.name}`} onClick={() => deleteProject(project)}><Trash2 size={16}/></button></div><p>{names.length} {names.length === 1 ? "file" : "files"} · {names.slice(0, 3).join(", ")}{names.length > 3 ? "…" : ""}</p><div className="project-card-meta"><span><Clock3 size={13}/>{stamp}</span><button className="project-open" onClick={() => openProject(project)}>Open project <ArrowRight size={15}/></button></div></div></article>;
          })}</div> : <div className="dashboard-empty"><div className="dashboard-empty-icon"><Search size={23}/></div><h2>No projects found</h2><p>Try another search, or create a new project.</p><button className="yellow-button" onClick={createProject}><Plus size={16}/> New project</button></div>}
          <div className="dashboard-tip"><Sparkles size={17}/><div><strong>Your work stays on this device</strong><p>CodeSync saves projects automatically in this browser. They won't sync to other devices until we connect a database.</p></div></div>
        </main>
      </div>
  );
}
