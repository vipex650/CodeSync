import React, { useState } from "react";
import { Code2, Check, ArrowRight, Mail, LockKeyhole, Eye, EyeOff, UserRound } from "lucide-react";
export default function LoginPage({ onBack, onSuccess }) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");

 const handleSubmit = async (event) => {
  event.preventDefault();
  setError("");

  if (
    !email.trim() ||
    !password ||
    (mode === "signup" && (!name.trim() || !username.trim()))
  ) {
    setError(
      mode === "signup"
        ? "Complete all fields to continue."
        : "Enter your email and password to continue."
    );
    return;
  }

  if (mode === "signup" && !/^[a-z][a-z0-9_]{2,23}$/i.test(username.trim())) {
    setError("Username must be 3–24 characters, start with a letter, and contain only letters, numbers, and underscores.");
    return;
  }

  try {
    // If user is signing up, create the account first
    if (mode === "signup") {
      const signupResponse = await fetch(
        "http://localhost:5000/api/auth/signup",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name: name.trim(),
            username: username.trim().toLowerCase(),
            email: email.trim(),
            password,
          }),
        }
      );

      const signupData = await signupResponse.json();

      if (!signupResponse.ok) {
        setError(signupData.message || "Could not create account.");
        return;
      }
    }

    // Login after signup, or login normally
    const loginResponse = await fetch(
      "http://localhost:5000/api/auth/login",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      }
    );

    const loginData = await loginResponse.json();

    if (!loginResponse.ok) {
      setError(loginData.message || "Could not log in.");
      return;
    }

    // Save JWT for authenticated requests
    localStorage.setItem("codesync-token", loginData.token);

    // Save basic user information
    localStorage.setItem(
      "codesync-user",
      JSON.stringify(loginData.user)
    );

    // Remove old guest/demo session if one exists
    localStorage.removeItem("codesync-demo-session");

    onSuccess(loginData.user);
  } catch (error) {
    console.error("Authentication error:", error);

    setError(
      "Could not connect to the CodeSync server. Please try again."
    );
  }
};

  const handleDemo = () => {
    // Demo workspaces are local only and must not inherit an old account session.
    localStorage.removeItem("codesync-token");
    localStorage.removeItem("codesync-user");
    try {
      localStorage.setItem(
      "codesync-demo-session",
      JSON.stringify({
        name: "Guest",
        email: "",
        isGuest: true,
        signedInAt: new Date().toISOString()
      })
      );
    } catch {}

    onSuccess();
  };

  return (
    <main className="auth-page">
      <div className="auth-glow auth-glow-one"/><div className="auth-glow auth-glow-two"/>
      <header className="auth-header">
        <button className="landing-brand auth-brand" onClick={onBack} aria-label="Back to CodeSync home"><span className="landing-logo"><Code2 size={21}/></span>Code<span>Sync</span></button>
        <button className="auth-back" onClick={onBack}>← Back to home</button>
      </header>
      <section className="auth-layout">
        <div className="auth-story">
          <div className="eyebrow"><span className="eyebrow-dot"/> YOUR IDEAS, IN ONE PLACE</div>
          <h1>Make room for<br/>your next <span>big idea.</span></h1>
          <p>
            Sign in to pick up where you left off. Your coding workspace is waiting.
          </p>

          <button
            type="button"
            className="yellow-button hero-cta"
            onClick={handleDemo}
          >
            Try Free Demo
            <ArrowRight size={18} />
          </button>

          <div className="auth-benefits">
            <div><span><Check size={15}/></span><div><strong>Your projects, organized</strong><small>Keep your web experiments together.</small></div></div>
            <div><span><Check size={15}/></span><div><strong>A focused coding space</strong><small>Write, run, and refine in one place.</small></div></div>
            <div><span><Check size={15}/></span><div><strong>Built for what comes next</strong><small>A starting point for team collaboration.</small></div></div>
          </div>
          <div className="auth-code-art" aria-hidden="true"><span className="art-line art-line-one"/><span className="art-line art-line-two"/><span className="art-line art-line-three"/><span className="art-bracket">{`{ }`}</span><span className="art-caption">// ideas become reality</span></div>
        </div>
        <div className="auth-card">
          <div className="auth-card-mark"><Code2 size={23}/></div>
          <div className="auth-card-heading"><h2>{mode === "login" ? "Welcome back" : "Create your account"}</h2><p>{mode === "login" ? "Enter your details to access your workspace." : "Start building with CodeSync today."}</p></div>
          <div className="auth-tabs"><button className={mode === "login" ? "selected" : ""} onClick={() => { setMode("login"); setError(""); }}>Log in</button><button className={mode === "signup" ? "selected" : ""} onClick={() => { setMode("signup"); setError(""); }}>Sign up</button></div>
          <form className="auth-form" onSubmit={handleSubmit}>
            {mode === "signup" && <label>Your name<div className="auth-input-wrap"><UserRound size={17}/><input autoComplete="name" value={name} onChange={e => setName(e.target.value)} placeholder="Your name"/></div></label>}
            {mode === "signup" && <label>CodeSync username<div className="auth-input-wrap"><UserRound size={17}/><input autoComplete="username" value={username} onChange={e => setUsername(e.target.value)} placeholder="your_username" maxLength={24}/></div></label>}
            <label>Email address<div className="auth-input-wrap"><Mail size={17}/><input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" required/></div></label>
            <label>Password<div className="auth-input-wrap"><LockKeyhole size={17}/><input type={showPassword ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter your password" required/><button className="auth-eye" type="button" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={16}/> : <Eye size={16}/>}</button></div></label>
            {error && <p className="auth-error" role="alert">{error}</p>}
            <button className="yellow-button auth-submit" type="submit">{mode === "login" ? "Log in to CodeSync" : "Create account"}<ArrowRight size={17}/></button>
          </form>
          <div className="auth-divider"><span/> <small>OR CONTINUE YOUR JOURNEY</small> <span/></div>
          <p className="auth-demo-note">
            <LockKeyhole size={14}/>
            Account authentication powered by the CodeSync backend.
          </p>
          <p className="auth-switch">{mode === "login" ? "New to CodeSync?" : "Already have an account?"} <button onClick={() => { setMode(mode === "login" ? "signup" : "login"); setError(""); }}>{mode === "login" ? "Create an account" : "Log in"}</button></p>
        </div>
      </section>
      <footer className="auth-footer"><span>© 2026 CodeSync</span><span>Build together. Learn together.</span></footer>
    </main>
  );
}
