import React, { useEffect, useMemo, useState } from "react";
import "./dashboard.css";
import {
  Activity, Bell, ChevronDown, Cloud, Code2, CodeXml, DoorOpen, Ellipsis, Folder,
  FolderOpen, Gauge, LayoutDashboard, Link2, LogOut, Menu, Plus, Search, Settings,
  Share2, Users, X
} from "lucide-react";
import { invitationsApi } from "../../lib/invitationsApi.js";
import SharedProjectsPage from "../shared/SharedProjectsPage.jsx";

const sectionGroups = [
  { label: "WORKSPACE", items: [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "projects", label: "My Projects", icon: FolderOpen },
    { id: "shared", label: "Shared Projects", icon: Share2 },
  ] },
  { label: "COLLABORATION", items: [
    { id: "rooms", label: "Code Rooms", icon: CodeXml },
    { id: "invitations", label: "Invitations", icon: Users },
  ] },
  { label: "PERSONAL", items: [
    { id: "activity", label: "Activity", icon: Activity },
    { id: "settings", label: "Settings", icon: Settings },
  ] },
];
const sections = sectionGroups.flatMap(({ items }) => items);
const groupForSection = Object.fromEntries(sectionGroups.flatMap(({ label, items }) => items.map(({ id }) => [id, label === "COLLABORATION" ? "Collaboration" : "Workspace"])));

const titleFor = Object.fromEntries(sections.map(({ id, label }) => [id, label]));

function EmptyState({ title, children, className = "", action }) {
  return <div className={`cs-empty ${className}`}><span className="cs-empty-icon"><Folder size={20} /></span><h3>{title}</h3><p>{children}</p>{action}</div>;
}

