import React, { useEffect, useState } from "react";
import DashboardPage from "./features/dashboard/DashboardPage.jsx";
import DiscoverPage from "./features/discover/DiscoverPage.jsx";
import EditorWorkspace from "./features/editor/EditorWorkspace.jsx";
import LandingPage from "./features/landing/LandingPage.jsx";
import LoginPage from "./features/auth/LoginPage.jsx";
import RoomInvitationPage from "./features/rooms/RoomInvitationPage.jsx";
import CodeRoomWorkspace from "./features/rooms/CodeRoomWorkspace.jsx";
import { starterFiles } from "./data/starterFiles.js";
import { useAuth } from "./hooks/useAuth.js";
import { useProjects } from "./hooks/useProjects.js";
import { roomsApi } from "./lib/roomsApi.js";
import { normalizeRoomCode, parseRoomRoute } from "./lib/roomCode.js";
export default function App() {
  const initialRoute = parseRoomRoute(window.location.pathname);
  const [view, setView] = useState(() => initialRoute ? (initialRoute.type === "join" || !localStorage.getItem("codesync-token") ? "invite" : "room") : "landing");
  const [roomCode, setRoomCode] = useState(() => initialRoute?.code || "");
  const [rooms, setRooms] = useState([]);
  const [recentRooms, setRecentRooms] = useState([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [roomsError, setRoomsError] = useState("");
  const { authUser, setAuthUser, authLoading, handleLogout: clearAuthState } = useAuth({
    onSessionRestored: () => setView(initialRoute?.type === "room" ? "room" : initialRoute?.type === "join" ? "invite" : "dashboard"),
  });
  const { projects, setProjects, currentProjectId, setCurrentProjectId } = useProjects(starterFiles);
  const currentProject = projects.find((project) => project.id === currentProjectId) || projects[0];
  const [files, setFiles] = useState(() => currentProject?.files || starterFiles);
  const [activeFile, setActiveFile] = useState("index.html");
  const [preview, setPreview] = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const [showConsole, setShowConsole] = useState(false);
  const [consoleMessage, setConsoleMessage] = useState("Ready. Your project output will appear here.");
  const [projectName, setProjectName] = useState(() => currentProject?.name || "My First Project");
  const [savedMessage, setSavedMessage] = useState("Saved in this browser");
  const [dashboardSearch, setDashboardSearch] = useState("");

  const handleLogout = () => {
    clearAuthState();
    window.history.replaceState({}, "", "/");
    setRoomCode("");
    setView("landing");
  };

  useEffect(() => {
    const onPopState = () => {
      const route = parseRoomRoute(window.location.pathname);
      if (!route) { setView(localStorage.getItem("codesync-token") ? "dashboard" : "landing"); return; }
      setRoomCode(route.code);
      setView(route.type === "join" || !localStorage.getItem("codesync-token") ? "invite" : "room");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const refreshRooms = async () => {
    if (!localStorage.getItem("codesync-token")) { setRooms([]); setRecentRooms([]); return; }
    setRoomsLoading(true); setRoomsError("");
    try { const result = await roomsApi.list(); setRooms(result.rooms || []); setRecentRooms(result.recentRooms || []); }
    catch (error) { setRoomsError(error.message); }
    finally { setRoomsLoading(false); }
  };

  useEffect(() => { if (view === "dashboard") refreshRooms(); }, [view]);

  const enterRoom = (code) => {
    const safeCode = normalizeRoomCode(code);
    setRoomCode(safeCode);
    window.history.pushState({}, "", `/room/${safeCode}`);
    setView("room");
  };

  const createCodeRoom = async (name, project) => {
    const result = await roomsApi.create(name, project);
    enterRoom(result.room.code);
  };

  const joinCodeRoom = async (code) => {
    const result = await roomsApi.join(normalizeRoomCode(code));
    enterRoom(result.room.code);
  };

  const exitRoom = () => {
    window.history.replaceState({}, "", "/");
    setRoomCode("");
    setView("dashboard");
  };



  useEffect(() => {
    if (view !== "editor" || !currentProjectId) return;
    setSavedMessage("Saving locally…");
    const timer = window.setTimeout(() => {
      setProjects((previous) => previous.map((project) => project.id === currentProjectId
        ? { ...project, name: projectName, files, updatedAt: new Date().toISOString() }
        : project));
      try {
        localStorage.setItem("codesync-starter-files", JSON.stringify(files));
        localStorage.setItem("codesync-starter-project-name", projectName);
        setSavedMessage("Auto-saved in this browser");
      } catch { setSavedMessage("Could not save in this browser"); }
    }, 650);
    return () => window.clearTimeout(timer);
  }, [files, projectName, currentProjectId, view]);

  const createProject = () => {
    const name = window.prompt("What would you like to name your project?", "My New Project");
    if (!name || !name.trim()) return;
    const id = "project-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
    const project = { id, name: name.trim(), files: JSON.parse(JSON.stringify(starterFiles)), updatedAt: new Date().toISOString() };
    setProjects((previous) => [project, ...previous]);
    setCurrentProjectId(id);
    setProjectName(project.name);
    setFiles(project.files);
    setActiveFile("index.html");
    setPreview("");
    setShowConsole(false);
    setView("editor");
  };

  const openProject = (project) => {
    setCurrentProjectId(project.id);
    setProjectName(project.name);
    setFiles(project.files || starterFiles);
    setActiveFile(Object.keys(project.files || starterFiles)[0] || "index.html");
    setPreview("");
    setShowConsole(false);
    setView("editor");
  };

  const deleteProject = (project) => {
    if (!window.confirm(`Delete “${project.name}”? This cannot be undone.`)) return;
    const remaining = projects.filter((item) => item.id !== project.id);
    if (!remaining.length) {
      const replacement = { id: "project-" + Date.now(), name: "My First Project", files: JSON.parse(JSON.stringify(starterFiles)), updatedAt: new Date().toISOString() };
      setProjects([replacement]);
      setCurrentProjectId(replacement.id);
    } else {
      setProjects(remaining);
      if (currentProjectId === project.id) setCurrentProjectId(remaining[0].id);
    }
  };

  const language = files[activeFile]?.language || "plaintext";

  const buildPreview = () => {
    const html = files["index.html"]?.content || "";
    const css = files["style.css"]?.content || "";
    const js = files["script.js"]?.content || "";
    const safeCss = css.replace(/<\/style/gi, "<\\/style");
    const safeJs = js.replace(/<\/script/gi, "<\\/script");
    const scriptTag = "<scr" + "ipt>" + safeJs + "</scr" + "ipt>";
    const result = html.includes("</head>")
      ? html.replace("</head>", `<style>${safeCss}</style></head>`)
      : `<style>${safeCss}</style>${html}`;
    const finalHtml = result.includes("</body>")
      ? result.replace("</body>", `${scriptTag}</body>`)
      : `${result}${scriptTag}`;
    setPreview(finalHtml);
    setConsoleMessage("Preview updated successfully.");
    setShowPreview(true);
    setShowConsole(true);
  };

  const updateCurrentFile = (value) => {
    setFiles((previous) => ({
      ...previous,
      [activeFile]: { ...previous[activeFile], content: value ?? "" }
    }));
    setSavedMessage("Unsaved local changes");
  };

  const addFile = () => {
    const name = window.prompt("Enter a file name (example: about.html):");
    if (!name) return;
    if (!/^[\w.-]+\.(html|css|js)$/.test(name)) {
      window.alert("Please use a simple .html, .css, or .js file name.");
      return;
    }
    if (files[name]) {
      window.alert("A file with that name already exists.");
      return;
    }
    const extension = name.split(".").pop();
    const languageForExtension = { html: "html", css: "css", js: "javascript" }[extension];
    setFiles((previous) => ({ ...previous, [name]: { language: languageForExtension, content: "" } }));
    setActiveFile(name);
  };

  const saveLocally = () => {
    try {
      const updatedAt = new Date().toISOString();
      setProjects((previous) => previous.map((project) => project.id === currentProjectId
        ? { ...project, name: projectName, files, updatedAt }
        : project));
      localStorage.setItem("codesync-starter-files", JSON.stringify(files));
      localStorage.setItem("codesync-starter-project-name", projectName);
      setSavedMessage("Saved in this browser");
    } catch {
      setSavedMessage("Could not save in this browser");
    }
  };

  const downloadProject = () => {
    const content = Object.entries(files).map(([name, file]) => `/* ===== ${name} ===== */\n${file.content}`).join("\n\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "codesync-project.txt";
    anchor.click();
    URL.revokeObjectURL(url);
  };



  if (view === "landing") {
    return (
      <LandingPage
        onStart={() => setView("login")}
        onDiscover={() => setView("discover")}
      />
    );
  }

  if (view === "discover") {
  return (
    <DiscoverPage
      onBack={() => setView("landing")}
      onStart={() => setView("login")}
    />
  );
}



 if (view === "login")
  return (
    <LoginPage
      onBack={() => setView("landing")}
      onSuccess={(user) => {
        if (user) {
          setAuthUser(user);
        }

        setView(roomCode ? "invite" : "dashboard");
      }}
    />
  );

  if (view === "invite") {
    return <RoomInvitationPage
      code={roomCode}
      authenticated={Boolean(localStorage.getItem("codesync-token"))}
      onLogin={() => setView("login")}
      onJoin={joinCodeRoom}
    />;
  }

  if (view === "room") {
    return <CodeRoomWorkspace
      key={roomCode}
      code={roomCode}
      authUser={authUser}
      onExit={exitRoom}
      onEnded={() => { exitRoom(); refreshRooms(); }}
      onLocalFilesChange={(projectId, nextFiles) => {
        setProjects((previous) => previous.map((project) => project.id === projectId
          ? { ...project, files: nextFiles, updatedAt: new Date().toISOString() }
          : project));
      }}
    />;
  }

  if (view === "dashboard") {
    return (
      <DashboardPage
        projects={projects}
        setView={setView}
        handleLogout={handleLogout}
        createProject={createProject}
        deleteProject={deleteProject}
        openProject={openProject}
        dashboardSearch={dashboardSearch}
        setDashboardSearch={setDashboardSearch}
        authUser={authUser}
        rooms={rooms}
        recentRooms={recentRooms}
        roomsLoading={roomsLoading}
        roomsError={roomsError}
        refreshRooms={refreshRooms}
        onCreateRoom={createCodeRoom}
        onJoinRoom={joinCodeRoom}
        onEndRoom={async (code) => { await roomsApi.end(code); setRooms((previous) => previous.filter((room) => room.code !== code)); }}
      />
    );
  }

  return (
    <EditorWorkspace
      setView={setView}
      projectName={projectName}
      setProjectName={setProjectName}
      savedMessage={savedMessage}
      saveLocally={saveLocally}
      buildPreview={buildPreview}
      files={files}
      activeFile={activeFile}
      setActiveFile={setActiveFile}
      addFile={addFile}
      language={language}
      downloadProject={downloadProject}
      updateCurrentFile={updateCurrentFile}
      showPreview={showPreview}
      setShowPreview={setShowPreview}
      preview={preview}
      showConsole={showConsole}
      setShowConsole={setShowConsole}
      consoleMessage={consoleMessage}
    />
  );
}
