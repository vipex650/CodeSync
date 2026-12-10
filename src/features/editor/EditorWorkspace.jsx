import React, { useEffect, useRef, useState } from "react";
import Editor from "@monaco-editor/react";
import { bindYTextToMonaco } from "../rooms/bindYTextToMonaco.js";
import {
  Code2, Files, Search, Settings, ChevronDown, ChevronRight, FileCode2, Link2,
  FileJson, FileText, Play, Plus, Users, MessageSquare, Terminal, PanelLeftClose,
  Sparkles, CircleHelp, Download, Save, Eye, LayoutGrid, FolderOpen, MoreHorizontal,
  MessageSquareText, PanelBottomClose, Send, X, Video, FolderPlus, Folder, Pencil, Trash2
} from "lucide-react";
import IconButton from "../../components/IconButton.jsx";
import VideoChatPanel from "../rooms/VideoChatPanel.jsx";

export default function EditorWorkspace(props) {
  const { setView, projectName, setProjectName, savedMessage, saveLocally, buildPreview, files, activeFile, setActiveFile, addFile, language, downloadProject, updateCurrentFile, showPreview, setShowPreview, preview, showConsole, setShowConsole, consoleMessage, roomDocuments, roomInfo, onRoomExit, onEndRoom, onCopyInvite, roomSocket, currentUserId, rtcPrimary, rtcConfig, sharedProjectInfo, sharedFolders = [], onAddFolder, onRenameSharedFile, onDeleteSharedFile, onRenameSharedFolder, onDeleteSharedFolder } = props;
  const editorRef = useRef(null);
  const [editorReady, setEditorReady] = useState(false);
  const [cursor, setCursor] = useState({ lineNumber: 1, column: 1 });
  const [panelTab, setPanelTab] = useState("Output");
  const [panelOpen, setPanelOpen] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [previewMenuOpen, setPreviewMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [activityMode, setActivityMode] = useState("explorer");
  const [fileFilter, setFileFilter] = useState("");
  const [membersVisible, setMembersVisible] = useState(true);
  const [chatText, setChatText] = useState("");
  const [chatMessages, setChatMessages] = useState([]);
  const [activityItems, setActivityItems] = useState([]);

  useEffect(() => {
    if (!roomDocuments || !editorRef.current || !editorReady) return undefined;
    const doc = roomDocuments.get(activeFile);
    const model = editorRef.current.getModel();
    if (!doc || !model) return undefined;
    return bindYTextToMonaco(doc.getText("content"), editorRef.current, model);
  }, [roomDocuments, activeFile, editorReady]);
  useEffect(() => { if (showConsole) { setPanelOpen(true); setPanelTab("Output"); } }, [showConsole]);
  useEffect(() => {
    if (!roomSocket) return undefined;
    const onChat = (message) => setChatMessages((items) => [...items.slice(-99), message]);
    const onPresence = ({ changed, participants }) => {
      const person = participants?.find((item) => String(item.id) === String(changed));
      if (person) setActivityItems((items) => [...items.slice(-49), { id: `${Date.now()}-${changed}`, text: `${person.name} ${person.online ? "joined" : "left"} the room`, time: new Date() }]);
    };
    roomSocket.on("room-chat", onChat);
    roomSocket.on("presence", onPresence);
    return () => { roomSocket.off("room-chat", onChat); roomSocket.off("presence", onPresence); };
  }, [roomSocket]);

  const fileIcon = (name) => {
    if (name.endsWith(".html")) return <FileCode2 size={15} className="html-icon" />;
    if (name.endsWith(".css")) return <FileText size={15} className="css-icon" />;
    return <FileJson size={15} className="js-icon" />;
  };
  const roomPeople = roomInfo?.participants || [];
  const roomOnline = roomPeople.filter((person) => person.online);
  const sharedPeople = sharedProjectInfo?.members || [];
  const sharedOnline = sharedPeople.filter((person) => person.online);
  const roomPresenceTitle = roomPeople.map((person) => `${person.name}${person.online ? " (online)" : " (offline)"}`).join(", ");
  const sendChat = (event) => {
    event.preventDefault();
    if (!chatText.trim()) return;
    roomSocket?.emit("room-chat", { text: chatText.trim() });
    setChatText("");
  };

  return <div className={`app-shell ${roomInfo ? "room-workspace" : ""}`}>
    <header className="topbar">
      <button className="brand brand-home" onClick={() => setView("landing")} title="Back to landing page"><div className="brand-mark"><Code2 size={22} /></div><span>Code<span className="brand-accent">Sync</span></span><span className="beta-pill">{roomInfo ? roomInfo.name : "WORKSPACE"}</span></button>
      <div className="topbar-center"><span className="project-dot" /><input className="project-name" value={projectName} onChange={(event) => setProjectName(event.target.value)} aria-label="Project name" readOnly={Boolean(roomInfo || sharedProjectInfo)} />{(roomInfo || sharedProjectInfo) && <div className="cs-top-avatars" aria-label={`${roomInfo ? roomOnline.length : sharedOnline.length} collaborators online`}>{(roomInfo ? roomPeople : sharedPeople).slice(0, 4).map((person, index) => <span key={person.id} className={`cs-top-avatar ${person.online ? "online" : ""}`} style={{ "--avatar-index": index }} title={`${person.name}${person.role ? ` · ${person.role}` : ""}`}>{person.name?.slice(0, 1)?.toUpperCase()}</span>)}</div>}</div>
      <div className="topbar-actions">
        <span className={`save-status ${roomInfo || sharedProjectInfo ? "is-live" : ""}`} title={roomInfo ? roomPresenceTitle : undefined}><span className="status-dot" />{roomInfo ? `${roomOnline.length} online` : sharedProjectInfo ? `${sharedOnline.length} online · ${savedMessage}` : savedMessage}</span>
        <button className="secondary-button" onClick={() => { if (roomInfo) { onRoomExit?.(); return; } if (sharedProjectInfo) { setView("dashboard"); return; } saveLocally(); setView("dashboard"); }}><FolderOpen size={15} /> {sharedProjectInfo ? "Shared Projects" : "My Projects"}</button>
        <div className="cs-preview-menu"><button className="secondary-button cs-preview-select" onClick={() => setPreviewMenuOpen((value) => !value)}><Eye size={14} /> Preview <ChevronDown size={13} /></button>{previewMenuOpen && <div className="cs-pop-menu"><button onClick={() => { setShowPreview(true); setPreviewMenuOpen(false); }}>Show side preview</button><button onClick={() => { setShowPreview(false); setPreviewMenuOpen(false); }}>Hide preview</button></div>}</div>
        {roomInfo && <button className="secondary-button cs-invite-room-button" onClick={onCopyInvite}><Link2 size={15} /> Copy invite</button>}
        {roomInfo && <button className={`secondary-button cs-video-toggle ${videoOpen ? "active" : ""}`} onClick={() => setVideoOpen((value) => !value)}><VideoIcon /> Video</button>}
        {!roomInfo && !sharedProjectInfo && <button className="secondary-button" onClick={saveLocally}><Save size={15} /> Save</button>}
        <div className="cs-menu-wrap"><button className="secondary-button cs-menu-button" aria-label="More editor actions" onClick={() => setMenuOpen((value) => !value)}><MoreHorizontal size={17} /></button>{menuOpen && <div className="cs-pop-menu"><button onClick={() => { downloadProject(); setMenuOpen(false); }}><Download size={14} /> Download project</button>{roomInfo?.isHost && <button onClick={() => { onEndRoom?.(); setMenuOpen(false); }}><X size={14} /> End room</button>}</div>}</div>
        <button className="run-button" onClick={buildPreview}><Play size={15} fill="currentColor" /> Run</button>
      </div>
    </header>

    <div className="workspace">
      <aside className="activitybar"><IconButton label="Explorer" active={activityMode === "explorer"} onClick={() => { setActivityMode("explorer"); setSidebarCollapsed(false); setMobileSidebarOpen(true); }}><Files size={20} /></IconButton><IconButton label="Search files" active={activityMode === "search"} onClick={() => { setActivityMode("search"); setSidebarCollapsed(false); setMobileSidebarOpen(true); }}><Search size={20} /></IconButton>{(roomInfo || sharedProjectInfo) && <IconButton label="Project members" active={activityMode === "members"} onClick={() => { setActivityMode("members"); setMembersVisible(true); setSidebarCollapsed(false); setMobileSidebarOpen(true); }}><Users size={19} /></IconButton>}{roomInfo && <IconButton label="Room chat" onClick={() => { setPanelTab("Chat"); setPanelOpen(true); }}><MessageSquare size={18} /></IconButton>}<div className="activity-spacer" /><IconButton label="Help"><CircleHelp size={19} /></IconButton><IconButton label="Settings"><Settings size={20} /></IconButton></aside>
      {!sidebarCollapsed && <aside className={`sidebar ${mobileSidebarOpen ? "mobile-open" : ""}`}>
        <div className="sidebar-heading"><span>{activityMode === "search" ? "SEARCH FILES" : activityMode === "members" ? "PROJECT MEMBERS" : "EXPLORER"}</span><IconButton label="Collapse explorer" onClick={() => { setSidebarCollapsed(true); setMobileSidebarOpen(false); }}><PanelLeftClose size={16} /></IconButton></div>
        {activityMode === "search" && <input className="cs-file-filter" value={fileFilter} onChange={(event) => setFileFilter(event.target.value)} placeholder="Filter files" aria-label="Filter files" />}
        <div className="project-folder"><ChevronDown size={15} /><span className="folder-symbol">▱</span>{projectName.toUpperCase()}</div>
        <div className="file-list">{sharedFolders.filter((folderPath) => folderPath.toLowerCase().includes(fileFilter.toLowerCase())).map((folderPath) => <div className="cs-shared-file-entry" key={`folder:${folderPath}`}><button className="file-row" title={folderPath}><Folder size={15} /><span>{folderPath}</span></button><details className="cs-shared-item-menu"><summary aria-label={`Actions for ${folderPath}`}><MoreHorizontal size={14} /></summary><div><button onClick={() => onRenameSharedFolder?.(folderPath)}><Pencil size={13} /> Rename</button><button onClick={() => onDeleteSharedFolder?.(folderPath)}><Trash2 size={13} /> Delete</button></div></details></div>)}{Object.keys(files).filter((name) => name.toLowerCase().includes(fileFilter.toLowerCase())).map((name) => <div className="cs-shared-file-entry" key={name}><button className={`file-row ${activeFile === name ? "selected" : ""}`} onClick={() => setActiveFile(name)}>{fileIcon(name)}<span>{name}</span>{activeFile === name && <span className="file-unsaved">●</span>}</button>{sharedProjectInfo && <details className="cs-shared-item-menu"><summary aria-label={`Actions for ${name}`}><MoreHorizontal size={14} /></summary><div><button onClick={() => onRenameSharedFile?.(name)}><Pencil size={13} /> Rename</button><button onClick={() => onDeleteSharedFile?.(name)}><Trash2 size={13} /> Delete</button></div></details>}</div>)}</div>
        <button className="add-file-button" onClick={addFile} disabled={Boolean(roomInfo)} title={roomInfo ? "Adding files to a live room is not supported yet" : undefined}><Plus size={15} /> New file</button>
        {sharedProjectInfo && <button className="add-file-button" onClick={onAddFolder}><FolderPlus size={15} /> New folder</button>}
        {roomInfo && membersVisible && <section className="cs-members-section" aria-label="Room members"><div className="cs-members-heading"><span>ROOM MEMBERS</span><span>{roomOnline.length} online</span></div>{roomPeople.map((person) => <div className="cs-member-row" key={person.id}><span className={`cs-member-avatar ${person.online ? "online" : ""}`}>{person.name?.slice(0, 1)?.toUpperCase()}</span><span className="cs-member-name">{person.name}{String(person.id) === String(roomInfo.hostId) && <small>HOST</small>}</span><i className={person.online ? "online" : ""} title={person.online ? "Online" : "Offline"} /> </div>)}</section>}
        {sharedProjectInfo && membersVisible && <section className="cs-members-section" aria-label="Shared project members"><div className="cs-members-heading"><span>PROJECT MEMBERS</span><span>{sharedOnline.length} online</span></div>{sharedPeople.map((person) => <div className="cs-member-row" key={person.id}><span className={`cs-member-avatar ${person.online ? "online" : ""}`}>{person.name?.slice(0, 1)?.toUpperCase()}</span><span className="cs-member-name">{person.name}<small>{person.role === "admin" ? "ADMIN" : "COLLABORATOR"}</small></span><i className={person.online ? "online" : ""} title={person.online ? "Online" : "Offline"} /></div>)}</section>}
        <div className="sidebar-bottom"><div className="starter-note"><Sparkles size={16} /><div><strong>You're learning!</strong><p>Make a change, then press Run to see it.</p></div></div></div>
      </aside>}

      <main className="editor-area">
        <div className="tabs-bar"><div className="cs-file-tabs">{Object.keys(files).map((name) => <button key={name} className={`active-tab ${activeFile === name ? "selected" : ""}`} onClick={() => setActiveFile(name)}>{fileIcon(name)}<span>{name}</span>{activeFile === name && <span className="tab-dot">●</span>}</button>)}</div><div className="tab-actions"><span className="language-label">{language}</span><IconButton label="Download project" onClick={downloadProject}><Download size={16} /></IconButton></div></div>
        <div className="editor-caption"><span><span className="muted">src</span><ChevronRight size={13} />{activeFile}</span><span className="local-badge">{roomInfo ? "LIVE ROOM" : sharedProjectInfo ? "SHARED PROJECT" : "LOCAL WORKSPACE"}</span></div>
        <div className="monaco-wrap"><Editor height="100%" language={language} theme="vs-dark" path={activeFile} value={files[activeFile]?.content || ""} onChange={updateCurrentFile} onMount={(editor) => { editorRef.current = editor; setEditorReady(true); editor.onDidChangeCursorPosition(({ position }) => setCursor(position)); }} options={{ minimap: { enabled: true }, fontSize: 14, fontFamily: "'Cascadia Code', 'Fira Code', Consolas, monospace", fontLigatures: true, automaticLayout: true, scrollBeyondLastLine: false, padding: { top: 18 }, roundedSelection: true, renderLineHighlight: "all", tabSize: 2, glyphMargin: true, lineNumbersMinChars: 3, wordWrap: "off" }} /></div>
        <div className="editor-footer"><span>Ln {cursor.lineNumber}, Col {cursor.column}</span><span>{language.toUpperCase()}</span><span>UTF-8</span><span>Spaces: 2</span></div>
      </main>

      {showPreview && <section className="preview-area"><div className="preview-header"><div className="preview-title"><Eye size={16} /><span>LIVE PREVIEW</span><span className="preview-live-dot" /></div><div className="preview-actions"><IconButton label="Refresh preview" onClick={buildPreview}><Play size={14} /></IconButton><IconButton label="Hide preview" onClick={() => setShowPreview(false)}><PanelLeftClose size={15} /></IconButton></div></div><div className="browser-bar"><div className="browser-dots"><i /><i /><i /></div><div className="browser-address">⌑ codesync.local/preview</div><button className="browser-run" onClick={buildPreview}><Play size={12} /> Run</button></div><div className="preview-frame">{preview ? <iframe title="Code preview" srcDoc={preview} sandbox="allow-scripts" /> : <div className="preview-empty"><div className="preview-empty-icon"><LayoutGrid size={25} /></div><h2>Your preview lives here</h2><p>Make changes in the editor and press Run to see your website.</p><button className="run-button" onClick={buildPreview}><Play size={14} fill="currentColor" /> Run project</button></div>}</div></section>}
      {roomInfo && <VideoChatPanel socket={roomSocket} participants={roomPeople} currentUserId={currentUserId} open={videoOpen} onClose={() => setVideoOpen(false)} rtcPrimary={rtcPrimary} rtcConfig={rtcConfig} />}
    </div>

    {panelOpen && <section className="cs-bottom-panel"><header className="cs-panel-header"><nav>{[["Output", Terminal], ["Problems", X], ["Terminal", Code2], ["Chat", MessageSquareText], ["Activity", Users]].map(([name, Icon]) => <button key={name} disabled={!roomInfo && ["Chat", "Activity"].includes(name)} className={panelTab === name ? "selected" : ""} onClick={() => { setPanelTab(name); if (name === "Output") setShowConsole(true); }}><Icon size={13} />{name}{["Problems", "Terminal"].includes(name) && <small>Unavailable</small>}</button>)}</nav><button className="cs-panel-collapse" onClick={() => { setPanelOpen(false); setShowConsole(false); }} aria-label="Collapse bottom panel"><PanelBottomClose size={15} /></button></header><div className="cs-panel-content">
      {panelTab === "Output" && <div className="console-line"><span className="console-prompt">›</span>{consoleMessage}</div>}
      {panelTab === "Problems" && <p className="cs-panel-empty">Problem reporting is not available in this workspace.</p>}
      {panelTab === "Terminal" && <p className="cs-panel-empty">A terminal is not available in the browser workspace.</p>}
      {panelTab === "Chat" && <div className="cs-chat-panel"><div className="cs-chat-messages">{chatMessages.length ? chatMessages.map((message) => <p key={message.id}><strong>{message.name}</strong><span>{message.text}</span><time>{new Date(message.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time></p>) : <span className="cs-panel-empty">Room chat is ready. Send the first message.</span>}</div><form onSubmit={sendChat}><input value={chatText} onChange={(event) => setChatText(event.target.value)} maxLength={1000} placeholder="Message room members…" aria-label="Chat message" /><button disabled={!chatText.trim()} aria-label="Send message"><Send size={15} /></button></form></div>}
      {panelTab === "Activity" && <div className="cs-activity-feed">{activityItems.length ? activityItems.slice().reverse().map((item) => <p key={item.id}><span className="cs-live-pulse" />{item.text}<time>{item.time.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time></p>) : <p className="cs-panel-empty">Room activity will appear here when members join or leave.</p>}</div>}
    </div></section>}

    <footer className="statusbar"><div className="status-left"><span className="status-branch">{roomInfo || sharedProjectInfo ? "● Live" : "CodeSync"}</span><span>{projectName}</span></div><div className="status-right"><span>Spaces: 2</span><span>UTF-8</span><span>{language.toUpperCase()}</span><span className="status-divider">|</span><Users size={14} /><span>{roomInfo ? `${roomOnline.length} online` : sharedProjectInfo ? `${sharedOnline.length} online` : "Solo mode"}</span><span className="status-divider">|</span><MessageSquare size={14} /><span>{roomInfo ? "Room collaboration" : sharedProjectInfo ? "Shared collaboration" : "Local workspace"}</span></div></footer>
  </div>;
}

function VideoIcon() { return <Video size={15} />; }
