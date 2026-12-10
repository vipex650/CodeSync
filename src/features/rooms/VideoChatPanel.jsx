import React, { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff, X, Minimize2, Maximize2 } from "lucide-react";

const DEFAULT_RTC_CONFIG = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }], iceCandidatePoolSize: 4 };

function VideoTile({ name, stream, muted = false, self = false, cameraOff = false }) {
  const videoRef = useRef(null);
  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = stream || null;
  }, [stream]);
  const hasVideo = Boolean(stream?.getVideoTracks().length);
  return <div className={`cs-video-tile ${self ? "is-self" : ""}`}>
    {stream && <video className={hasVideo && !cameraOff ? "" : "is-audio-only"} ref={videoRef} autoPlay playsInline muted={muted} />}
    {(!stream || cameraOff || !hasVideo) && <div className="cs-video-avatar">{name?.slice(0, 1)?.toUpperCase() || "?"}</div>}
    <span className="cs-video-name">{name}{self ? " (you)" : ""}</span>
  </div>;
}

export default function VideoChatPanel({ socket, participants = [], currentUserId, open, onClose, rtcPrimary: initialRtcPrimary = false, rtcConfig = DEFAULT_RTC_CONFIG }) {
  const [stream, setStream] = useState(null);
  const [remoteStreams, setRemoteStreams] = useState({});
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [error, setError] = useState("");
  const [rtcPrimary, setRtcPrimary] = useState(Boolean(initialRtcPrimary));
  const peersRef = useRef(new Map());
  const pendingCandidatesRef = useRef(new Map());
  const reconnectAttemptsRef = useRef(new Map());
  const reconnectTimersRef = useRef(new Map());
  const streamRef = useRef(null);
  streamRef.current = stream;
  useEffect(() => { setRtcPrimary(Boolean(initialRtcPrimary)); }, [initialRtcPrimary]);

  const closePeer = useCallback((userId) => {
    const key = String(userId);
    peersRef.current.get(key)?.close();
    peersRef.current.delete(key);
    pendingCandidatesRef.current.delete(key);
    const timer = reconnectTimersRef.current.get(key);
    if (timer) window.clearTimeout(timer);
    reconnectTimersRef.current.delete(key);
    setRemoteStreams((previous) => { const next = { ...previous }; delete next[key]; return next; });
  }, []);

  const emitSignal = useCallback((userId, signal) => {
    socket?.emit("rtc-signal", { targetUserId: userId, signal });
  }, [socket]);

  const makePeer = useCallback((userId) => {
    const key = String(userId);
    const existing = peersRef.current.get(key);
    const pc = existing || new RTCPeerConnection(rtcConfig);
    if (!existing) {
    pc.makingOffer = false;
    pc.ignoreOffer = false;
    pc.settingRemoteAnswerPending = false;
    pc.polite = String(currentUserId).localeCompare(key) > 0;
    peersRef.current.set(key, pc);
    }
    streamRef.current?.getTracks().forEach((track) => {
      if (!pc.getSenders().some((sender) => sender.track?.kind === track.kind)) pc.addTrack(track, streamRef.current);
    });
    pc.onicecandidate = (event) => { if (event.candidate) emitSignal(userId, { candidate: event.candidate }); };
    pc.ontrack = (event) => setRemoteStreams((previous) => ({ ...previous, [key]: event.streams[0] }));
    const scheduleReconnect = (message, delay) => {
      if (reconnectTimersRef.current.has(key)) return;
      const attempts = reconnectAttemptsRef.current.get(key) || 0;
      if (attempts >= 1) { setError(`${message} Leave the call and start again to retry.`); closePeer(key); return; }
      reconnectAttemptsRef.current.set(key, attempts + 1);
      const timer = window.setTimeout(() => {
        reconnectTimersRef.current.delete(key);
        if (peersRef.current.get(key) !== pc || !["failed", "disconnected"].includes(pc.connectionState)) return;
        setError(`${message} Trying to reconnect…`);
        closePeer(key);
        if (streamRef.current) window.setTimeout(() => makePeer(key), 500);
      }, delay);
      reconnectTimersRef.current.set(key, timer);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed") {
        try { pc.restartIce(); } catch { scheduleReconnect("Call connection failed.", 0); }
        scheduleReconnect("Call connection failed.", 5000);
      } else if (pc.connectionState === "disconnected") {
        scheduleReconnect("Call connection interrupted.", 10_000);
      } else if (pc.connectionState === "connected") {
        reconnectAttemptsRef.current.delete(key);
        const timer = reconnectTimersRef.current.get(key);
        if (timer) window.clearTimeout(timer);
        reconnectTimersRef.current.delete(key);
      } else if (pc.connectionState === "closed") closePeer(key);
    };
    pc.onnegotiationneeded = async () => {
      try {
        pc.makingOffer = true;
        await pc.setLocalDescription();
        emitSignal(userId, { description: pc.localDescription });
      }
      catch (failure) { setError(failure.message || "Could not start the video connection."); }
      finally { pc.makingOffer = false; }
    };
    return pc;
  }, [closePeer, currentUserId, emitSignal, rtcConfig]);

  const startCall = async () => {
    if (!rtcPrimary) { setError("Video calling is active in another tab for this account."); return; }
    if (!navigator.mediaDevices?.getUserMedia) { setError("Camera and microphone access is not available in this browser."); return; }
    try {
      let media;
      try { media = await navigator.mediaDevices.getUserMedia({ audio: true, video: true }); }
      catch {
        media = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        setError("Camera access is unavailable. You joined with audio only.");
      }
      streamRef.current = media;
      setStream(media);
      if (media.getVideoTracks().length) setError("");
      participants.filter((person) => person.online && String(person.id) !== String(currentUserId)).forEach((person) => makePeer(person.id));
    } catch (failure) {
      setError(failure.name === "NotAllowedError" ? "Allow camera and microphone access to start video chat." : (failure.message || "Could not access your camera and microphone."));
    }
  };

  const hangUp = useCallback(() => {
    for (const userId of peersRef.current.keys()) socket?.emit("rtc-leave", { targetUserId: userId });
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setStream(null);
    peersRef.current.forEach((pc) => pc.close());
    peersRef.current.clear();
    pendingCandidatesRef.current.clear();
    reconnectTimersRef.current.forEach((timer) => window.clearTimeout(timer));
    reconnectTimersRef.current.clear();
    reconnectAttemptsRef.current.clear();
    setRemoteStreams({});
    setMuted(false);
    setCameraOff(false);
  }, [socket]);

  const closePanel = () => { setMinimized(false); onClose?.(); };

  useEffect(() => {
    if (!stream) return;
    participants.filter((person) => person.online && String(person.id) !== String(currentUserId)).forEach((person) => makePeer(person.id));
  }, [currentUserId, makePeer, participants, stream]);

  useEffect(() => {
    if (!socket) return undefined;
    const handleSignal = async ({ fromUserId, signal } = {}) => {
      if (fromUserId == null || !signal) return;
      const pc = makePeer(fromUserId);
      try {
        if (signal.description) {
          const readyForOffer = !pc.makingOffer && (pc.signalingState === "stable" || pc.settingRemoteAnswerPending);
          const offerCollision = signal.description.type === "offer" && !readyForOffer;
          pc.ignoreOffer = !pc.polite && offerCollision;
          if (pc.ignoreOffer) return;
          if (offerCollision && pc.polite) await pc.setLocalDescription({ type: "rollback" });
          pc.settingRemoteAnswerPending = signal.description.type === "answer";
          await pc.setRemoteDescription(signal.description);
          pc.settingRemoteAnswerPending = false;
          for (const candidate of pendingCandidatesRef.current.get(String(fromUserId)) || []) await pc.addIceCandidate(candidate);
          pendingCandidatesRef.current.delete(String(fromUserId));
          if (signal.description.type === "offer") {
            await pc.setLocalDescription();
            emitSignal(fromUserId, { description: pc.localDescription });
          }
        } else if (signal.candidate) {
          if (pc.remoteDescription) { try { await pc.addIceCandidate(signal.candidate); } catch (failure) { if (!pc.ignoreOffer) throw failure; } }
          else {
            const key = String(fromUserId);
            pendingCandidatesRef.current.set(key, [...(pendingCandidatesRef.current.get(key) || []), signal.candidate]);
          }
        }
      } catch (failure) { setError(failure.message || "The video connection could not be established."); }
    };
    const handlePeerLeft = ({ userId } = {}) => { if (userId != null) closePeer(userId); };
    const handleLeave = ({ fromUserId } = {}) => { if (fromUserId != null) closePeer(fromUserId); };
    const handlePrimary = ({ active } = {}) => { setRtcPrimary(Boolean(active)); };
    socket.on("rtc-signal", handleSignal);
    socket.on("rtc-peer-left", handlePeerLeft);
    socket.on("rtc-leave", handleLeave);
    socket.on("rtc-primary", handlePrimary);
    return () => { socket.off("rtc-signal", handleSignal); socket.off("rtc-peer-left", handlePeerLeft); socket.off("rtc-leave", handleLeave); socket.off("rtc-primary", handlePrimary); };
  }, [closePeer, emitSignal, makePeer, socket]);

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    peersRef.current.forEach((pc) => pc.close());
    peersRef.current.clear();
    reconnectTimersRef.current.forEach((timer) => window.clearTimeout(timer));
    reconnectTimersRef.current.clear();
  }, []);

  if (!open) return null;
  const onlinePeers = participants.filter((person) => person.online && String(person.id) !== String(currentUserId));
  if (minimized) return <div className="cs-video-minimized"><span className="cs-live-pulse" /> Video chat <button onClick={() => setMinimized(false)} aria-label="Restore video chat"><Maximize2 size={15} /></button><button onClick={closePanel} aria-label="Close video chat"><X size={15} /></button></div>;
  return <section className="cs-video-panel" aria-label="Video chat">
    <header className="cs-video-header"><div><span className="cs-live-pulse" /> <strong>Video chat</strong><small>{stream ? "Live" : "Ready when you are"}</small></div><div><button onClick={() => setMinimized(true)} aria-label="Minimize video chat"><Minimize2 size={15} /></button><button onClick={closePanel} aria-label="Close video chat"><X size={15} /></button></div></header>
    <div className="cs-video-grid">
      {stream && <VideoTile name="You" stream={stream} muted self cameraOff={cameraOff} />}
      {onlinePeers.map((person) => <VideoTile key={person.id} name={person.name} stream={remoteStreams[String(person.id)]} cameraOff={!remoteStreams[String(person.id)]} />)}
      {!stream && onlinePeers.length === 0 && <div className="cs-video-empty"><Video size={22} /><strong>Start a video call</strong><span>Online room members can join when they start their camera.</span></div>}
    </div>
    {error && <p className="cs-video-error" role="alert">{error}</p>}
    <footer className="cs-video-controls">
      {stream ? <><button className={muted ? "is-off" : ""} onClick={() => { const next = !muted; setMuted(next); stream.getAudioTracks().forEach((track) => { track.enabled = !next; }); }} aria-label={muted ? "Unmute microphone" : "Mute microphone"} disabled={!stream.getAudioTracks().length}>{muted ? <MicOff size={17} /> : <Mic size={17} />}</button><button className={cameraOff ? "is-off" : ""} onClick={() => { const next = !cameraOff; setCameraOff(next); stream.getVideoTracks().forEach((track) => { track.enabled = !next; }); }} aria-label={cameraOff ? "Turn camera on" : "Turn camera off"} disabled={!stream.getVideoTracks().length}>{cameraOff || !stream.getVideoTracks().length ? <VideoOff size={17} /> : <Video size={17} />}</button><button className="cs-hangup" onClick={hangUp} aria-label="Leave video chat"><PhoneOff size={17} /></button></> : <button className="cs-start-call" onClick={startCall} disabled={!rtcPrimary}><Phone size={16} /> {rtcPrimary ? "Start video" : "Call active in another tab"}</button>}
    </footer>
  </section>;
}
