import React, { useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import * as Y from "yjs";
import { Code2, LoaderCircle } from "lucide-react";
import EditorWorkspace from "../editor/EditorWorkspace.jsx";
import { sharedProjectsApi } from "../../lib/sharedProjectsApi.js";

function decodeBase64(value) {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}
function encodeBase64(bytes) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary);
}
function makePreview(files) {
  const html = files["index.html"]?.content || "";
  const css = (files["style.css"]?.content || "").replace(/<\/style/gi, "<\\/style");
  const js = (files["script.js"]?.content || "").replace(/<\/script/gi, "<\\/script");
  const script = "<scr" + "ipt>" + js + "</scr" + "ipt>";
  const styled = html.includes("</head>") ? html.replace("</head>", `<style>${css}</style></head>`) : `<style>${css}</style>${html}`;
  return styled.includes("</body>") ? styled.replace("</body>", `${script}</body>`) : `${styled}${script}`;
}

export default function SharedProjectWorkspace({ projectId, userId, onExit }) {
  const [project, setProject] = useState(null);
  const [files, setFiles] = useState({});
  const [documents, setDocuments] = useState(null);
  const [folders, setFolders] = useState([]);
  const [activeFile, setActiveFile] = useState("");
  const [members, setMembers] = useState([]);
  const [preview, setPreview] = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const [showConsole, setShowConsole] = useState(false);
  const [error, setError] = useState("");
  const [connecting, setConnecting] = useState(true);
  const [saveState, setSaveState] = useState("Connecting to shared project…");
  const socketRef = useRef(null);
  const documentsRef = useRef(null);
  const generationRef = useRef(0);

  const load = async () => {
    const generation = ++generationRef.current;
    const { project: details } = await sharedProjectsApi.details(projectId);
    if (generation !== generationRef.current) return;
    const next = new Map();
    const nextFiles = {};
    for (const item of details.documents || []) {
      const doc = new Y.Doc();
      Y.applyUpdate(doc, decodeBase64(item.state), "server-initial");
      next.set(item.filePath, { doc, language: item.language });
      nextFiles[item.filePath] = { language: item.language, content: doc.getText("content").toString() };
    }
    documentsRef.current?.forEach(({ doc }) => doc.destroy());
    documentsRef.current = next;
    setDocuments(next);
    setFiles(nextFiles);
    setFolders(details.folders || []);
    setMembers(details.members || []);
    setProject(details);
    setError("");
    setActiveFile((current) => current && next.has(current) ? current : next.keys().next().value || "");
    return details;
  };

  useEffect(() => {
    let live = true;
    setConnecting(true);
    load().catch((failure) => { if (live) setError(failure.message); }).finally(() => { if (live) setConnecting(false); });
    return () => { live = false; generationRef.current += 1; documentsRef.current?.forEach(({ doc }) => doc.destroy()); documentsRef.current = null; };
  }, [projectId]);

  useEffect(() => {
    if (!project) return undefined;
    const socket = io(sharedProjectsApi.socketOrigin, { auth: { token: localStorage.getItem("codesync-token") }, transports: ["websocket", "polling"] });
    socketRef.current = socket;
    socket.on("connect", () => socket.emit("join-shared-project", { projectId }));
    socket.on("shared-project-joined", ({ documents: remoteDocuments, members: activeMembers, project: metadata }) => {
      const current = documentsRef.current;
      for (const item of remoteDocuments || []) {
        const entry = current?.get(item.filePath);
        if (entry) Y.applyUpdate(entry.doc, decodeBase64(item.state), "server-remote");
      }
      setMembers(activeMembers || []);
      setProject((old) => ({ ...old, ...metadata }));
      setSaveState("Saved to shared project");
      setError("");
      for (const [filePath, entry] of current || []) socket.emit("shared-project-update", { filePath, update: encodeBase64(Y.encodeStateAsUpdate(entry.doc)) });
    });
    socket.on("shared-project-update", ({ filePath, update }) => {
      const entry = documentsRef.current?.get(filePath);
      if (entry) Y.applyUpdate(entry.doc, decodeBase64(update), "socket-remote");
    });
    socket.on("shared-project-saved", () => setSaveState("Saved to shared project"));
    socket.on("shared-project-save-error", ({ message }) => { setSaveState("Save failed"); setError(message); });
    socket.on("shared-project-presence", ({ members: activeMembers }) => {
      const currentMembers = activeMembers || [];
      setMembers(currentMembers);
      const currentUser = currentMembers.find((member) => String(member.id) === String(userId));
      if (currentUser) setProject((old) => ({ ...old, role: currentUser.role }));
    });
    socket.on("shared-project-metadata", (metadata) => setProject((old) => ({ ...old, ...metadata })));
    socket.on("shared-project-structure-changed", async () => {
      try {
        await reloadFromServer();
      }
      catch (failure) { setError(failure.message); }
    });
    socket.on("shared-project-reload-required", () => reloadFromServer().catch((failure) => setError(failure.message)));
    socket.on("shared-project-access-revoked", () => { setError("Your access to this Shared Project has been removed."); setDocuments(null); });
    socket.on("shared-project-error", ({ message }) => setError(message || "Could not connect to the Shared Project."));
    socket.on("connect_error", (failure) => setError(failure.message || "Could not connect to the Shared Project."));
    const updateHandlers = new Map();
    const bindDocs = () => {
      for (const [filePath, entry] of documentsRef.current || []) {
        if (updateHandlers.has(filePath)) continue;
        const onUpdate = (update, origin) => {
          const content = entry.doc.getText("content").toString();
          setFiles((previous) => ({ ...previous, [filePath]: { language: entry.language, content } }));
          if (["server-initial", "server-remote", "socket-remote"].includes(origin)) return;
          setSaveState("Saving to shared project…");
          if (socket.connected) socket.emit("shared-project-update", { filePath, update: encodeBase64(update) });
        };
        entry.doc.on("update", onUpdate);
        updateHandlers.set(filePath, { doc: entry.doc, onUpdate });
      }
    };
    const reloadFromServer = async () => {
      for (const { doc, onUpdate } of updateHandlers.values()) doc.off("update", onUpdate);
      updateHandlers.clear();
      await load();
      bindDocs();
      socket.emit("join-shared-project", { projectId });
    };
    bindDocs();
    const interval = window.setInterval(bindDocs, 250);
    return () => {
      window.clearInterval(interval);
      for (const { doc, onUpdate } of updateHandlers.values()) doc.off("update", onUpdate);
      socket.disconnect(); socketRef.current = null;
    };
  }, [projectId, Boolean(project), userId]);

  const filesWithDocs = useMemo(() => files, [files]);
  const editorDocuments = useMemo(() => documents ? new Map([...documents].map(([filePath, entry]) => [filePath, entry.doc])) : null, [documents]);
  const updateCurrentFile = () => {};
  const runPreview = () => { setPreview(makePreview(filesWithDocs)); setShowPreview(true); setShowConsole(true); };
  const save = () => setSaveState("Changes save automatically to the server");
  const download = async () => {
    try {
      const blob = await sharedProjectsApi.export(projectId);
      const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
      anchor.href = url; anchor.download = `${(project?.name || "shared-project").replace(/[^\w.-]+/g, "-")}.zip`; anchor.click(); URL.revokeObjectURL(url);
    } catch (failure) { setError(failure.message); }
  };
  const addFile = async () => {
    const filePath = window.prompt("Enter a relative file path (example: src/app.js):");
    if (!filePath) return;
    try { await sharedProjectsApi.addFile(projectId, filePath, { content: "" }); }
    catch (failure) { setError(failure.message); }
  };
  const addFolder = async () => {
    const folderPath = window.prompt("Enter a relative folder path (example: src/components):");
    if (!folderPath) return;
    try { await sharedProjectsApi.addFolder(projectId, folderPath); }
    catch (failure) { setError(failure.message); }
  };
  const renameFile = async (oldPath) => {
    const newPath = window.prompt("Rename file", oldPath);
    if (!newPath || newPath === oldPath) return;
    try { await sharedProjectsApi.renameFile(projectId, oldPath, newPath); }
    catch (failure) { setError(failure.message); }
  };
  const deleteFile = async (filePath) => {
    if (!window.confirm(`Delete ${filePath}?`)) return;
    try { await sharedProjectsApi.deleteFile(projectId, filePath); }
    catch (failure) { setError(failure.message); }
  };
  const renameFolder = async (oldPath) => {
    const newPath = window.prompt("Rename folder", oldPath);
    if (!newPath || newPath === oldPath) return;
    try { await sharedProjectsApi.renameFolder(projectId, oldPath, newPath); }
    catch (failure) { setError(failure.message); }
  };
  const deleteFolder = async (folderPath) => {
    if (!window.confirm(`Delete ${folderPath} and all of its contents?`)) return;
    try { await sharedProjectsApi.deleteFolder(projectId, folderPath); }
    catch (failure) { setError(failure.message); }
  };
  const onlineCount = members.filter((member) => member.online).length;

  if (connecting) return <div className="cs-room-loading"><LoaderCircle className="cs-loading-spin" size={22} /> Loading shared project…</div>;
  if (!project || !documents || error.includes("access") || error.includes("not found")) return <div className="cs-room-error-screen"><Code2 size={24} /><h2>Shared project unavailable</h2><p>{error || "This project could not be loaded."}</p><button className="cs-secondary-button" onClick={onExit}>Back to Shared Projects</button></div>;
  return <><EditorWorkspace setView={(view) => { if (view === "dashboard") onExit(); }} projectName={project.name} setProjectName={() => {}} savedMessage={saveState} saveLocally={save} buildPreview={runPreview} files={filesWithDocs} activeFile={activeFile} setActiveFile={setActiveFile} addFile={addFile} language={filesWithDocs[activeFile]?.language || "plaintext"} downloadProject={download} updateCurrentFile={updateCurrentFile} showPreview={showPreview} setShowPreview={setShowPreview} preview={preview} showConsole={showConsole} setShowConsole={setShowConsole} consoleMessage="Shared project preview updated." roomDocuments={editorDocuments} sharedProjectInfo={{ ...project, members, onlineCount }} sharedFolders={folders} onAddFolder={addFolder} onRenameSharedFile={renameFile} onDeleteSharedFile={deleteFile} onRenameSharedFolder={renameFolder} onDeleteSharedFolder={deleteFolder} /><span className="cs-shared-workspace-error" role="status">{error}</span></>;
}
