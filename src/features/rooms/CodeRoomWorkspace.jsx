import React, { useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import * as Y from "yjs";
import { Code2, LoaderCircle } from "lucide-react";
import EditorWorkspace from "../editor/EditorWorkspace.jsx";
import { roomsApi } from "../../lib/roomsApi.js";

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
  const scriptTag = "<scr" + "ipt>" + js + "</scr" + "ipt>";
  const withCss = html.includes("</head>") ? html.replace("</head>", `<style>${css}</style></head>`) : `<style>${css}</style>${html}`;
  return withCss.includes("</body>") ? withCss.replace("</body>", `${scriptTag}</body>`) : `${withCss}${scriptTag}`;
}

export default function CodeRoomWorkspace({ code, authUser, onExit, onEnded, onLocalFilesChange }) {
  const [room, setRoom] = useState(null);
  const [files, setFiles] = useState({});
  const [documents, setDocuments] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [rtcPrimary, setRtcPrimary] = useState(false);
  const [rtcConfig, setRtcConfig] = useState({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }], iceCandidatePoolSize: 4 });
  const [activeFile, setActiveFile] = useState("index.html");
  const [preview, setPreview] = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const [showConsole, setShowConsole] = useState(false);
  const [error, setError] = useState("");
  const [connecting, setConnecting] = useState(true);
  const [ended, setEnded] = useState(false);
  const socketRef = useRef(null);
  const filesSyncRef = useRef(onLocalFilesChange);
  filesSyncRef.current = onLocalFilesChange;

  useEffect(() => {
    let live = true;
    roomsApi.details(code).then(({ room: details }) => {
      if (!live) return;
      setRoom(details);
      setFiles(details.files);
      setActiveFile(Object.keys(details.files)[0] || "index.html");
    }).catch((failure) => { if (live) setError(failure.message); }).finally(() => { if (live) setConnecting(false); });
    return () => { live = false; };
  }, [code]);

  useEffect(() => {
    if (!room) return undefined;
    const socket = io(roomsApi.socketOrigin, { auth: { token: localStorage.getItem("codesync-token") }, transports: ["websocket", "polling"] });
    socketRef.current = socket;
    socket.on("connect", () => socket.emit("join-room", { code }));
    socket.on("room-joined", ({ docs, participants: activeParticipants, rtcPrimary: isRtcPrimary, rtcIceServers }) => {
      documentsRef.current?.forEach((doc) => doc.destroy());
      const next = new Map();
      const currentFiles = {};
      for (const item of docs) {
        const doc = new Y.Doc();
        Y.applyUpdate(doc, decodeBase64(item.state), "server-initial");
        const content = doc.getText("content");
        currentFiles[item.fileName] = { language: room.files[item.fileName]?.language || "plaintext", content: content.toString() };
        content.observe(() => setFiles((previous) => ({ ...previous, [item.fileName]: { language: room.files[item.fileName]?.language || "plaintext", content: content.toString() } })));
        doc.on("update", (update, origin) => {
          if (origin !== "remote" && origin !== "server-initial" && socket.connected) socket.emit("doc-update", { fileName: item.fileName, update: encodeBase64(update) });
        });
        next.set(item.fileName, doc);
      }
      documentsRef.current = next;
      setDocuments(next);
      setFiles((previous) => ({ ...previous, ...currentFiles }));
      setParticipants(activeParticipants);
      setRtcPrimary(Boolean(isRtcPrimary));
      if (Array.isArray(rtcIceServers) && rtcIceServers.length) setRtcConfig({ iceServers: rtcIceServers, iceCandidatePoolSize: 4 });
      setError("");
    });
    socket.on("doc-update", ({ fileName, update }) => {
      const doc = documentsRef.current?.get(fileName);
      if (doc) Y.applyUpdate(doc, decodeBase64(update), "remote");
    });
    socket.on("presence", ({ participants: activeParticipants }) => setParticipants(activeParticipants));
    socket.on("room-error", ({ message }) => { setError(message); documentsRef.current?.forEach((doc) => doc.destroy()); documentsRef.current = null; setDocuments(null); });
    socket.on("room-ended", () => { setEnded(true); setError("This Code Room has ended."); documentsRef.current?.forEach((doc) => doc.destroy()); documentsRef.current = null; setDocuments(null); });
    socket.on("connect_error", (failure) => setError(failure.message || "Could not connect to the room."));
    return () => {
      socket.emit("leave-room");
      socket.disconnect();
      socketRef.current = null;
      documentsRef.current?.forEach((doc) => doc.destroy());
      documentsRef.current = null;
    };
  }, [room, code]);

  const documentsRef = useRef(documents);
  documentsRef.current = documents;

  useEffect(() => {
    if (!room || String(room.hostId) !== String(authUser?.id) || !Object.keys(files).length) return undefined;
    const timer = window.setTimeout(() => filesSyncRef.current?.(room.projectId, files), 600);
    return () => window.clearTimeout(timer);
  }, [files, room, authUser?.id]);

  const roomInfo = useMemo(() => room ? { ...room, participants, isHost: String(room.hostId) === String(authUser?.id) } : null, [room, participants, authUser?.id]);
  const runPreview = () => { setPreview(makePreview(files)); setShowPreview(true); setShowConsole(true); };
  const updateCurrentFile = () => {};
  const saveLocally = () => filesSyncRef.current?.(room?.projectId, files);
  const addFile = () => {};
  const downloadProject = () => {
    const data = Object.entries(files).map(([name, file]) => `/* ===== ${name} ===== */\n${file.content}`).join("\n\n");
    const anchor = document.createElement("a"); anchor.href = URL.createObjectURL(new Blob([data], { type: "text/plain;charset=utf-8" })); anchor.download = `${room?.projectName || "codesync-room"}.txt`; anchor.click(); URL.revokeObjectURL(anchor.href);
  };
  const endRoom = async () => {
    if (!window.confirm(`End “${room.name}”? Everyone will lose room access.`)) return;
    try { await roomsApi.end(code); onEnded(); }
    catch (failure) { setError(failure.message); }
  };
  const copyInvite = async () => {
    try { await navigator.clipboard.writeText(`${window.location.origin}/join/${code}`); setError(""); }
    catch { setError(`Copy this invitation URL: ${window.location.origin}/join/${code}`); }
  };
  const leaveRoom = async () => {
    if (roomInfo?.isHost) { filesSyncRef.current?.(room?.projectId, files); socketRef.current?.emit("leave-room"); onExit(); return; }
    try { await roomsApi.leave(code); onExit(); }
    catch (failure) { setError(failure.message); }
  };

  if (connecting) return <div className="cs-room-loading"><LoaderCircle className="cs-loading-spin" size={22} /> Loading room workspace…</div>;
  if (ended) return <div className="cs-room-error-screen"><Code2 size={24} /><h2>Room ended</h2><p>Temporary room access has been revoked. Your original local project is unchanged.</p><button className="cs-secondary-button" onClick={onExit}>Back to workspace</button></div>;
  if (error && !room) return <div className="cs-room-error-screen"><Code2 size={24} /><h2>Room unavailable</h2><p>{error}</p><button className="cs-secondary-button" onClick={onExit}>Back to workspace</button></div>;
  if (!room) return null;
  if (!documents) return <div className="cs-room-error-screen"><LoaderCircle className="cs-loading-spin" size={22} /><h2>{error ? "Room connection interrupted" : "Connecting to room…"}</h2>{error && <p>{error}</p>}<button className="cs-secondary-button" onClick={leaveRoom}>Back to workspace</button></div>;
  return <><EditorWorkspace setView={(view) => { if (view === "dashboard") leaveRoom(); }} projectName={room.projectName} setProjectName={() => {}} savedMessage="Live room" saveLocally={saveLocally} buildPreview={runPreview} files={files} activeFile={activeFile} setActiveFile={setActiveFile} addFile={addFile} language={files[activeFile]?.language || "plaintext"} downloadProject={downloadProject} updateCurrentFile={updateCurrentFile} showPreview={showPreview} setShowPreview={setShowPreview} preview={preview} showConsole={showConsole} setShowConsole={setShowConsole} consoleMessage="Room preview updated." roomDocuments={documents} roomInfo={roomInfo} onRoomExit={leaveRoom} onEndRoom={endRoom} onCopyInvite={copyInvite} roomSocket={socketRef.current} currentUserId={authUser?.id} rtcPrimary={rtcPrimary} rtcConfig={rtcConfig} />{error && <div className="cs-room-toast" role="status">{error}<button onClick={() => setError("")}>Dismiss</button></div>}</>;
}
