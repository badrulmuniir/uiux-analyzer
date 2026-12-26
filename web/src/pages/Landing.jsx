import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useTheme } from "../theme.jsx";
import { MoonIcon, SidebarIcon, SunIcon } from "../icons.jsx";

// The illustrations on this page (job names, scores, issue lists) are an example of the app, not real data.
export default function Landing() {
  const { resolved, setChoice } = useTheme();
  const light = resolved === "light";
  useEffect(() => { document.title = "ArcWise: fix accessibility, get a React site"; }, []);

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="l-header">
        <div className="wrap">
          <Link to="/" className="brand l-brand h" aria-label="ArcWise home">
            <span className="brand-mark"><img src="/logo-white.png" alt="" /></span>
            <span className="wordmark">ArcWise</span>
          </Link>
          <nav aria-label="Main" className="l-nav">
            <a href="#features">Features</a>
            <a href="#pipeline">Pipeline</a>
            <a href="#faq">FAQ</a>
            <button type="button" className="themeb" onClick={() => setChoice(light ? "dark" : "light")} aria-pressed={light}>
              {light ? <MoonIcon /> : <SunIcon />}{light ? "Dark mode" : "Light mode"}
            </button>
          </nav>
        </div>
      </header>

      <main id="main">
        <section className="wrap hero">
          <h1 className="h">Fix accessibility.<br />Get a React site.</h1>
          <p>Upload a static WordPress export. AI agents find the problems, repair them, verify every fix, then build a React site from the result.</p>
          <div className="hero-cta">
            <Link to="/app" className="btn btn-w">Open app</Link>
            <a href="#pipeline" className="btn">See how it works</a>
          </div>
        </section>

        <section className="wrap" style={{ paddingBottom: 24 }} aria-label="Example of the app">
          <div className="win" role="img" aria-label="Example of the app: a job list on the left and a task list at 5 of 7 steps on the right">
            <div className="bar"><span className="dot" /><span className="dot" /><span className="dot" /><span className="bar-t">arcwise.app</span></div>
            <div className="mock">
              <div className="mock-side">
                <div className="mock-brand"><span><img src="/logo-pink.png" alt="" /><span className="wordmark">ArcWise</span></span><SidebarIcon size={16} /></div>
                <div className="mock-label">JOBS</div>
                <div className="mock-new">+ New job</div>
                <div className="mock-job">demo-site.zip</div>
                <div className="mock-job dim">school-portal.zip</div>
                <div className="mock-job dim">cafe-menu.zip</div>
                <div className="mock-set">Settings</div>
              </div>
              <div className="mock-main">
                <div className="bubble">Improve demo-site.zip and build a React site.</div>
                <div className="win tasks">
                  <div className="tasks-h"><span>Task list</span><span className="muted">5 / 7</span></div>
                  <div className="meter"><div style={{ width: "71%" }} /></div>
                  <div className="tasks-l">
                    <span><span style={{ color: "var(--ok)" }}>✓</span>&nbsp; Analyze: 13 issues found</span>
                    <span><span style={{ color: "var(--ok)" }}>✓</span>&nbsp; Fix and validate: accepted on attempt 1</span>
                    <span style={{ color: "var(--text)" }}><span style={{ color: "var(--accent)" }}>●</span>&nbsp; Build React site</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="features" className="wrap">
          <div className="feat">
            <div className="feat-t">
              <h2 className="h">Find every issue<br />before users do</h2>
              <p>A real browser opens your page and runs 17 checks: 12 from axe-core and 5 of our own.</p>
              <div><div className="li"><i />Image descriptions and link names</div><div className="li"><i />Colour contrast and tap size</div><div className="li"><i />Headings, labels and focus outlines</div></div>
              <Link to="/app" className="more">Analyze a site ›</Link>
            </div>
            <div className="feat-m"><div className="win panel-demo" role="img" aria-label="Example: an accessibility score of 19 and four issues with their severity">
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 6 }}><span className="muted" style={{ fontSize: 12 }}>Accessibility score</span><span className="h" style={{ fontSize: 30 }}>19</span></div>
              <div className="row"><span>image-alt</span><span className="tag tag-bad">critical</span></div>
              <div className="row"><span>button-name</span><span className="tag tag-bad">critical</span></div>
              <div className="row"><span>color-contrast</span><span className="tag tag-warn">serious</span></div>
              <div className="row"><span>document-title</span><span className="tag tag-accent">moderate</span></div>
            </div></div>
          </div>

          <div className="feat rev">
            <div className="feat-t">
              <h2 className="h">Fix with AI,<br />then prove it worked</h2>
              <p>Edits go to a copy of your site. A fix is kept only if the score goes up and nothing critical appears.</p>
              <div><div className="li"><i />HTML pass, then CSS pass</div><div className="li"><i />Re-scored on every attempt</div><div className="li"><i />Up to 3 retries with the reason</div></div>
              <a href="#pipeline" className="more">See the loop ›</a>
            </div>
            <div className="feat-m"><div className="win panel-demo" role="img" aria-label="Example: the fix loop with an HTML pass, a CSS pass, a re-score and an accepted result">
              <div className="row"><span>Pass 1 · HTML</span><span className="muted">6 edits</span></div>
              <div className="row"><span>Pass 2 · CSS</span><span className="muted">7 edits</span></div>
              <div className="row"><span>Re-score the copy</span><span className="muted">19 to 100</span></div>
              <div className="row" style={{ borderColor: "var(--ok)" }}><span>No new critical issue</span><span className="tag tag-ok">Accepted</span></div>
            </div></div>
          </div>

          <div className="feat">
            <div className="feat-t">
              <h2 className="h">Get a React site<br />with all your content</h2>
              <p>The builder reads your fixed page and pours its words, links and images into a template you choose: Light minimal, Sidebar or Floatbar. Your brand colour is kept. Nothing is added that was not on your page.</p>
              <div><div className="li"><i />Your words in a template you choose</div><div className="li"><i />Content kept, checked 3 ways</div><div className="li"><i />Source and built site in one .zip</div></div>
              <Link to="/app" className="more">Build a site ›</Link>
            </div>
            <div className="feat-m"><div className="win" role="img" aria-label="Example: a React site preview with a header, a hero with a button and three cards">
              <div className="bar"><span className="dot" /><span className="dot" /><span className="dot" /><span className="bar-t">React site preview</span></div>
              <div className="theme-demo">
                <div className="a"><b>Tech Solutions</b><span>Home · Services · Contact</span></div>
                <div className="b"><div>Welcome to<br />Tech Solutions</div><div>Contact us</div></div>
                <div className="c"><div><i />Web</div><div><i />Mobile</div><div><i />Cloud</div></div>
              </div>
            </div></div>
          </div>
        </section>

        <section id="pipeline" className="wrap pipe">
          <h2 className="h">The pipeline, start to finish</h2>
          <p>Seven steps in one flow. Only the fix step uses AI. Everything else is rule-based and repeatable.</p>
          <div className="win stages">
            <div className="stage"><div className="stage-h">01 UPLOAD</div><div className="sc"><b>Zip</b>Static export of the site</div></div>
            <div className="stage"><div className="stage-h">02 ANALYZE</div><div className="sc"><b>17 checks</b>Playwright and axe-core</div></div>
            <div className="stage"><div className="stage-h">03 SCORE</div><div className="sc"><b>0 to 100</b>Weighted by severity</div></div>
            <div className="ai">
              <div className="stage"><div className="stage-h">04 FIX</div><div className="sc"><b>AI improver</b>HTML then CSS edits</div></div>
              <div className="stage"><div className="stage-h">05 VALIDATE</div><div className="sc"><b>Re-score</b>Retry up to 3 times</div></div>
            </div>
            <div className="stage"><div className="stage-h">06 REACT</div><div className="sc"><b>React site</b>Your content, clean template</div></div>
            <div className="stage"><div className="stage-h">07 CHECK</div><div className="sc"><b>4 checks</b>Build, score, content, scroll</div></div>
          </div>
        </section>

        <section id="faq" className="wrap faq" aria-label="FAQ">
          <div className="win"><h3 className="h">Is my site changed?</h3><p>No. Fixes happen on a copy. Your original stays as uploaded.</p></div>
          <div className="win"><h3 className="h">What do I get?</h3><p>A fixed copy of your site, before and after scores, an accessibility report (PDF) and a React site (.zip).</p></div>
        </section>
      </main>
    </>
  );
}
