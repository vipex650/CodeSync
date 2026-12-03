import React, { useEffect, useState } from "react";
import { Code2, DoorOpen, LoaderCircle, LockKeyhole } from "lucide-react";
import { roomsApi } from "../../lib/roomsApi.js";

export default function RoomInvitationPage({ code, onJoin, onLogin, authenticated }) {
  const [room, setRoom] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  useEffect(() => {
    let live = true;
    roomsApi.invitation(code).then(({ room: details }) => { if (live) setRoom(details); })
      .catch((failure) => { if (live) setError(failure.message); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [code]);
  const join = async () => {
    if (!authenticated) return onLogin();
    setJoining(true); setError("");
    try { await onJoin(code); }
    catch (failure) { setError(failure.message); }
    finally { setJoining(false); }
  };
  const copyCode = async () => {
    try { await navigator.clipboard.writeText(code); }
    catch { setError(`Room code: ${code}`); }
  };

  return <main className="cs-invite-page"><button className="cs-brand" onClick={() => { window.location.href = "/"; }}><span className="cs-brand-mark"><Code2 size={19} /></span><span>Code<strong>Sync</strong></span></button><section className="cs-invite-card"><div className="cs-invite-icon"><DoorOpen size={22} /></div><div className="cs-eyebrow">ROOM INVITATION</div>{loading ? <><LoaderCircle className="cs-loading-spin" size={22} /><p>Checking this invitation…</p></> : error && !room ? <><h1>Invitation unavailable</h1><p>{error}</p><button className="cs-secondary-button" onClick={() => { window.location.href = "/"; }}>Back to CodeSync</button></> : room && <><h1>Join <span>{room.name}</span></h1><p><strong>{room.hostName}</strong> invited you to collaborate on <strong>{room.projectName}</strong>.</p><div className="cs-invite-expiry"><LockKeyhole size={14} /> Temporary room access. The room expires {new Date(room.expiresAt).toLocaleString()}.</div><button className="cs-invite-copy-code" onClick={copyCode}>Room code <strong>{code}</strong> <span>Copy</span></button>{!authenticated && <div className="cs-invite-auth-note">Sign in or create an account to join. Room invitations do not grant permanent project access.</div>}<button className="cs-primary-button" onClick={join} disabled={joining}>{joining ? "Joining room…" : authenticated ? "Join Code Room" : "Sign in to join"}<DoorOpen size={16} /></button>{error && <p className="cs-room-error" role="alert">{error}</p>}</>}</section></main>;
}
