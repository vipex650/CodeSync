import React, { useMemo, useState } from "react";
import "./dashboard.css";
import {
  Activity, Bell, Check, ChevronDown, Code2, CodeXml, DoorOpen, Ellipsis, Folder,
  FolderOpen, Gauge, LayoutDashboard, Link2, LogOut, Menu, Plus, Search, Settings,
  Share2, Users, X
} from "lucide-react";

const sections = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "projects", label: "My Projects", icon: FolderOpen },
  { id: "shared", label: "Shared Projects", icon: Share2 },
  { id: "rooms", label: "Code Rooms", icon: CodeXml },
  { id: "invitations", label: "Invitations", icon: Users },
  { id: "activity", label: "Activity", icon: Activity },
  { id: "settings", label: "Settings", icon: Settings },
];

const titleFor = Object.fromEntries(sections.map(({ id, label }) => [id, label]));

function EmptyState({ title, children, className = "" }) {
  return <div className={`cs-empty ${className}`}><span className="cs-empty-icon"><Folder size={20} /></span><h3>{title}</h3><p>{children}</p></div>;
}

function ProjectCard({ project, openProject, deleteProject, onStartRoom }) {
  const files = Object.keys(project.files || {});
  const technologies = [...new Set(files.map((file) => {
    const extension = file.split(".").pop()?.toLowerCase();
    return ({ html: "HTML", htm: "HTML", css: "CSS", js: "JavaScript" })[extension];
  }).filter(Boolean))];
  const updated = project.updatedAt ? new Date(project.updatedAt).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" }) : "Not yet saved";
  return <article className="cs-project-card">
    <div className="cs-project-card-top"><span className="cs-project-icon"><Code2 size={20} /></span><details className="cs-more"><summary aria-label={`More actions for ${project.name}`}><Ellipsis size={19} /></summary><div className="cs-more-menu"><button onClick={() => deleteProject(project)}>Delete project</button></div></details></div>
    <h3>{project.name}</h3>
    <p className="cs-project-description">A local web project with {files.length} {files.length === 1 ? "file" : "files"}: {files.slice(0, 3).join(", ") || "no files yet"}{files.length > 3 ? "…" : ""}</p>
    {technologies.length > 0 && <div className="cs-tags">{technologies.map((tag) => <span key={tag}>{tag}</span>)}</div>}
    <div className="cs-project-meta"><span>Updated {updated}</span></div>
    <div className="cs-project-actions"><button className="cs-open-button" onClick={() => openProject(project)}>Open project <span>→</span></button><button className="cs-subtle-action" title="Project invitations are not available yet" disabled>Invite</button><button className="cs-subtle-action" onClick={() => onStartRoom(project)} title="Create a room for this project">Room</button></div>
  </article>;
}

function RoomCard({ room, onJoin, onEnd, onCopy, onCopyCode, onShare }) {
  const active = room.status === "active";
  const endedAt = room.endedAt ? new Date(room.endedAt).toLocaleDateString([], { month: "short", day: "numeric" }) : "recently";
  return <article className={`cs-room-card ${active ? "" : "is-ended"}`}><div className="cs-room-card-head"><span className={`cs-room-status ${active ? "" : "is-ended"}`}><i /> {active ? "LIVE" : "ENDED"}</span><strong>{room.name}</strong>{active && <button className="cs-room-copy" onClick={() => onCopy(room.code)} title="Copy invitation link"><Link2 size={15} /></button>}</div><p>{room.projectName} <span>·</span> Hosted by {room.hostName || "CodeSync user"}</p><div className="cs-room-card-foot"><span>{active ? `${room.participantCount || 0} participants online` : `Ended ${endedAt}`}</span>{active && <button className="cs-room-code-copy" onClick={() => onCopyCode(room.code)} title="Copy room code">Code <b>{room.code}</b> <span>Copy</span></button>}{active && <div>{room.isHost ? <><button onClick={() => onJoin(room.code)}>Open room</button><button onClick={() => onShare(room)}>Share invite</button><button className="cs-room-end" onClick={() => onEnd(room)}>End room</button></> : <button onClick={() => onJoin(room.code)}>Join room</button>}</div>}</div></article>;
}

