import { useEffect } from "react";
import { Link } from "react-router-dom";

const MOCK_LABEL = (t) => ({ role: "img", "aria-label": t });

export default function Landing() {
  useEffect(() => { document.title = "ArcWise: fix accessibility, get a modern theme"; }, []);
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="l-header">
        <div className="wrap">
          <Link to="/" className="brand h" aria-label="ArcWise home">
            <span className="brand-mark"><img src="/logo-white.png" alt="" /></span>
            <span className="wordmark">ArcWise</span>
          </Link>
          <nav aria-label="Main" className="l-nav">
            <a href="#features">Features</a>
            <a href="#pipeline">Pipeline</a>
            <a href="#faq">FAQ</a>
            <Link to="/app" className="btn btn-w">Open app</Link>
          </nav>
        </div>
      </header>

      <main id="main">
        <section className="wrap hero">
          <h1 className="h">Fix accessibility.<br />Get a modern theme.</h1>
          <p>Upload a static WordPress export. AI agents find the problems, repair them, verify every fix, then build a block theme from your own brand colour.</p>
          <div className="hero-cta">
            <Link to="/app" className="btn btn-w btn-lg">Open app</Link>
            <a href="#pipeline" className="btn btn-lg">See how it works</a>
          </div>
        </section>

        <section className="wrap" style={{ paddingBottom: 24 }} aria-label="Example of the app">
          <div className="win" {...MOCK_LABEL("Example of the app: a job list with demo-site.zip improved from score 19 to 100, and a task list at 5 of 7 steps")}>
            <div className="bar"><span className="dot" /><span className="dot" /><span className="dot" /><span className="bar-t">improver.app</span></div>
            <div className="mock">
              <div className="mock-side">
                <div className="mock-label">JOBS</div>
                <div className="mock-job">demo-site.zip<small>19 to 100</small></div>
                <div className="muted" style={{ padding: "9px 10px" }}>school-portal.zip</div>
                <div className="muted" style={{ padding: "9px 10px" }}>cafe-menu.zip</div>
              </div>
              <div className="mock-main">
                <div className="bubble">Improve demo-site.zip and build a theme.</div>
                <div className="win tasks">
                  <div className="tasks-h"><span>Task list</span><span className="muted">5 / 7</span></div>
                  <div className="meter"><div style={{ width: "71%" }} /></div>
                  <div className="tasks-l">
                    <span><span style={{ color: "var(--ok)" }}>✓</span>&nbsp; Analyze: 13 issues found</span>
                    <span><span style={{ color: "var(--ok)" }}>✓</span>&nbsp; Fix and validate: accepted on attempt 1</span>
                    <span style={{ color: "var(--text)" }}><span style={{ color: "var(--accent)" }}>●</span>&nbsp; Generate WordPress theme</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="features" className="wrap" aria-label="Features">
          <div className="feat">
            <div className="feat-t">
              <h2 className="h">Find every issue<br />before users do</h2>
              <p>A real browser opens your page and runs 17 checks: 12 from axe-core and 5 of our own.</p>
              <div><div className="li"><i />Image descriptions and link names</div><div className="li"><i />Colour contrast and tap size</div><div className="li"><i />Headings, labels and focus outlines</div></div>
              <Link to="/app" className="more">Analyze a site ›</Link>
            </div>
            <div className="feat-m">
              <div className="win panel-pad" {...MOCK_LABEL("Example score of 19 with issues: image-alt critical, button-name critical, color-contrast serious, document-title moderate")}>
                <div className="score-row"><span className="muted" style={{ fontSize: 13 }}>Accessibility score</span><span className="h">19</span></div>
                <div className="row"><span>image-alt</span><span className="tag tag-bad">critical</span></div>
                <div className="row"><span>button-name</span><span className="tag tag-bad">critical</span></div>
                <div className="row"><span>color-contrast</span><span className="tag tag-warn">serious</span></div>
                <div className="row"><span>document-title</span><span className="tag tag-accent">moderate</span></div>
              </div>
            </div>
          </div>

          <div className="feat rev">
            <div className="feat-t">
              <h2 className="h">Fix with AI,<br />then prove it worked</h2>
              <p>Edits go to a copy of your site. A fix is kept only if the score goes up and nothing critical appears.</p>
              <div><div className="li"><i />HTML pass, then CSS pass</div><div className="li"><i />Re-scored on every attempt</div><div className="li"><i />Up to 3 retries with the reason</div></div>
              <a href="#pipeline" className="more">See the loop ›</a>
            </div>
            <div className="feat-m">
              <div className="win panel-pad" style={{ gap: 12 }} {...MOCK_LABEL("Example fix loop: HTML pass with 6 edits, CSS pass with 7 edits, re-score from 19 to 100, no new critical issue, accepted")}>
                <div className="row"><span>Pass 1 · HTML</span><span className="muted">6 edits</span></div>
                <div className="row"><span>Pass 2 · CSS</span><span className="muted">7 edits</span></div>
                <div className="row"><span>Re-score the copy</span><span className="muted">19 to 100</span></div>
                <div className="row ok"><span>No new critical issue</span><span className="tag tag-ok">Accepted</span></div>
              </div>
            </div>
          </div>

          <div className="feat">
            <div className="feat-t">
              <h2 className="h">A theme built from<br />your own site</h2>
              <p>The builder reads your page structure and brand colour, then generates a WordPress block theme. Sections you do not have are not added.</p>
              <div><div className="li"><i />Header, hero, cards, form, footer</div><div className="li"><i />Your brand colour, contrast-checked</div><div className="li"><i />Download as a .zip</div></div>
              <Link to="/app" className="more">Build a theme ›</Link>
            </div>
            <div className="feat-m">
              <div className="win" {...MOCK_LABEL("Example theme preview: Tech Solutions home page with a heading, an outline button and three cards")}>
                <div className="bar"><span className="dot" /><span className="dot" /><span className="dot" /><span className="bar-t">Theme preview</span></div>
                <div className="tp">
                  <div className="tp-nav"><b>Tech Solutions</b><span>Home · Services · Contact</span></div>
                  <div className="tp-hero"><b>Welcome to<br />Tech Solutions</b><div className="tp-btn">Contact us</div></div>
                  <div className="tp-cards"><div className="tp-card"><i />Web</div><div className="tp-card"><i />Mobile</div><div className="tp-card"><i />Cloud</div></div>
                </div>
              </div>
            </div>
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
            <div className="stage"><div className="stage-h">06 THEME</div><div className="sc"><b>Block theme</b>Your structure and colour</div></div>
            <div className="stage"><div className="stage-h">07 CHECK</div><div className="sc"><b>7 checks</b>Structure, JSON, contrast</div></div>
          </div>
        </section>

        <section id="faq" className="wrap faq" aria-label="Frequently asked questions">
          <div className="win"><h3 className="h">Is my site changed?</h3><p>No. Fixes happen on a copy. Your original stays as uploaded.</p></div>
          <div className="win"><h3 className="h">What do I get?</h3><p>A fixed copy of your site, before and after scores, and a WordPress theme (.zip).</p></div>
        </section>

        <section className="wrap cta" aria-label="Get started">
          <div className="win">
            <h2 className="h">Try it on your own site</h2>
            <Link to="/app" className="btn btn-w btn-lg" style={{ padding: "0 32px" }}>Open app</Link>
          </div>
        </section>
      </main>
    </>
  );
}
