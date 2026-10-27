import React, { useState } from "react";
import {
  Code2, ArrowRight, Sparkles, Zap, Search, Globe, CodeXml, UsersRound,
  Check, FolderOpen, Play, Plus, ChevronRight, LayoutGrid
} from "lucide-react";
export default function DiscoverPage({ onBack, onStart }) {
  const [activeCategory, setActiveCategory] = useState("For You");

  const categories = [
    "For You",
    "Trending",
    "Dev News",
    "Projects",
    "Ideas",
  ];

  return (
    <div className="discover-page">

      {/* NAVBAR */}
      <header className="discover-navbar">
        <button className="discover-logo" onClick={onBack}>
          <Code2 size={24} />
          <span>Code<span>Sync</span></span>
        </button>

        <div className="discover-nav-actions">
          <button className="discover-home-button" onClick={onBack}>
            Back to Home
          </button>

          <button className="yellow-button discover-start-button" onClick={onStart}>
            Get Started
            <ArrowRight size={16} />
          </button>
        </div>
      </header>


      {/* HERO */}
      <section className="discover-hero">

        <span className="discover-eyebrow">
          <Sparkles size={15} />
          DISCOVER
        </span>

        <h1>
          What's happening in the
          <span> developer world.</span>
        </h1>

        <p>
          Explore trending technologies, developer news,
          inspiring projects and ideas worth building.
        </p>

      </section>


      {/* CATEGORY NAVIGATION */}
      <div className="discover-categories">
        {categories.map((category) => (
          <button
            key={category}
            className={
              activeCategory === category
                ? "discover-category active"
                : "discover-category"
            }
            onClick={() => setActiveCategory(category)}
          >
            {category}
          </button>
        ))}
      </div>


      {/* MAIN CONTENT */}
      <main className="discover-content">

        {/* FEATURED STORY */}
        <article className="discover-featured">

          <div className="discover-card-label">
            <Zap size={15} />
            TRENDING NOW
          </div>

          <div className="discover-featured-content">

            <div>
              <span className="discover-small-label">
                DEVELOPMENT
              </span>

              <h2>
                The technologies developers can't stop
                talking about.
              </h2>

              <p>
                From AI-assisted development to local-first
                applications, explore the ideas shaping the
                future of software.
              </p>
            </div>

            <div className="discover-tags">
              <span>AI</span>
              <span>Web Development</span>
              <span>Open Source</span>
            </div>

            <button className="discover-read-button">
              Read story
              <ArrowRight size={16} />
            </button>

          </div>

          <div className="discover-code-art">
            <Code2 size={70} />
            <span>{"{ }"}</span>
            <span>{"</>"}</span>
          </div>

        </article>


        {/* RIGHT SIDEBAR */}
        <aside className="discover-sidebar">

          <div className="discover-sidebar-header">
            <span>WHAT'S HOT</span>
            <span className="live-dot"></span>
          </div>

          <div className="hot-list">

            <button>
              <span>01</span>
              <div>
                <strong>AI Coding Tools</strong>
                <small>Development</small>
              </div>
              <ArrowRight size={15} />
            </button>

            <button>
              <span>02</span>
              <div>
                <strong>Modern React</strong>
                <small>Frontend</small>
              </div>
              <ArrowRight size={15} />
            </button>

            <button>
              <span>03</span>
              <div>
                <strong>WebAssembly</strong>
                <small>Web Platform</small>
              </div>
              <ArrowRight size={15} />
            </button>

            <button>
              <span>04</span>
              <div>
                <strong>Rust</strong>
                <small>Programming</small>
              </div>
              <ArrowRight size={15} />
            </button>

            <button>
              <span>05</span>
              <div>
                <strong>Local-first Apps</strong>
                <small>Architecture</small>
              </div>
              <ArrowRight size={15} />
            </button>

          </div>

          <div className="discover-trending-tags">
            <span>TRENDING TAGS</span>

            <div>
              <button>#AI</button>
              <button>#React</button>
              <button>#WebDev</button>
              <button>#OpenSource</button>
            </div>
          </div>

        </aside>


        {/* DEV NEWS */}
        <article className="discover-small-card">

          <div className="discover-card-label">
            <Globe size={15} />
            DEV NEWS
          </div>

          <h3>
            What's changing in web development this week?
          </h3>

          <p>
            A quick look at tools, frameworks and updates
            developers should know about.
          </p>

          <div className="discover-card-footer">
            <span>4 min read</span>

            <button>
              Read
              <ArrowRight size={14} />
            </button>
          </div>

        </article>


        {/* PROJECT SHOWCASE */}
        <article className="discover-small-card">

          <div className="discover-card-label">
            <LayoutGrid size={15} />
            PROJECT SHOWCASE
          </div>

          <h3>
            A collaborative workspace built for developers.
          </h3>

          <p>
            Discover interesting projects and see how other
            developers turn ideas into working products.
          </p>

          <div className="discover-card-footer">
            <span>Community</span>

            <button>
              View project
              <ArrowRight size={14} />
            </button>
          </div>

        </article>


        {/* CHALLENGE */}
        <article className="discover-small-card discover-challenge">

          <div className="discover-card-label">
            <CodeXml size={15} />
            QUICK CHALLENGE
          </div>

          <h3>
            Can you build this UI in 30 minutes?
          </h3>

          <p>
            Practice your frontend skills with a small
            challenge and turn the idea into your own design.
          </p>

          <div className="discover-card-footer">
            <span>Frontend</span>

            <button onClick={onStart}>
              Try challenge
              <ArrowRight size={14} />
            </button>
          </div>

        </article>

      </main>


      {/* BOTTOM */}
      <div className="discover-more">
        <span>More discoveries coming soon.</span>
      </div>

    </div>
  );
}
