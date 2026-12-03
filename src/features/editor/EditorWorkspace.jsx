import React, { useEffect, useRef, useState } from "react";
import Editor from "@monaco-editor/react";
import { bindYTextToMonaco } from "../rooms/bindYTextToMonaco.js";
import {
  Code2, Files, Search, Settings, ChevronDown, ChevronRight, FileCode2, Link2,
  FileJson, FileText, Play, Plus, Users, MessageSquare, Terminal,
  PanelLeftClose, Sparkles, CircleHelp, Download, Save, Eye, LayoutGrid,
  FolderOpen
} from "lucide-react";
import IconButton from "../../components/IconButton.jsx";

export default function EditorWorkspace({ setView, projectName, setProjectName, savedMessage, saveLocally, buildPreview, files, activeFile, setActiveFile, addFile, language, downloadProject, updateCurrentFile, showPreview, setShowPreview, preview, showConsole, setShowConsole, consoleMessage, roomDocuments, roomInfo, onRoomExit, onEndRoom, onCopyInvite }) {
  const editorRef = useRef(null);
  const [editorReady, setEditorReady] = useState(false);
  useEffect(() => {
    if (!roomDocuments || !editorRef.current || !editorReady) return undefined;
    const doc = roomDocuments.get(activeFile);
    const model = editorRef.current.getModel();
    if (!doc || !model) return undefined;
    return bindYTextToMonaco(doc.getText("content"), editorRef.current, model);
  }, [roomDocuments, activeFile, editorReady]);
  const fileIcon = (name) => {
    if (name.endsWith(".html")) return <FileCode2 size={15} className="html-icon" />;
    if (name.endsWith(".css")) return <FileText size={15} className="css-icon" />;
    return <FileJson size={15} className="js-icon" />;
  };
  const roomPeople = roomInfo?.participants || [];
  const roomOnline = roomPeople.filter((person) => person.online);
  const roomPresenceLabel = roomOnline.length
    ? `Room · ${roomOnline.map((person) => person.name).join(", ")} online`
    : "Room · reconnecting";
  const roomPresenceTitle = roomPeople.map((person) => `${person.name}${person.online ? " (online)" : " (offline)"}`).join(", ");

  return (<div className={`app-shell ${roomInfo ? "room-workspace" : ""}`}>
      <header className="topbar">
        <button className="brand brand-home" onClick={() => setView("landing")} title="Back to landing page">
          <div className="brand-mark"><Code2 size={22} /></div>
          <span>Code<span className="brand-accent">Sync</span></span>
          <span className="beta-pill">{roomInfo ? roomInfo.name : "WORKSPACE"}</span>
        </button>
        <div className="topbar-center">
          <span className="project-dot" />
          <input className="project-name" value={projectName} onChange={(e) => setProjectName(e.target.value)} aria-label="Project name" readOnly={Boolean(roomInfo)} />
          <ChevronDown size={15} />
        </div>
        <div className="topbar-actions">
          <span className="save-status" title={roomPresenceTitle}><span className="status-dot" />{roomInfo ? roomPresenceLabel : savedMessage}</span>
          <button className="secondary-button" onClick={() => { if (roomInfo) { onRoomExit?.(); return; } saveLocally(); setView("dashboard"); }}><FolderOpen size={15} /> My Projects</button>
          {roomInfo?.isHost && <button className="secondary-button cs-invite-room-button" aria-label="Copy room invitation link" title="Copy room invitation link" onClick={onCopyInvite}><Link2 size={15} /> Copy invite</button>}
          {roomInfo?.isHost && <button className="secondary-button cs-end-room-button" aria-label="End Code Room" title="End Code Room" onClick={onEndRoom}>End Room</button>}
          {!roomInfo && <button className="secondary-button" onClick={saveLocally}><Save size={15} /> Save</button>}
          <button className="run-button" onClick={buildPreview}><Play size={15} fill="currentColor" /> Run</button>
        </div>
      </header>

      <div className="workspace">
        <aside className="activitybar">
          <IconButton label="Explorer" active><Files size={20} /></IconButton>
          <IconButton label="Search"><Search size={20} /></IconButton>
          <div className="activity-spacer" />
          <IconButton label="Help"><CircleHelp size={19} /></IconButton>
          <IconButton label="Settings"><Settings size={20} /></IconButton>
        </aside>

        <aside className="sidebar">
          <div className="sidebar-heading">
            <span>EXPLORER</span>
            <IconButton label="Collapse explorer"><PanelLeftClose size={16} /></IconButton>
          </div>
          <div className="project-folder"><ChevronDown size={15} /><span className="folder-symbol">▰</span>{projectName.toUpperCase()}</div>
          <div className="file-list">
            {Object.keys(files).map((name) => (
              <button key={name} className={`file-row ${activeFile === name ? "selected" : ""}`} onClick={() => setActiveFile(name)}>
                {fileIcon(name)}<span>{name}</span>{activeFile === name && <span className="file-unsaved">●</span>}
              </button>
            ))}
          </div>
          <button className="add-file-button" onClick={addFile} disabled={Boolean(roomInfo)} title={roomInfo ? "Adding files to a live room is not supported yet" : undefined}><Plus size={15} /> New file</button>
          <div className="sidebar-bottom">
            <div className="starter-note"><Sparkles size={16} /><div><strong>You're learning!</strong><p>Make a change, then press Run to see it.</p></div></div>
          </div>
        </aside>

        <main className="editor-area">
          <div className="tabs-bar">
            <div className="active-tab">{fileIcon(activeFile)}<span>{activeFile}</span><span className="tab-dot">●</span></div>
            <div className="tab-actions">
              <span className="language-label">{language}</span>
              <IconButton label="Download project" onClick={downloadProject}><Download size={16} /></IconButton>
            </div>
          </div>
          <div className="editor-caption">
            <span><span className="muted">src</span><ChevronRight size={13} />{activeFile}</span>
            <span className="local-badge">LOCAL WORKSPACE</span>
          </div>
          <div className="monaco-wrap">
            <Editor
              height="100%"
              language={language}
              theme="vs-dark"
              path={activeFile}
              value={files[activeFile]?.content || ""}
              onChange={updateCurrentFile}
              onMount={(editor) => { editorRef.current = editor; setEditorReady(true); }}
              options={{
                minimap: { enabled: false },
                fontSize: 14,
                fontFamily: "'Cascadia Code', 'Fira Code', Consolas, monospace",
                fontLigatures: true,
                automaticLayout: true,
                scrollBeyondLastLine: false,
                padding: { top: 18 },
                roundedSelection: true,
                renderLineHighlight: "all",
                tabSize: 2
              }}
            />
          </div>
          <div className="editor-footer">
            <span>Ln 1, Col 1</span><span>{language.toUpperCase()}</span><span>UTF-8</span><span>Spaces: 2</span>
          </div>
        </main>

        {showPreview && (
          <section className="preview-area">
            <div className="preview-header">
              <div className="preview-title"><Eye size={16} /><span>LIVE PREVIEW</span><span className="preview-live-dot" /></div>
              <div className="preview-actions">
                <IconButton label="Refresh preview" onClick={buildPreview}><Play size={14} /></IconButton>
                <IconButton label="Hide preview" onClick={() => setShowPreview(false)}><PanelLeftClose size={15} /></IconButton>
              </div>
            </div>
            <div className="browser-bar">
              <div className="browser-dots"><i /><i /><i /></div>
              <div className="browser-address"><span className="lock">⌑</span> codesync.local/preview</div>
              <button className="browser-run" onClick={buildPreview}><Play size={12} /> Run</button>
            </div>
            <div className="preview-frame">
              {preview ? (
                <iframe title="Code preview" srcDoc={preview} sandbox="allow-scripts" />
              ) : (
                <div className="preview-empty">
                  <div className="preview-empty-icon"><LayoutGrid size={25} /></div>
                  <h2>Your preview lives here</h2>
                  <p>Make changes in the editor and press Run to see your website.</p>
                  <button className="run-button" onClick={buildPreview}><Play size={14} fill="currentColor" /> Run project</button>
                </div>
              )}
            </div>
          </section>
        )}
      </div>

      {showConsole && (
        <section className="console-panel">
          <div className="console-header">
            <div className="console-title"><Terminal size={15} /><span>OUTPUT</span></div>
            <button className="console-close" onClick={() => setShowConsole(false)}>Hide ×</button>
          </div>
          <div className="console-line"><span className="console-prompt">›</span>{consoleMessage}</div>
        </section>
      )}

      <footer className="statusbar">
        <div className="status-left"><span className="status-branch">⌘ main</span><span>CodeSync Starter</span></div>
        <div className="status-right"><Users size={14} /><span>{roomInfo ? `${roomInfo.participants?.length || 1} room participants` : "Solo mode"}</span><span className="status-divider">|</span><MessageSquare size={14} /><span>{roomInfo ? "Live room" : "Collaboration comes next"}</span></div>
      </footer>
    </div>
  );
}
