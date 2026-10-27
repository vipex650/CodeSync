import React from "react";
import { Code2, Check, Zap, Users, CodeXml, ArrowRight, Globe, UsersRound } from "lucide-react";
export default function LandingPage({ onStart, onDiscover }) {
  return (
    <div className="landing-page">
      <nav className="landing-nav">
        <a className="landing-brand" href="#top" aria-label="CodeSync home"><span className="landing-logo"><Code2 size={21} /></span>Code<span>Sync</span></a>
        <div className="landing-links"><a href="#features">Features</a><a href="#workflow">How it works</a><button className="landing-link-button" onClick={onDiscover}>Discover</button><a href="#about">About</a></div>
        <div className="landing-nav-actions"><button className="yellow-button nav-cta" onClick={onStart}>Sign in <ArrowRight size={16}/></button></div>
      </nav>
      <main id="top">
        <section className="landing-hero">
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-dot"/> THE COLLABORATIVE CODING WORKSPACE</div>
            <h1>Build something<br/>great. <span>Together.</span></h1>
            <p className="hero-description">A shared space to write, run, and bring your web ideas to life. Start with HTML, CSS, and JavaScript — then build better things with your team.</p>
            <div className="hero-actions"><button className="yellow-button hero-cta" onClick={onStart}>Start coding Today <ArrowRight size={18}/></button><a className="outline-button" href="#features">Explore features</a></div>
            <div className="hero-proof"><span><Check size={14}/> No setup in the browser</span><span><Check size={14}/> HTML, CSS & JS</span><span><Check size={14}/> Made for teams</span></div>
          </div>
          <div className="hero-visual" aria-label="CodeSync editor preview">
            <div className="glow-orb"/><div className="mock-editor">
              <div className="mock-top"><div className="mock-dots"><i/><i/><i/></div><span>codesync / my-first-project</span><span className="mock-online"><i/> You</span></div>
              <div className="mock-body"><div className="mock-files"><b>EXPLORER</b><span>⌄　src</span><span className="mock-file active">◇　index.html</span><span className="mock-file">◇　style.css</span><span className="mock-file">◇　script.js</span><div className="mock-team"><b>YOUR WORKSPACE</b><div className="avatar-stack"><i>A</i><i>J</i><i>+</i></div></div></div>
              <div className="mock-code"><div className="mock-tab">◈ index.html <span>●</span></div><div className="code-lines"><p><em>1</em><span className="code-purple">&lt;!DOCTYPE</span> <span className="code-yellow">html</span><span className="code-purple">&gt;</span></p><p><em>2</em><span className="code-purple">&lt;html</span> <span className="code-cyan">lang</span>=<span className="code-green">"en"</span><span className="code-purple">&gt;</span></p><p><em>3</em>　<span className="code-purple">&lt;head&gt;</span></p><p><em>4</em>　　<span className="code-purple">&lt;title&gt;</span>Hello, world!<span className="code-purple">&lt;/title&gt;</span></p><p><em>5</em>　<span className="code-purple">&lt;/head&gt;</span></p><p><em>6</em>　<span className="code-purple">&lt;body&gt;</span></p><p><em>7</em>　　<span className="code-purple">&lt;h1&gt;</span><span className="code-white">Build together.</span><span className="code-purple">&lt;/h1&gt;</span></p><p><em>8</em>　　<span className="code-purple">&lt;p&gt;</span><span className="code-green">Your next idea starts here.</span><span className="code-purple">&lt;/p&gt;</span></p><p><em>9</em>　<span className="code-purple">&lt;/body&gt;</span></p><p><em>10</em><span className="code-purple">&lt;/html&gt;</span></p></div><div className="mock-status"><span>● HTML</span><span>UTF-8</span><span>Ln 7, Col 18</span></div></div>
              <div className="mock-preview"><div className="preview-mini-head"><span>LIVE PREVIEW</span><i/></div><div className="preview-mini"><div className="mini-badge">HELLO WORLD</div><h3>Build<br/><span>together.</span></h3><p>Your next idea starts here.</p><div className="mini-button">Let's go ↗</div><div className="mini-art"><div/><div/><div/></div></div></div></div>
              <div className="mock-bottom"><span><i/> All systems ready</span><span><Users size={13}/> Shared workspace <b>Preview mode</b></span></div>
            </div>
            <div className="float-card float-card-one"><span className="float-icon"><Zap size={15}/></span><span><b>Live preview</b><small>See changes instantly</small></span></div>
            <div className="float-card float-card-two"><div className="avatar-stack"><i>A</i><i>J</i><i>M</i></div><span><b>Made for teams</b><small>One space, shared ideas</small></span></div>
          </div>
        </section>
        <section className="trusted-strip"><span>BUILT FOR YOUR NEXT BIG IDEA</span><div><CodeXml size={17}/> HTML <i/> CSS <i/> JavaScript <i/> Collaboration</div></section>
        <section className="features-section" id="features"><div className="section-heading"><div className="eyebrow">LESS SETUP. MORE BUILDING.</div><h2>Everything you need to<br/><span>get into the flow.</span></h2><p>A simple, focused workspace to go from a blank page to a working idea.</p></div><div className="feature-grid"><article className="feature-card"><div className="feature-icon yellow"><Code2 size={21}/></div><h3>Code in one place</h3><p>Keep your HTML, CSS, and JavaScript together in a familiar editor built for getting things done.</p><a onClick={onStart}>Open the editor <ArrowRight size={14}/></a></article><article className="feature-card"><div className="feature-icon cyan"><Globe size={21}/></div><h3>See it come alive</h3><p>Run your project and view the result in the built-in preview without switching between tools.</p><a onClick={onStart}>Try the workspace <ArrowRight size={14}/></a></article><article className="feature-card"><div className="feature-icon purple"><UsersRound size={21}/></div><h3>Built to collaborate</h3><p>A foundation for shared rooms, teammate presence, and working on projects together.</p><a onClick={onStart}>Explore CodeSync <ArrowRight size={14}/></a></article></div></section>
        <section className="workflow-section" id="workflow"><div className="workflow-copy"><div className="eyebrow">YOUR WORKFLOW, SIMPLIFIED</div><h2>From first line<br/>to <span>first launch.</span></h2><p>Stay focused on what you want to create. CodeSync brings your files and your preview into one clean workspace.</p><button className="yellow-button" onClick={onStart}>Open your workspace <ArrowRight size={17}/></button></div><div className="workflow-steps"><div><span>01</span><div><h3>Create a project</h3><p>Start with the essential web files and give your idea a name.</p></div><Check size={17}/></div><div><span>02</span><div><h3>Write your code</h3><p>Edit HTML, style it with CSS, and add behavior with JavaScript.</p></div><Check size={17}/></div><div><span>03</span><div><h3>Run and refine</h3><p>Preview your changes, save your work, and keep improving.</p></div><Check size={17}/></div></div></section>
        <section className="final-cta" id="about"><div className="cta-glow"/><div className="eyebrow">YOUR NEXT PROJECT STARTS HERE</div><h2>Have an idea?<br/><span>Let's build it.</span></h2><p>Open CodeSync and turn your first line of code into something real.</p><button className="yellow-button" onClick={onStart}>Start coding <ArrowRight size={17}/></button></section>
      </main>
      <footer className="landing-footer"><a className="landing-brand" href="#top"><span className="landing-logo"><Code2 size={19}/></span>Code<span>Sync</span></a><span>Build together. Learn together.</span><span>© 2026 CodeSync</span></footer>
    </div>
  );
}
