import React, { useEffect, useMemo, useState } from "react";
import { Download, FolderOpen, MoreHorizontal, Plus, Search, Share2, Trash2, Users, UserMinus, Crown, Pencil } from "lucide-react";
import { sharedProjectsApi } from "../../lib/sharedProjectsApi.js";
import { starterFiles } from "../../data/starterFiles.js";

function saveBlob(blob, fileName) {
  const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = fileName; anchor.click(); URL.revokeObjectURL(url);
}

export default function SharedProjectsPage({ onOpenProject, onInvitations, projects = [] }) {
  const [items, setItems] = useState([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [description, setDescription] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(null);
  const refresh = async () => {
    try { setError(""); const result = await sharedProjectsApi.list(); setItems(result.projects || []); }
    catch (failure) { setError(failure.message); }
    finally { setLoading(false); }
  };
  useEffect(() => { refresh(); }, []);
  useEffect(() => {
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);
  const filtered = useMemo(() => items.filter((item) => `${item.name} ${item.description || ""}`.toLowerCase().includes(query.trim().toLowerCase())), [items, query]);
  const create = async (event) => {
    event.preventDefault(); setBusy(true); setError("");
    const source = projects.find((project) => String(project.id) === sourceId);
    try {
      const result = await sharedProjectsApi.create({ name: projectName.trim(), description: description.trim(), files: source?.files || starterFiles });
      setCreateOpen(false); setProjectName(""); setDescription(""); await refresh(); onOpenProject(result.project.id);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  };
  const updateProject = async (project, changes) => {
    setBusy(true); setError("");
    try { await sharedProjectsApi.update(project.id, { name: changes.name ?? project.name, description: changes.description ?? project.description ?? "" }); await refresh(); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  };
  const perform = async (project, action) => {
    setBusy(true); setError("");
    try {
      if (action === "delete") { if (!window.confirm(`Delete “${project.name}” for all members?`)) return; await sharedProjectsApi.remove(project.id); }
      if (action === "leave") { if (!window.confirm(`Leave “${project.name}”? The project and your contributions will remain.`)) return; await sharedProjectsApi.leave(project.id); }
      if (action === "rename") { const name = window.prompt("Rename shared project", project.name); if (!name?.trim() || name.trim() === project.name) return; await updateProject(project, { name: name.trim() }); return; }
      if (action === "export") { const blob = await sharedProjectsApi.export(project.id); saveBlob(blob, `${project.name.replace(/[^\w.-]+/g, "-")}.zip`); return; }
      if (action === "members") { const result = await sharedProjectsApi.members(project.id); setSelected({ ...project, members: result.members }); return; }
      if (action === "invite") { onInvitations(project.id); return; }
      await refresh();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  };
  const removeMember = async (project, member) => {
    if (!window.confirm(`Remove ${member.name} from “${project.name}”?`)) return;
    try { await sharedProjectsApi.removeMember(project.id, member.id); const result = await sharedProjectsApi.members(project.id); setSelected({ ...project, members: result.members }); await refresh(); }
    catch (failure) { setError(failure.message); }
  };
  const transfer = async (project, member) => {
    if (!window.confirm(`Transfer Admin ownership of “${project.name}” to ${member.name}? You will become a Collaborator.`)) return;
    try { await sharedProjectsApi.transfer(project.id, member.id); setSelected(null); await refresh(); }
    catch (failure) { setError(failure.message); }
  };
  return <div className="cs-page-section cs-shared-page">
    <div className="cs-page-heading"><div><div className="cs-eyebrow">COLLABORATION</div><h1>Shared Projects</h1><p>Projects you build together.</p></div><button className="cs-primary-button" onClick={() => setCreateOpen(true)}><Plus size={17} /> New Project</button></div>
    <div className="cs-list-toolbar"><label><Search size={17} /><input aria-label="Search shared projects" placeholder="Search projects..." value={query} onChange={(event) => setQuery(event.target.value)} /></label></div>
    {error && <p className="cs-room-error" role="alert">{error}</p>}
    {loading ? <p className="cs-room-message">Loading Shared Projects…</p> : filtered.length ? <div className="cs-project-grid">{filtered.map((project) => <article className="cs-project-card cs-shared-project-card" key={project.id}>
      <div className="cs-project-card-top"><span className="cs-project-icon"><Share2 size={18} /></span><details className="cs-more"><summary aria-label={`Actions for ${project.name}`}><MoreHorizontal size={17} /></summary><div className="cs-more-menu">{project.role === "admin" && <button onClick={() => perform(project, "rename")}><Pencil size={13} /> Rename</button>}<button onClick={() => perform(project, "members")}><Users size={13} /> Manage members</button><button onClick={() => perform(project, "export")}><Download size={13} /> Download / Export</button>{project.role === "admin" ? <button onClick={() => perform(project, "delete")}><Trash2 size={13} /> Delete project</button> : <button onClick={() => perform(project, "leave")}><UserMinus size={13} /> Leave project</button>}</div></details></div>
      <h3>{project.name}</h3><p className="cs-project-description">{project.description || "A persistent collaborative workspace."}</p><div className="cs-tags"><span>{Number(project.member_count) || 1} members</span><span>{project.role === "admin" ? "Admin" : "Collaborator"}</span><span>{Number(project.online_count) || 0} online</span></div><div className="cs-project-meta">Updated {project.updated_at ? new Date(project.updated_at).toLocaleDateString() : "recently"}</div>
      <div className="cs-project-actions"><button className="cs-open-button" onClick={() => onOpenProject(project.id)}><span><FolderOpen size={13} /> Open Project</span><span>→</span></button><button className="cs-subtle-action" onClick={() => perform(project, "members")}><Users size={14} /> Members</button></div>
      <div className="cs-project-actions cs-shared-secondary-actions">{project.role === "admin" && <button className="cs-subtle-action" onClick={() => perform(project, "invite")}><Plus size={14} /> Invite</button>}{project.role === "collaborator" && <button className="cs-subtle-action" onClick={() => perform(project, "leave")}><UserMinus size={14} /> Leave</button>}<button className="cs-subtle-action" onClick={() => perform(project, "export")}><Download size={14} /> Export</button></div>
    </article>)}</div> : <div className="cs-empty"><span className="cs-empty-icon"><Share2 size={20} /></span><h3>{query ? "No matching projects" : "No shared projects yet"}</h3><p>{query ? "Try another search." : "Collaborate with others on projects and build together."}</p>{!query && <button className="cs-primary-button cs-empty-action" onClick={() => setCreateOpen(true)}>Create Shared Project</button>}</div>}
    {createOpen && <div className="cs-room-modal-backdrop" role="presentation" onClick={() => !busy && setCreateOpen(false)}><section className="cs-room-modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}><button className="cs-room-modal-close" aria-label="Close" onClick={() => setCreateOpen(false)}>×</button><div className="cs-eyebrow">PERSISTENT WORKSPACE</div><h2>Create a Shared Project</h2><p>The project and its files will be saved centrally and available to its members.</p><form onSubmit={create}><label>Project name<input required maxLength={160} value={projectName} onChange={(event) => setProjectName(event.target.value)} /></label><label>Description<input maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} /></label><label>Start with a personal project (optional)<select value={sourceId} onChange={(event) => setSourceId(event.target.value)}><option value="">Starter files</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label><button className="cs-primary-button" disabled={busy}>{busy ? "Creating…" : "Create Shared Project"}</button></form></section></div>}
    {selected && <div className="cs-room-modal-backdrop" role="presentation" onClick={() => setSelected(null)}><section className="cs-room-modal cs-shared-members-modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}><button className="cs-room-modal-close" aria-label="Close" onClick={() => setSelected(null)}>×</button><div className="cs-eyebrow">SHARED PROJECT</div><h2>Members</h2><p>{selected.name} · {selected.members?.filter((member) => member.online).length || 0} online</p><div className="cs-shared-members-list">{selected.members?.map((member) => <div className="cs-shared-member" key={member.id}><span className={`cs-member-avatar ${member.online ? "online" : ""}`}>{member.name?.slice(0, 1)?.toUpperCase()}</span><span><strong>{member.name}</strong><small>@{member.username || "member"} · {member.role}</small></span><i className={member.online ? "online" : ""} title={member.online ? "Online" : "Offline"} />{selected.role === "admin" && member.role === "collaborator" && <><button title="Transfer ownership" onClick={() => transfer(selected, member)}><Crown size={14} /></button><button title="Remove collaborator" onClick={() => removeMember(selected, member)}><UserMinus size={14} /></button></>}</div>)}</div>{selected.role === "admin" && <button className="cs-primary-button" onClick={() => { const projectId = selected.id; setSelected(null); onInvitations(projectId); }}>Invite developers</button>}</section></div>}
  </div>;
}
