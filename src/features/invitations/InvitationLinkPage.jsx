import { useEffect, useState } from "react";
import { ArrowLeft, FolderOpen } from "lucide-react";
import { invitationsApi } from "../../lib/invitationsApi.js";

const API_ORIGIN = "http://localhost:5000";

export default function InvitationLinkPage({ token, authenticated, onLogin, onOpenInbox }) {
  const [invitation, setInvitation] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!authenticated || !token) return;
    let cancelled = false;
    fetch(`${API_ORIGIN}/api/invitations/link/${encodeURIComponent(token)}`, {
      headers: { Authorization: `Bearer ${localStorage.getItem("codesync-token") || ""}` },
    }).then(async (response) => {
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Could not validate this invitation.");
      if (!cancelled) setInvitation(data.invitation);
    }).catch((requestError) => { if (!cancelled) setError(requestError.message); });
    return () => { cancelled = true; };
  }, [authenticated, token]);
  const respond = async (action) => {
    setBusy(true); setError("");
    try {
      const response = await fetch(`${API_ORIGIN}/api/invitations/link/${encodeURIComponent(token)}/respond`, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("codesync-token") || ""}` },
        body: JSON.stringify({ action }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Could not update this invitation.");
      onOpenInbox();
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  };
  return <main className="cs-invitation-link-page"><section className="cs-invitation-link-card"><span className="cs-project-icon"><FolderOpen size={20}/></span><div className="cs-eyebrow">CODESYNC INVITATION</div><h1>{authenticated ? invitation?.target_name || (error ? "Invitation unavailable" : "Loading invitation…") : "You’re invited to collaborate"}</h1>{!authenticated ? <><p>Sign in or create a CodeSync account using the email address that received this invitation. Project details stay private until you accept.</p><button className="cs-primary-button" onClick={onLogin}>Log in or sign up</button></> : invitation ? <><p>Shared Project invitation from @{invitation.sender_username} · {invitation.sender_name}. It was sent to your invited account.</p><div className="cs-invitation-link-actions"><button className="cs-primary-button" disabled={busy} onClick={() => respond("accept")}>Accept</button><button className="cs-secondary-button" disabled={busy} onClick={() => respond("decline")}>Decline</button></div></> : null}{error && <p role="alert" className="cs-invitation-error">{error}</p>}<button className="cs-invitation-back" onClick={onOpenInbox}><ArrowLeft size={14}/> Open invitations</button></section></main>;
}