export default function DashboardPage({ projects, setView, handleLogout, createProject, deleteProject, openProject, dashboardSearch, setDashboardSearch, authUser, rooms = [], recentRooms = [], roomsLoading = false, roomsError = "", refreshRooms, onCreateRoom, onJoinRoom, onEndRoom }) {
  const [activeSection, setActiveSection] = useState("overview");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [roomModal, setRoomModal] = useState("");
  const [roomName, setRoomName] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState(projects[0]?.id || "");
  const [joinCode, setJoinCode] = useState("");
  const [roomError, setRoomError] = useState("");
  const [roomBusy, setRoomBusy] = useState(false);
  const user = authUser || (() => { try { return JSON.parse(localStorage.getItem("codesync-user") || "null") || JSON.parse(localStorage.getItem("codesync-demo-session") || "null"); } catch { return null; } })();
  const displayName = user?.name?.trim() || (user?.email ? user.email.split("@")[0] : "Guest");
  const filteredProjects = useMemo(() => projects.filter((project) => project.name.toLowerCase().includes(dashboardSearch.toLowerCase())), [projects, dashboardSearch]);
  const selectSection = (id) => { setActiveSection(id); setMobileNavOpen(false); };

  const projectContent = (limit) => filteredProjects.length
    ? <div className="cs-project-grid">{(limit ? filteredProjects.slice(0, limit) : filteredProjects).map((project) => <ProjectCard key={project.id} project={project} openProject={openProject} deleteProject={deleteProject} onStartRoom={(selected) => { setSelectedProjectId(selected.id); setRoomError(""); setRoomModal("create"); }} />)}</div>
    : <EmptyState title={dashboardSearch ? "No projects match your search" : "No projects yet"}>{dashboardSearch ? "Try a different project name." : "Create a project to start building in your workspace."}</EmptyState>;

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
  const roomList = rooms.length ? <div className="cs-room-list">{rooms.map((room) => <RoomCard key={room.id} room={room} onJoin={onJoinRoom} onEnd={endRoom} onCopy={copyRoomLink} onCopyCode={copyRoomCode} onShare={shareRoom} />)}</div> : <EmptyState title="No active rooms">Create a room from one of your projects, or join with an invitation code.</EmptyState>;
  const recentRoomList = recentRooms.length ? <div className="cs-room-list">{recentRooms.map((room) => <RoomCard key={room.id} room={room} onJoin={onJoinRoom} onEnd={endRoom} onCopy={copyRoomLink} onCopyCode={copyRoomCode} onShare={shareRoom} />)}</div> : <EmptyState title="No recently ended rooms">Ended sessions from the past week will appear here.</EmptyState>;

  return <div className="cs-dashboard">
    {mobileNavOpen && <button className="cs-mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
    <aside className={`cs-sidebar ${mobileNavOpen ? "is-open" : ""}`}>
      <button className="cs-brand" onClick={() => selectSection("overview")}><span className="cs-brand-mark"><Code2 size={19} /></span><span>Code<strong>Sync</strong></span></button>
      <div className="cs-sidebar-label">WORKSPACE</div>
      <nav className="cs-side-nav" aria-label="Dashboard navigation">{sections.map(({ id, label, icon: Icon }) => <button key={id} className={activeSection === id ? "active" : ""} onClick={() => selectSection(id)}><Icon size={17} /><span>{label}</span>{id === "projects" && <small>{projects.length}</small>}</button>)}</nav>
      <div className="cs-sidebar-bottom"><div className="cs-storage-note"><span className="cs-storage-mark"><Check size={14} /></span><div><strong>Saved on this device</strong><small>Projects stay in this browser</small></div></div><button className="cs-sidebar-logout" onClick={handleLogout}><LogOut size={16} /> Log out</button></div>
    </aside>
    <div className="cs-main-column">
      <header className="cs-topbar">
        <button className="cs-mobile-menu" aria-label={mobileNavOpen ? "Close menu" : "Open menu"} onClick={() => setMobileNavOpen(!mobileNavOpen)}>{mobileNavOpen ? <X size={20} /> : <Menu size={20} />}</button>
        <div className="cs-breadcrumb"><span>Workspace</span><i>/</i><strong>{titleFor[activeSection]}</strong></div>
        <div className="cs-topbar-actions">
          {searchOpen && <div className="cs-top-search"><Search size={16} /><input autoFocus aria-label="Search projects" placeholder="Search projects" value={dashboardSearch} onChange={(event) => { setDashboardSearch(event.target.value); selectSection("projects"); }} /></div>}
          <button className="cs-top-icon" aria-label="Search" onClick={() => setSearchOpen(!searchOpen)}><Search size={18} /></button>
          <button className="cs-top-icon" aria-label="Notifications" title="No new notifications"><Bell size={18} /></button>
          <div className="cs-profile-wrap"><button className="cs-profile-button" onClick={() => setProfileOpen(!profileOpen)} aria-expanded={profileOpen}><span className="cs-avatar">{displayName.slice(0, 1).toUpperCase()}</span><span className="cs-profile-name">{displayName}</span><ChevronDown size={15} /></button>{profileOpen && <div className="cs-profile-menu"><div className="cs-profile-menu-user"><strong>{displayName}</strong><small>{user?.email || "Local demo workspace"}</small></div><button onClick={() => { selectSection("settings"); setProfileOpen(false); }}><Settings size={15} /> Profile & settings</button><button onClick={handleLogout}><LogOut size={15} /> Log out</button></div>}</div>
        </div>
      </header>
      <main className="cs-dashboard-main">
        {activeSection === "overview" && <>
          <div className="cs-welcome"><div><div className="cs-eyebrow">YOUR WORKSPACE</div><h1>Welcome back, <span>{displayName}.</span></h1><p>Your workspace is ready. What are we building today?</p></div><div className="cs-quick-actions"><button className="cs-primary-button" onClick={createProject}><Plus size={17} /> New Project</button><button className="cs-secondary-button" onClick={() => { setRoomError(""); setRoomModal("join"); }}><DoorOpen size={16} /> Join Room</button></div></div>
          <div className="cs-overview-layout"><div className="cs-overview-main">
            <section className="cs-section"><div className="cs-section-heading"><div><h2>My Projects</h2><p>Your recent work, saved in this browser</p></div><button className="cs-view-link" onClick={() => selectSection("projects")}>View all <span>→</span></button></div>{projectContent(4)}</section>
            <section className="cs-section cs-lower-section"><div className="cs-section-heading"><div><h2>Shared Projects</h2><p>Projects shared with you</p></div><button className="cs-view-link" onClick={() => selectSection("shared")}>View all <span>→</span></button></div><EmptyState title="No shared projects yet">Projects shared with you will appear here when collaboration is available.</EmptyState></section>
            <section className="cs-section cs-lower-section"><div className="cs-section-heading"><div><h2>Active Code Rooms</h2><p>Live collaboration sessions</p></div><button className="cs-view-link" onClick={() => selectSection("rooms")}>View all <span>→</span></button></div>{roomsLoading ? <p className="cs-room-message">Loading rooms…</p> : roomsError ? <p className="cs-room-error">{roomsError}</p> : rooms.length ? <div className="cs-room-list">{rooms.slice(0, 2).map((room) => <RoomCard key={room.id} room={room} onJoin={onJoinRoom} onEnd={endRoom} onCopy={copyRoomLink} onCopyCode={copyRoomCode} onShare={shareRoom} />)}</div> : <EmptyState title="No active rooms">Create a room from one of your projects, or join with an invitation code.</EmptyState>}</section>
          </div><aside className="cs-activity-panel"><div className="cs-section-heading"><div><h2>Activity</h2><p>Recent workspace updates</p></div><button className="cs-view-link" onClick={() => selectSection("activity")}>View all</button></div><EmptyState className="cs-activity-empty" title="Nothing to show">New project and workspace activity will appear here.</EmptyState></aside></div>
          <div className="cs-local-footnote">Projects are stored locally in this browser and do not sync to the cloud.</div>
        </>}
        {activeSection === "projects" && <div className="cs-page-section"><div className="cs-page-heading"><div><div className="cs-eyebrow">YOUR WORKSPACE</div><h1>My Projects</h1><p>Manage and continue your local projects.</p></div><button className="cs-primary-button" onClick={createProject}><Plus size={17} /> New Project</button></div><div className="cs-list-toolbar"><label><Search size={17} /><input aria-label="Search projects" placeholder="Search projects" value={dashboardSearch} onChange={(event) => setDashboardSearch(event.target.value)} /></label><span>{filteredProjects.length} {filteredProjects.length === 1 ? "project" : "projects"}</span></div>{projectContent()}</div>}
        {activeSection === "shared" && <div className="cs-page-section"><div className="cs-page-heading"><div><div className="cs-eyebrow">COLLABORATION</div><h1>Shared Projects</h1><p>Projects other people have shared with you.</p></div></div><EmptyState title="No shared projects">Shared project access is not connected yet. There are no shared projects to display.</EmptyState></div>}
        {activeSection === "rooms" && <div className="cs-page-section"><div className="cs-page-heading"><div><div className="cs-eyebrow">COLLABORATION</div><h1>Code Rooms</h1><p>Active rooms and recent sessions. Rooms expire after 24 hours.</p></div><div className="cs-quick-actions"><button className="cs-primary-button" onClick={() => { setSelectedProjectId(projects[0]?.id || ""); setRoomError(""); setRoomModal("create"); }}><Plus size={16} /> Create room</button><button className="cs-secondary-button" onClick={() => { setRoomError(""); setRoomModal("join"); }}><DoorOpen size={16} /> Join with code</button></div></div>{roomError && !roomModal && <p className="cs-room-error">{roomError}</p>}{roomsLoading ? <p className="cs-room-message">Loading rooms…</p> : roomsError ? <p className="cs-room-error">{roomsError}</p> : <><section className="cs-room-section"><div className="cs-section-heading"><div><h2>Active rooms</h2><p>Rooms you can join now</p></div></div>{roomList}</section><section className="cs-room-section"><div className="cs-section-heading"><div><h2>Recently ended</h2><p>Ended sessions are retained for seven days</p></div></div>{recentRoomList}</section></>}</div>}
        {activeSection === "invitations" && <div className="cs-page-section"><div className="cs-page-heading"><div><div className="cs-eyebrow">COLLABORATION</div><h1>Invitations</h1><p>Project and room invitations sent to you.</p></div></div><EmptyState title="No invitations">Invitation management is not available yet.</EmptyState></div>}
        {activeSection === "activity" && <div className="cs-page-section"><div className="cs-page-heading"><div><div className="cs-eyebrow">WORKSPACE HISTORY</div><h1>Activity</h1><p>Recent changes and events across your workspace.</p></div></div><EmptyState title="No activity yet">Activity history is not available yet.</EmptyState></div>}
        {activeSection === "settings" && <div className="cs-page-section"><div className="cs-page-heading"><div><div className="cs-eyebrow">PREFERENCES</div><h1>Settings</h1><p>Your account and workspace details.</p></div></div><div className="cs-settings-card"><div className="cs-settings-row"><span className="cs-avatar">{displayName.slice(0, 1).toUpperCase()}</span><div><small>ACCOUNT</small><strong>{displayName}</strong><span>{user?.email || "Guest workspace"}</span></div></div><div className="cs-settings-row"><span className="cs-settings-icon"><Gauge size={18} /></span><div><small>PROJECT STORAGE</small><strong>This browser</strong><span>Your projects are saved locally on this device.</span></div></div><div className="cs-settings-row"><span className="cs-settings-icon"><Settings size={18} /></span><div><small>WORKSPACE PREFERENCES</small><strong>Default editor workspace</strong><span>Additional preferences are not available yet.</span></div></div></div></div>}
      </main>
    </div>
    {roomModal && <div className="cs-room-modal-backdrop" role="presentation" onClick={() => !roomBusy && setRoomModal("")}><section className="cs-room-modal" role="dialog" aria-modal="true" aria-labelledby="cs-room-modal-title" onClick={(event) => event.stopPropagation()}><button className="cs-room-modal-close" aria-label="Close" onClick={() => setRoomModal("")}>×</button><div className="cs-eyebrow">{roomModal === "create" ? "START A SESSION" : "JOIN A SESSION"}</div><h2 id="cs-room-modal-title">{roomModal === "create" ? "Create a Code Room" : "Join a Code Room"}</h2><p>{roomModal === "create" ? "Invite friends to collaborate on a temporary copy of a local project." : "Enter the room code from your invitation."}</p>
      {roomModal === "create" ? <form onSubmit={submitCreateRoom}><label>Room name<input required maxLength={80} value={roomName} onChange={(event) => setRoomName(event.target.value)} placeholder="e.g. Friday build session" /></label><label>Project<select required value={selectedProjectId} onChange={(event) => setSelectedProjectId(event.target.value)}>{projects.length ? projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>) : <option value="">No projects available</option>}</select></label><div className="cs-room-snapshot-note">A temporary room snapshot is shared. Your browser-local project remains yours.</div><button className="cs-primary-button" type="submit" disabled={roomBusy || !projects.length}>{roomBusy ? "Creating room…" : "Create room"}</button></form> : <form onSubmit={submitJoinRoom}><label>Room code or invitation URL<input required maxLength={2048} value={joinCode} onChange={(event) => setJoinCode(event.target.value)} placeholder="Enter room code or invite URL" /></label><button className="cs-primary-button" type="submit" disabled={roomBusy}>{roomBusy ? "Joining room…" : "Join room"}</button></form>}
      {roomError && <p className="cs-room-error" role="alert">{roomError}</p>}
    </section></div>}
  </div>;
}