function InvitationsPage({ projects = [], preferredProjectId = "" }) {
  const [tab, setTab] = useState("received");
  const [statusFilter, setStatusFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sharedProjects, setSharedProjects] = useState([]);
  const [projectChoice, setProjectChoice] = useState(projects[0] ? `local:${projects[0].id}` : "");
  const [recipientMode, setRecipientMode] = useState("username");
  const [usernameQuery, setUsernameQuery] = useState("");
  const [userMatches, setUserMatches] = useState([]);
  const [selectedUser, setSelectedUser] = useState(null);
  const [searchError, setSearchError] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [sending, setSending] = useState(false);
  const existingProjectOptions = sharedProjects.filter((project) => project.role === "admin");
  const existingSourceIds = new Set(existingProjectOptions.map((project) => project.source_project_id));
  const localProjectOptions = projects.filter((project) => !existingSourceIds.has(project.id));
  const projectOptions = [
    ...existingProjectOptions.map((project) => ({ key: `shared:${project.id}`, id: project.id, name: project.name, shared: true })),
    ...localProjectOptions.map((project) => ({ key: `local:${project.id}`, id: project.id, name: project.name, shared: false, project })),
  ];
  const refresh = async () => {
    setBusy(true); setError("");
    try { const result = await invitationsApi.list(tab); setItems(result.invitations || []); }
    catch (requestError) { setItems([]); setError(requestError.message); }
    finally { setBusy(false); }
  };
  useEffect(() => { refresh(); }, [tab]);
  useEffect(() => { invitationsApi.listSharedProjects().then((result) => setSharedProjects(result.projects || [])).catch(() => setSharedProjects([])); }, []);
  useEffect(() => { if (!projectOptions.some((option) => option.key === projectChoice)) setProjectChoice(projectOptions[0]?.key || ""); }, [projects, sharedProjects, projectChoice]);
  useEffect(() => { if (preferredProjectId && existingProjectOptions.some((project) => project.id === preferredProjectId)) setProjectChoice(`shared:${preferredProjectId}`); }, [preferredProjectId, sharedProjects]);
  useEffect(() => {
    setUserMatches([]); setSearchError("");
    if (recipientMode !== "username" || usernameQuery.trim().length < 2) return undefined;
    const timer = window.setTimeout(() => invitationsApi.searchUsers(usernameQuery.trim())
      .then((result) => setUserMatches(result.users || []))
      .catch((requestError) => setSearchError(requestError.message)), 250);
    return () => window.clearTimeout(timer);
  }, [usernameQuery, recipientMode]);
  const act = async (invitation, action) => {
    setError("");
    try { await invitationsApi[action](invitation.id); await refresh(); }
    catch (requestError) { setError(requestError.message); }
  };
  const send = async (event) => {
    event.preventDefault(); setSending(true); setError("");
    try {
      const selectedProject = projectOptions.find((option) => option.key === projectChoice);
      if (!selectedProject) throw new Error("Select a project to share.");
      const recipient = recipientMode === "username"
        ? selectedUser ? { recipientUserId: selectedUser.id } : null
        : recipientEmail.trim() ? { recipientEmail: recipientEmail.trim() } : null;
      if (!recipient) throw new Error(recipientMode === "username" ? "Search for and select a CodeSync user." : "Enter an email address.");
      await invitationsApi.createProject({ ...(selectedProject.shared ? { sharedProjectId: selectedProject.id } : { project: selectedProject.project }), ...recipient });
      setSelectedUser(null); setUsernameQuery(""); setRecipientEmail(""); setUserMatches([]);
      if (tab === "sent") await refresh();
      else setTab("sent");
    } catch (requestError) { setError(requestError.message); }
    finally { setSending(false); }
  };
  const filtered = items.filter((item) => (statusFilter === "all" || item.status === statusFilter) && `${item.target_name} ${item.recipient_email} ${item.sender_name} ${item.sender_username} ${item.recipient_name} ${item.recipient_username}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="cs-page-section cs-invitations-page">
    <div className="cs-page-heading"><div><div className="cs-eyebrow">COLLABORATION / INVITATIONS</div><h1>Invitations</h1><p>Manage your project and collaboration invitations.</p></div></div>
    <form className="cs-invitation-compose" onSubmit={send}>
      <strong>Invite a developer</strong>
      <div className="cs-invitation-compose-fields">
        <label className="cs-invitation-project-field">Shared Project<select aria-label="Shared Project" value={projectChoice} onChange={(event) => setProjectChoice(event.target.value)}>{projectOptions.length ? projectOptions.map((project) => <option key={project.key} value={project.key}>{project.name}</option>) : <option value="">No projects available</option>}</select></label>
        <div className="cs-invitation-recipient">
          <div className="cs-invitation-recipient-modes"><button type="button" className={recipientMode === "username" ? "active" : ""} onClick={() => { setRecipientMode("username"); setRecipientEmail(""); }}>CodeSync username</button><button type="button" className={recipientMode === "email" ? "active" : ""} onClick={() => { setRecipientMode("email"); setSelectedUser(null); setUsernameQuery(""); }}>Email invitation</button></div>
          {recipientMode === "username" ? <><input type="search" value={selectedUser ? `@${selectedUser.username}` : usernameQuery} onChange={(event) => { setSelectedUser(null); setUsernameQuery(event.target.value.replace(/^@/, "")); }} placeholder="Search username..." aria-label="Search CodeSync users by username" autoComplete="off" />{!selectedUser && usernameQuery.trim().length >= 2 && <div className="cs-username-results">{searchError ? <p>{searchError}</p> : userMatches.length ? userMatches.map((match) => <button type="button" key={match.id} onClick={() => { setSelectedUser(match); setUsernameQuery(match.username); setUserMatches([]); }}><strong>@{match.username}</strong><span>{match.name}</span></button>) : <p>No matching CodeSync users.</p>}</div>}</> : <input type="email" value={recipientEmail} onChange={(event) => setRecipientEmail(event.target.value)} placeholder="Email for an unregistered developer" aria-label="Email for unregistered developer" />}
        </div>
        <button className="cs-primary-button" disabled={sending || !projectOptions.length || (recipientMode === "username" ? !selectedUser : !recipientEmail.trim())}>{sending ? "Sending…" : "Send Invitation"}</button>
      </div>
      <small>Use a username for CodeSync users or email for new users. Access starts after acceptance.</small>
    </form>
    <div className="cs-invitation-tabs" role="tablist" aria-label="Invitation lists">
      <button role="tab" aria-selected={tab === "received"} className={tab === "received" ? "active" : ""} onClick={() => setTab("received")}>Received</button>
      <button role="tab" aria-selected={tab === "sent"} className={tab === "sent" ? "active" : ""} onClick={() => setTab("sent")}>Sent</button>
    </div>
    <div className="cs-list-toolbar cs-invitation-toolbar"><label><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search invitations..." aria-label="Search invitations" /></label><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter invitations by status"><option value="all">All</option>{["pending","accepted","declined","expired","cancelled"].map((status) => <option key={status} value={status}>{status[0].toUpperCase()+status.slice(1)}</option>)}</select></div>
    {error && <p className="cs-invitation-error" role="alert">{error}</p>}
    {busy ? <p className="cs-invitation-loading">Loading invitations…</p> : filtered.length ? <div className="cs-invitation-list">{filtered.map((item) => <article className="cs-invitation-card" key={item.id}><div className="cs-invitation-main"><span className="cs-project-icon"><FolderOpen size={18}/></span><div><h3>{item.target_name || "Unavailable project"}</h3><p>{tab === "received" ? `Invited by @${item.sender_username} · ${item.sender_name}` : `To ${item.recipient_username ? `@${item.recipient_username} · ${item.recipient_name}` : item.recipient_email}`}</p><small>{tab === "received" ? "Received" : "Sent"} {new Date(item.created_at).toLocaleDateString()}</small></div></div><span className={`cs-invitation-status status-${item.status}`}>{item.status}</span><div className="cs-invitation-actions">{tab === "received" && item.status === "pending" && <><button className="cs-primary-button" onClick={() => act(item,"accept")}>Accept</button><button className="cs-secondary-button" onClick={() => act(item,"decline")}>Decline</button></>}{tab === "sent" && item.status === "pending" && <button className="cs-secondary-button" onClick={() => act(item,"cancel")}>Cancel Invitation</button>}</div></article>)}</div> : <EmptyState title={tab === "received" ? "No invitations yet" : "No sent invitations"}>{tab === "received" ? "Invitations sent to you will appear here." : "Invitations you send will appear here."}</EmptyState>}
  </div>;
}

function ProjectCard({ project, openProject, renameProject, duplicateProject, exportProject, deleteProject, onStartRoom, compact = false }) {
  const files = Object.keys(project.files || {});
  const technologies = [...new Set(files.map((file) => {
    const extension = file.split(".").pop()?.toLowerCase();
    return ({ html: "HTML", htm: "HTML", css: "CSS", js: "JavaScript" })[extension];
  }).filter(Boolean))];
  const updated = project.updatedAt ? new Date(project.updatedAt).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" }) : "Not yet saved";
  const runAction = (event, action) => { event.currentTarget.closest("details")?.removeAttribute("open"); action(project); };
  return <article className="cs-project-card">
    <div className="cs-project-card-top"><span className="cs-project-icon"><Code2 size={20} /></span><details className="cs-more"><summary aria-label={`More actions for ${project.name}`}><Ellipsis size={19} /></summary><div className="cs-more-menu">{compact ? <button onClick={() => deleteProject(project)}>Delete project</button> : <><button onClick={(event) => runAction(event, renameProject)}>Rename</button><button onClick={(event) => runAction(event, duplicateProject)}>Duplicate</button><button onClick={(event) => runAction(event, exportProject)}>Download / Export</button><button onClick={() => deleteProject(project)}>Delete</button></>}</div></details></div>
    <h3>{project.name}</h3>
    <p className="cs-project-description">A local web project containing: {files.slice(0, 3).join(", ") || "none yet"}{files.length > 3 ? "…" : ""}</p>
    {technologies.length > 0 && <div className="cs-tags">{technologies.map((tag) => <span key={tag}>{tag}</span>)}</div>}
    <div className={`cs-project-meta ${compact ? "" : "cs-project-details"}`}><span>Updated {updated}</span></div>
    <div className="cs-project-actions"><button className="cs-open-button" onClick={() => openProject(project)}>{compact ? "Open project" : "Open Project"} <span>→</span></button><button className="cs-subtle-action" title={compact ? "Project invitations are not available yet" : "Shared project invitations are not available yet"} disabled>Invite</button><button className="cs-subtle-action" onClick={() => onStartRoom(project)} title={compact ? "Create a room for this project" : "Create a temporary Code Room"}>Room</button></div>
  </article>;
}

function RoomCard({ room, onJoin, onEnd, onLeave, onCopy, onCopyCode, onShare, compact = false }) {
  const active = room.status === "active";
  const endedAt = room.endedAt ? new Date(room.endedAt).toLocaleDateString([], { month: "short", day: "numeric" }) : "recently";
  return <article className={`cs-room-card ${active ? "" : "is-ended"}`}><div className="cs-room-card-head"><span className={`cs-room-status ${active ? "" : "is-ended"}`}><i /> {active ? "LIVE" : room.status === "expired" ? "EXPIRED" : "ENDED"}</span><strong>{room.name}</strong>{active && <button className="cs-room-copy" onClick={() => onCopy(room.code)} title="Copy invitation link"><Link2 size={15} /></button>}</div><p>{room.projectName} <span>·</span> Hosted by {compact ? room.hostName || "CodeSync user" : room.isHost ? "You" : room.hostName || "CodeSync user"}</p><div className="cs-room-card-foot"><span>{active ? `${room.participantCount || 0} participants online` : `Ended ${endedAt}`}</span>{active && <button className="cs-room-code-copy" onClick={() => onCopyCode(room.code)} title="Copy room code">Code <b>{room.code}</b> <span>Copy</span></button>}{active && <div>{room.isHost ? <><button onClick={() => onJoin(room.code)}>Open room</button><button onClick={() => onShare(room)}>Share invite</button><button className="cs-room-end" onClick={() => onEnd(room)}>End room</button></> : compact ? <button onClick={() => onJoin(room.code)}>Join room</button> : <><button onClick={() => onJoin(room.code)}>View Participants</button><button onClick={() => onShare(room)}>Share Invite</button><button className="cs-room-end" onClick={() => onLeave(room)}>Leave Room</button></>}</div>}</div></article>;
}

export default function DashboardPage({ projects, setProjects, handleLogout, createProject, deleteProject, openProject, onOpenSharedProject, onOpenInvitations, dashboardSearch, setDashboardSearch, authUser, setAuthUser, rooms = [], recentRooms = [], roomsLoading = false, roomsError = "", refreshRooms, onCreateRoom, onJoinRoom, onEndRoom, onLeaveRoom }) {
  const sectionFromHash = () => {
    const candidate = window.location.hash.replace(/^#workspace\/?/, "");
    return sections.some(({ id }) => id === candidate) ? candidate : "overview";
  };
  const [activeSection, setActiveSection] = useState(sectionFromHash);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [pendingInvitationCount, setPendingInvitationCount] = useState(0);
  const [roomModal, setRoomModal] = useState("");
  const [roomName, setRoomName] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState(projects[0]?.id || "");
  const [joinCode, setJoinCode] = useState("");
  const [roomError, setRoomError] = useState("");
  const [roomBusy, setRoomBusy] = useState(false);
  const [projectSearch, setProjectSearch] = useState("");
  const [inviteProjectId, setInviteProjectId] = useState("");
  const user = authUser || (() => { try { return JSON.parse(localStorage.getItem("codesync-user") || "null") || JSON.parse(localStorage.getItem("codesync-demo-session") || "null"); } catch { return null; } })();
  const [usernameDraft, setUsernameDraft] = useState(user?.username || "");
  const [usernameMessage, setUsernameMessage] = useState("");
  const [usernameSaving, setUsernameSaving] = useState(false);
  const refreshInvitationCount = async () => {
    if (!localStorage.getItem("codesync-token")) { setPendingInvitationCount(0); return; }
    try { const result = await invitationsApi.list("received"); setPendingInvitationCount((result.invitations || []).filter((item) => item.status === "pending").length); }
    catch { setPendingInvitationCount(0); }
  };
  const displayName = user?.name?.trim() || (user?.email ? user.email.split("@")[0] : "Guest");
  const globalProjectMatches = useMemo(() => projects.filter((project) => project.name.toLowerCase().includes(dashboardSearch.trim().toLowerCase())), [projects, dashboardSearch]);
  const matchingSections = useMemo(() => sections.filter((section) => section.label.toLowerCase().includes(dashboardSearch.trim().toLowerCase())), [dashboardSearch]);
  const matchingRooms = useMemo(() => rooms.filter((room) => room.status === "active" && `${room.name} ${room.projectName}`.toLowerCase().includes(dashboardSearch.trim().toLowerCase())), [rooms, dashboardSearch]);
  const selectSection = (id) => {
    if (!sections.some((section) => section.id === id)) return;
    setActiveSection(id);
    setMobileNavOpen(false);
    setProfileOpen(false);
    setNotificationsOpen(false);
    if (id !== "projects") setProjectSearch("");
    window.history.pushState({}, "", `${window.location.pathname}${window.location.search}#workspace/${id}`);
  };
  useEffect(() => {
    const syncSectionFromUrl = () => setActiveSection(sectionFromHash());
    window.addEventListener("popstate", syncSectionFromUrl);
    window.addEventListener("hashchange", syncSectionFromUrl);
    return () => {
      window.removeEventListener("popstate", syncSectionFromUrl);
      window.removeEventListener("hashchange", syncSectionFromUrl);
    };
  }, []);
  useEffect(() => {
    refreshInvitationCount();
    const timer = window.setInterval(refreshInvitationCount, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const renameProject = (project) => {
    const nextName = window.prompt("Rename project", project.name);
    if (!nextName?.trim()) return;
    setProjects((items) => items.map((item) => item.id === project.id ? { ...item, name: nextName.trim(), updatedAt: new Date().toISOString() } : item));
  };
  const duplicateProject = (project) => {
    const copy = JSON.parse(JSON.stringify(project));
    copy.id = `project-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    copy.name = `${project.name} copy`;
    copy.updatedAt = new Date().toISOString();
    setProjects((items) => [copy, ...items]);
  };
  const exportProject = (project) => {
    const content = Object.entries(project.files || {}).map(([name, file]) => `/* ===== ${name} ===== */\n${file.content || ""}`).join("\n\n");
    const url = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${project.name.trim().replace(/[^\w.-]+/g, "-") || "codesync-project"}.txt`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const projectContent = (limit, showCreateAction = false, projectFilter = projectSearch) => {
    const filtered = projectFilter ? projects.filter((project) => project.name.toLowerCase().includes(projectFilter.trim().toLowerCase())) : projects;
    if (filtered.length) return <div className="cs-project-grid">{(limit ? filtered.slice(0, limit) : filtered).map((project) => <ProjectCard key={project.id} project={project} openProject={openProject} renameProject={renameProject} duplicateProject={duplicateProject} exportProject={exportProject} deleteProject={deleteProject} compact={Boolean(limit)} onStartRoom={(selected) => { setSelectedProjectId(selected.id); setRoomError(""); setRoomModal("create"); }} />)}</div>;
    if (projects.length) return <EmptyState title="No projects match your search">Try a different project name.</EmptyState>;
    return showCreateAction ? <EmptyState title="No projects yet" action={<button className="cs-primary-button cs-empty-action" onClick={createProject}><Plus size={15} /> Create New Project</button>}>Create your first project and start building.</EmptyState> : <EmptyState title="No projects yet">Create a project to start building in your workspace.</EmptyState>;
  };

  const copyRoomLink = async (code) => {
    try { await navigator.clipboard.writeText(`${window.location.origin}/join/${code}`); }
    catch { setRoomError(`Clipboard access was blocked. Copy this room code: ${code}`); }
  };
  const copyRoomCode = async (code) => {
    try { await navigator.clipboard.writeText(code); }
    catch { setRoomError(`Copy this room code: ${code}`); }
  };
  const shareRoom = async (room) => {
    const url = `${window.location.origin}/join/${room.code}`;
    if (navigator.share) {
      try { await navigator.share({ title: `Join ${room.name} on CodeSync`, text: `Collaborate on ${room.projectName} in CodeSync.`, url }); return; }
      catch (error) { if (error.name === "AbortError") return; }
    }
    await copyRoomLink(room.code);
  };
  const submitCreateRoom = async (event) => {
    event.preventDefault();
    const project = projects.find((item) => item.id === selectedProjectId);
    if (!project) return setRoomError("Create or select a project first.");
    setRoomBusy(true); setRoomError("");
    try { await onCreateRoom(roomName.trim(), project); setRoomModal(""); setRoomName(""); }
    catch (error) { setRoomError(error.message); }
    finally { setRoomBusy(false); }
  };
  const submitJoinRoom = async (event) => {
    event.preventDefault(); setRoomBusy(true); setRoomError("");
    try { await onJoinRoom(joinCode.trim()); setRoomModal(""); }
    catch (error) { setRoomError(error.message); }
    finally { setRoomBusy(false); }
  };
  const endRoom = async (room) => {
    if (!window.confirm(`End “${room.name}”? Participants will lose access to this room.`)) return;
    try { await onEndRoom(room.code); await refreshRooms(); }
    catch (error) { setRoomError(error.message); }
  };
  const leaveRoom = async (room) => {
    if (!window.confirm(`Leave “${room.name}”?`)) return;
    try { await onLeaveRoom(room.code); await refreshRooms(); }
    catch (error) { setRoomError(error.message); }
  };
  const openRoomFromSearch = async (room) => {
    setDashboardSearch("");
    setSearchOpen(false);
    try { await onJoinRoom(room.code); }
    catch (error) { setRoomError(error.message); selectSection("rooms"); }
  };
  const roomList = rooms.length ? <div className="cs-room-list">{rooms.map((room) => <RoomCard key={room.id} room={room} onJoin={onJoinRoom} onEnd={endRoom} onLeave={leaveRoom} onCopy={copyRoomLink} onCopyCode={copyRoomCode} onShare={shareRoom} />)}</div> : <EmptyState title="No active rooms">Create a room from one of your projects, or join with an invitation code.</EmptyState>;
  const recentRoomList = recentRooms.length ? <div className="cs-room-list">{recentRooms.map((room) => <RoomCard key={room.id} room={room} onJoin={onJoinRoom} onEnd={endRoom} onLeave={leaveRoom} onCopy={copyRoomLink} onCopyCode={copyRoomCode} onShare={shareRoom} />)}</div> : <EmptyState title="No recently ended rooms">Ended sessions from the past week will appear here.</EmptyState>;
  const saveUsername = async (event) => {
    event.preventDefault(); setUsernameSaving(true); setUsernameMessage("");
    try {
      const response = await fetch("http://localhost:5000/api/auth/username", { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("codesync-token") || ""}` }, body: JSON.stringify({ username: usernameDraft }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Could not update username.");
      setUsernameDraft(data.user.username); setAuthUser?.(data.user); localStorage.setItem("codesync-user", JSON.stringify(data.user)); setUsernameMessage("Username updated.");
    } catch (requestError) { setUsernameMessage(requestError.message); }
    finally { setUsernameSaving(false); }
  };

  return <div className="cs-dashboard">
    {mobileNavOpen && <button className="cs-mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
    <aside className={`cs-sidebar ${mobileNavOpen ? "is-open" : ""}`}>
      <button className="cs-brand" onClick={() => selectSection("overview")}><span className="cs-brand-mark"><Code2 size={19} /></span><span>Code<strong>Sync</strong></span></button>
      <nav className="cs-side-nav" aria-label="Dashboard navigation">{sectionGroups.map(({ label: groupLabel, items }) => <div className="cs-nav-group" key={groupLabel}><div className="cs-sidebar-label">{groupLabel}</div>{items.map(({ id, label, icon: Icon }) => <button key={id} className={activeSection === id ? "active" : ""} onClick={() => selectSection(id)} aria-current={activeSection === id ? "page" : undefined}><Icon size={17} /><span>{label}</span>{id === "projects" && <small>{projects.length}</small>}</button>)}</div>)}</nav>
      <div className="cs-sidebar-bottom"><div className="cs-cloud-sync-card" aria-label="Cloud Sync, Cloud storage and backup"><span className="cs-cloud-sync-icon"><Cloud size={17} /></span><span><strong>Cloud Sync</strong><small>Cloud storage &amp; backup</small></span></div><button className="cs-sidebar-logout" onClick={handleLogout}><LogOut size={16} /> Log out</button></div>
    </aside>
    <div className="cs-main-column">
      <header className="cs-topbar">
        <button className="cs-mobile-menu" aria-label={mobileNavOpen ? "Close menu" : "Open menu"} onClick={() => setMobileNavOpen(!mobileNavOpen)}>{mobileNavOpen ? <X size={20} /> : <Menu size={20} />}</button>
        <div className="cs-breadcrumb"><span>{groupForSection[activeSection]}</span><i>/</i><strong>{titleFor[activeSection]}</strong></div>
        <div className="cs-topbar-actions">
          {searchOpen && <div className="cs-search-wrap"><div className="cs-top-search"><Search size={16} /><input autoFocus aria-label="Search projects and workspace" placeholder="Search projects and workspace" value={dashboardSearch} onChange={(event) => setDashboardSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") setSearchOpen(false); }} /></div><div className="cs-search-results" role="region" aria-label="Search results"><div className="cs-popover-label">PROJECTS</div>{globalProjectMatches.slice(0, 5).map((project) => <button key={project.id} onClick={() => { setSearchOpen(false); setDashboardSearch(""); openProject(project); }}><FolderOpen size={14} /><span>{project.name}</span></button>)}{globalProjectMatches.length === 0 && <p>No matching projects.</p>}<div className="cs-popover-label">CODE ROOMS</div>{matchingRooms.slice(0, 3).map((room) => <button key={room.id} onClick={() => openRoomFromSearch(room)}><CodeXml size={14} /><span>{room.name}</span></button>)}{matchingRooms.length === 0 && <p>No matching active rooms.</p>}<div className="cs-popover-label">WORKSPACE</div>{matchingSections.slice(0, 5).map(({ id, label, icon: Icon }) => <button key={id} onClick={() => { setDashboardSearch(""); selectSection(id); setSearchOpen(false); }}><Icon size={14} /><span>{label}</span></button>)}</div></div>}
          <button className={`cs-top-icon ${searchOpen ? "is-active" : ""}`} aria-label={searchOpen ? "Close search" : "Search"} aria-expanded={searchOpen} onClick={() => { setSearchOpen((open) => !open); setNotificationsOpen(false); setProfileOpen(false); if (searchOpen) setDashboardSearch(""); }}><Search size={18} /></button>
          <div className="cs-notification-wrap"><button className={`cs-top-icon ${notificationsOpen ? "is-active" : ""}`} aria-label={pendingInvitationCount ? `Notifications, ${pendingInvitationCount} pending invitations` : "Notifications"} aria-expanded={notificationsOpen} onClick={() => { setNotificationsOpen((open) => !open); setSearchOpen(false); setProfileOpen(false); refreshInvitationCount(); }}><Bell size={18} />{pendingInvitationCount > 0 && <i className="cs-notification-dot" />}</button>{notificationsOpen && <div className="cs-notification-panel"><strong>Notifications</strong><p>{pendingInvitationCount ? `You have ${pendingInvitationCount} pending invitation${pendingInvitationCount === 1 ? "" : "s"}.` : "You’re all caught up. New invitations will appear here."}</p><button onClick={() => { selectSection("invitations"); refreshInvitationCount(); }}>View invitations</button></div>}</div>
          <div className="cs-profile-wrap"><button className="cs-profile-button" onClick={() => { setProfileOpen(!profileOpen); setSearchOpen(false); setNotificationsOpen(false); }} aria-expanded={profileOpen}><span className="cs-avatar">{displayName.slice(0, 1).toUpperCase()}</span><span className="cs-profile-name">{displayName}</span><ChevronDown size={15} /></button>{profileOpen && <div className="cs-profile-menu"><div className="cs-profile-menu-user"><strong>{displayName}</strong><small>{user?.username ? `@${user.username} · ` : ""}{user?.email || "Local demo workspace"}</small></div><button onClick={() => selectSection("settings")}><Settings size={15} /> Account &amp; settings</button></div>}</div>
        </div>
      </header>
      <main className="cs-dashboard-main">
        {activeSection === "overview" && <>
          <div className="cs-welcome"><div><div className="cs-eyebrow">YOUR WORKSPACE</div><h1>Welcome back, <span>{displayName}.</span></h1><p>Your workspace is ready. What are we building today?</p></div><div className="cs-quick-actions"><button className="cs-primary-button" onClick={createProject}><Plus size={17} /> New Project</button><button className="cs-secondary-button" onClick={() => { setRoomError(""); setRoomModal("join"); }}><DoorOpen size={16} /> Join Room</button></div></div>
          <div className="cs-overview-layout"><div className="cs-overview-main">
            <section className="cs-section"><div className="cs-section-heading"><div><h2>My Projects</h2><p>Your recent work, saved in this browser</p></div><button className="cs-view-link" onClick={() => selectSection("projects")}>View all <span>→</span></button></div>{projectContent(4, false, "")}</section>
            <section className="cs-section cs-lower-section"><div className="cs-section-heading"><div><h2>Shared Projects</h2><p>Projects shared with you</p></div><button className="cs-view-link" onClick={() => selectSection("shared")}>View all <span>→</span></button></div><EmptyState title="No shared projects yet">Projects shared with you will appear here when collaboration is available.</EmptyState></section>
            <section className="cs-section cs-lower-section"><div className="cs-section-heading"><div><h2>Active Code Rooms</h2><p>Live collaboration sessions</p></div><button className="cs-view-link" onClick={() => selectSection("rooms")}>View all <span>→</span></button></div>{roomsLoading ? <p className="cs-room-message">Loading rooms…</p> : roomsError ? <p className="cs-room-error">{roomsError}</p> : rooms.length ? <div className="cs-room-list">{rooms.slice(0, 2).map((room) => <RoomCard key={room.id} room={room} compact onJoin={onJoinRoom} onEnd={endRoom} onLeave={leaveRoom} onCopy={copyRoomLink} onCopyCode={copyRoomCode} onShare={shareRoom} />)}</div> : <EmptyState title="No active rooms">Create a room from one of your projects, or join with an invitation code.</EmptyState>}</section>
          </div><aside className="cs-activity-panel"><div className="cs-section-heading"><div><h2>Activity</h2><p>Recent workspace updates</p></div><button className="cs-view-link" onClick={() => selectSection("activity")}>View all</button></div><EmptyState className="cs-activity-empty" title="Nothing to show">New project and workspace activity will appear here.</EmptyState></aside></div>
          <div className="cs-local-footnote">Projects are stored locally in this browser and do not sync to the cloud.</div>
        </>}
        {activeSection === "projects" && <div className="cs-page-section"><div className="cs-page-heading"><div><div className="cs-eyebrow">YOUR WORKSPACE</div><h1>My Projects</h1><p>Manage and continue your projects.</p></div><button className="cs-primary-button" onClick={createProject}><Plus size={17} /> New Project</button></div><div className="cs-list-toolbar"><label><Search size={17} /><input aria-label="Search projects" placeholder="Search projects..." value={projectSearch} onChange={(event) => setProjectSearch(event.target.value)} /></label></div>{projectContent(undefined, true)}</div>}
        {activeSection === "shared" && <SharedProjectsPage projects={projects} onOpenProject={onOpenSharedProject} onInvitations={(projectId) => { setInviteProjectId(projectId || ""); (onOpenInvitations || (() => selectSection("invitations")))(); }} />}
        {activeSection === "rooms" && <div className="cs-page-section"><div className="cs-page-heading"><div><div className="cs-eyebrow">COLLABORATION</div><h1>Code Rooms</h1><p>Collaborate, debug and code together.</p></div><div className="cs-quick-actions"><button className="cs-primary-button" onClick={() => { setSelectedProjectId(projects[0]?.id || ""); setRoomError(""); setRoomModal("create"); }}><Plus size={16} /> Create Room</button><button className="cs-secondary-button" onClick={() => { setRoomError(""); setRoomModal("join"); }}><DoorOpen size={16} /> Join with code</button></div></div>{roomError && !roomModal && <p className="cs-room-error">{roomError}</p>}{roomsLoading ? <p className="cs-room-message">Loading rooms…</p> : roomsError ? <p className="cs-room-error">{roomsError}</p> : <><section className="cs-room-section"><div className="cs-section-heading"><div><h2>Active Rooms</h2><p>Rooms you can join now</p></div></div>{roomList}</section><section className="cs-room-section"><div className="cs-section-heading"><div><h2>Recently Ended</h2><p>Ended sessions are retained for seven days</p></div></div>{recentRoomList}</section></>}</div>}
        {activeSection === "invitations" && <InvitationsPage projects={projects} preferredProjectId={inviteProjectId} />}
        {activeSection === "activity" && <div className="cs-page-section"><div className="cs-page-heading"><div><div className="cs-eyebrow">WORKSPACE HISTORY</div><h1>Activity</h1><p>Recent changes and events across your workspace.</p></div></div><EmptyState title="No activity yet">Activity history is not available yet.</EmptyState></div>}
        {activeSection === "settings" && <div className="cs-page-section"><div className="cs-page-heading"><div><div className="cs-eyebrow">PREFERENCES</div><h1>Settings</h1><p>Your account and workspace details.</p></div></div><div className="cs-settings-card"><div className="cs-settings-row"><span className="cs-avatar">{displayName.slice(0, 1).toUpperCase()}</span><div><small>ACCOUNT</small><strong>{displayName}</strong><span>{user?.email || "Guest workspace"}</span></div></div>{user?.id && <div className="cs-settings-row"><span className="cs-settings-icon"><Users size={18}/></span><div className="cs-username-settings"><small>CODESYNC USERNAME</small><strong>@{user?.username || "username"}</strong><form onSubmit={saveUsername}><input aria-label="CodeSync username" autoComplete="username" maxLength={24} value={usernameDraft} onChange={(event) => setUsernameDraft(event.target.value)} /><button className="cs-secondary-button" disabled={usernameSaving}>{usernameSaving ? "Saving…" : "Save username"}</button></form>{usernameMessage && <span role="status">{usernameMessage}</span>}</div></div>}<div className="cs-settings-row"><span className="cs-settings-icon"><Gauge size={18} /></span><div><small>PROJECT STORAGE</small><strong>This browser</strong><span>Your projects are saved locally on this device.</span></div></div><div className="cs-settings-row"><span className="cs-settings-icon"><Settings size={18} /></span><div><small>WORKSPACE PREFERENCES</small><strong>Default editor workspace</strong><span>Additional preferences are not available yet.</span></div></div></div></div>}
      </main>
    </div>
    {roomModal && <div className="cs-room-modal-backdrop" role="presentation" onClick={() => !roomBusy && setRoomModal("")}><section className="cs-room-modal" role="dialog" aria-modal="true" aria-labelledby="cs-room-modal-title" onClick={(event) => event.stopPropagation()}><button className="cs-room-modal-close" aria-label="Close" onClick={() => setRoomModal("")}>×</button><div className="cs-eyebrow">{roomModal === "create" ? "START A SESSION" : "JOIN A SESSION"}</div><h2 id="cs-room-modal-title">{roomModal === "create" ? "Create a Code Room" : "Join a Code Room"}</h2><p>{roomModal === "create" ? "Invite friends to collaborate on a temporary copy of a local project." : "Enter the room code from your invitation."}</p>
      {roomModal === "create" ? <form onSubmit={submitCreateRoom}><label>Room name<input required maxLength={80} value={roomName} onChange={(event) => setRoomName(event.target.value)} placeholder="e.g. Friday build session" /></label><label>Project<select required value={selectedProjectId} onChange={(event) => setSelectedProjectId(event.target.value)}>{projects.length ? projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>) : <option value="">No projects available</option>}</select></label><div className="cs-room-snapshot-note">A temporary room snapshot is shared. Your browser-local project remains yours.</div><button className="cs-primary-button" type="submit" disabled={roomBusy || !projects.length}>{roomBusy ? "Creating room…" : "Create room"}</button></form> : <form onSubmit={submitJoinRoom}><label>Room code or invitation URL<input required maxLength={2048} value={joinCode} onChange={(event) => setJoinCode(event.target.value)} placeholder="Enter room code or invite URL" /></label><button className="cs-primary-button" type="submit" disabled={roomBusy}>{roomBusy ? "Joining room…" : "Join room"}</button></form>}
      {roomError && <p className="cs-room-error" role="alert">{roomError}</p>}
    </section></div>}
  </div>;
}
