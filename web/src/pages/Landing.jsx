import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Logo from "../components/Logo.jsx";
import PauseMotion from "../components/PauseMotion.jsx";
import Wordmark from "../components/Wordmark.jsx";
import { MoonIcon, SunIcon } from "../icons.jsx";
import { useMotion } from "../motion.jsx";
import { useTheme } from "../theme.jsx";
// ArcWise's own templates built from tests/sites/sunrise-bakery-wp.zip (design/arcwise-v3/reference/home-*.jpg)
import shotBig from "../assets/home/home-bigname.jpg";
import shotFloat from "../assets/home/home-floatbar.jpg";
import shotSide from "../assets/home/home-sidebar.jpg";
import "../styles/home.css";

// The port of design/arcwise-v3/source/Main.dc.html. The demos are an example, not real data.
const row = (a, b, c) => ({ a, b, c });
const ISSUES = [row("image-alt", "critical", "crit"), row("button-name", "critical", "crit"), row("color-contrast", "serious", "seri")];
const shot = (img, name) => ({ img, alt: `Sunrise Bakery, our example site, in the ${name} template` });
const SCENES = {
  m: [
    null,
    { head: "Problems found", big: "13", rows: ISSUES },
    { head: "Accessibility score", big: "19", bar: "19%", note: "Out of 100. Serious problems cost more points." },
    { head: "Fixes made on a copy of the site", big: "13", rows: [row("HTML pass", "6 edits", "plain"), row("CSS pass", "7 edits", "plain")] },
    { head: "New score", big: "100", bar: "100%", rows: [row("No new critical problem", "Accepted", "good")] },
    { ...shot(shotFloat, "Floatbar"), note: "An example site in the Floatbar template." },
  ],
  a: [
    { head: "Page opened in a real browser", big: "Ready" },
    { head: "Checks run", big: "17", bar: "100%", rows: [row("axe-core", "12 checks", "plain"), row("ArcWise", "5 checks", "plain")] },
    { head: "Accessibility score", big: "19", rows: ISSUES },
  ],
  b: [
    { head: "Fixes made on a copy", big: "13", rows: [row("Pass 1, HTML", "6 edits", "plain"), row("Pass 2, CSS", "7 edits", "plain")] },
    { head: "Score, from 19 to", big: "100", bar: "100%" },
    { rows: [row("Score went up", "yes", "good"), row("New critical problem", "none", "good"), row("This fix", "Accepted", "good")] },
  ],
  c: [shot(shotFloat, "Floatbar"), shot(shotSide, "Sidebar"), shot(shotBig, "Big name")],
};
const NAMES = { m: ["Start", "Analysis", "Evaluate", "Improver", "Validate", "Design"], a: ["Open", "Check", "Score"], b: ["Fix", "Re-score", "Keep"], c: ["Floatbar", "Sidebar", "Big name"] };
const AGENTS = ["Upload", "Agent 1 Analysis", "Agent 2 Evaluate", "Agent 3 Improver", "Agent 4 Validate", "Agent 5 Design"];
const PLAY = "M6 3.5v17l15-8.5z";
const PAUSE = "M6 4h4v16H6zM14 4h4v16h-4z";

// The four demos step on every 3 s. "Pause motion" stops them all; each one's own button still plays it.
function useDemos() {
  const { on } = useMotion();
  const [st, setSt] = useState({ m: 0, a: 0, b: 0, c: 0, mOn: false, aOn: false, bOn: false, cOn: false });
  const [round, setRound] = useState(0); // a press on Play starts the 3 s again
  useEffect(() => { setSt((s) => ({ ...s, mOn: on, aOn: on, bOn: on, cOn: on, m: on && s.m === 0 ? 1 : s.m })); }, [on]);
  useEffect(() => {
    const t = setInterval(() => {
      if (document.hidden) return;
      setSt((s) => {
        const next = { ...s };
        if (s.mOn) next.m = s.m >= 5 ? 1 : s.m + 1;
        for (const k of ["a", "b", "c"]) if (s[`${k}On`]) next[k] = (s[k] + 1) % SCENES[k].length;
        return next;
      });
    }, 3000);
    return () => clearInterval(t);
  }, [round]);
  return {
    at: st,
    playing: (k) => st[`${k}On`],
    pick: (k, i) => setSt((s) => ({ ...s, [k]: i, [`${k}On`]: false })),
    toggle: (k) => {
      setSt((s) => ({ ...s, [`${k}On`]: !s[`${k}On`], m: k === "m" && !s.mOn && s.m === 0 ? 1 : s.m }));
      setRound((n) => n + 1);
    },
  };
}

const Dots = () => <><span className="dot" /><span className="dot" /><span className="dot" /></>;

// One step of a demo. The class alternates so the entrance runs again on every step.
function Scene({ q, step, className = "" }) {
  if (!q) return null;
  return (
    <div className={`stg ${step % 2 ? "pa" : "pb"} ${className}`}>
      {q.head && <div className="hd"><span>{q.head}</span><b>{q.big}</b></div>}
      {q.bar && <div className="br"><i style={{ width: q.bar }} /></div>}
      {q.rows?.map((w) => <div key={w.a} className="row rowx"><span>{w.a}</span><span className={`tag ${w.c}`}>{w.b}</span></div>)}
      {q.note && <p className="stg-note">{q.note}</p>}
      {q.img && <img className="shot" src={q.img} alt={q.alt} />}
    </div>
  );
}

function Controls({ k, label, demo }) {
  return (
    <div className="ctl" role="group" aria-label={label}>
      <button type="button" className="pp" onClick={() => demo.toggle(k)}>{demo.playing(k) ? "Pause" : "Play"}</button>
      {NAMES[k].map((name, i) => <button key={name} type="button" aria-pressed={demo.at[k] === i} onClick={() => demo.pick(k, i)}>{name}</button>)}
    </div>
  );
}

function Feature({ title, text, points, link, children, reverse }) {
  return (
    <div className={`feat rv${reverse ? " rev" : ""}`}>
      <div className="feat-t">
        <h2 className="h">{title[0]}<br />{title[1]}</h2>
        <p>{text}</p>
        <div>{points.map((p) => <div key={p} className="li"><i />{p}</div>)}</div>
        {link}
      </div>
      <div className="feat-m">{children}</div>
    </div>
  );
}

const Demo = ({ label, numbers, children }) => (
  <div className="win">
    <div className="bar"><Dots /><span className="bar-t">{label}</span>{numbers && <span className="example">Example</span>}</div>
    {children}
  </div>
);

export default function Landing() {
  const { resolved, setChoice } = useTheme();
  const light = resolved === "light";
  const demo = useDemos();
  const { at } = demo;
  useEffect(() => { document.title = "ArcWise: fix accessibility, get a React site"; }, []);

  return (
    <div className="home">
      <a className="skip" href="#main">Skip to content</a>
      <header className="l-header">
        <div className="wrap">
          <Link to="/" className="l-brand">
            <Logo small size={44} style={{ margin: -6 }} />
            <Wordmark size={18} />
          </Link>
          <nav aria-label="Main" className="l-nav">
            <a href="#features">Features</a>
            <a href="#pipeline">Pipeline</a>
            <a href="#faq">FAQ</a>
            <button type="button" className="themeb" onClick={() => setChoice(light ? "dark" : "light")} aria-pressed={light}>
              {light ? <MoonIcon /> : <SunIcon />}{light ? "Dark mode" : "Light mode"}
            </button>
            <PauseMotion />
          </nav>
        </div>
      </header>

      <main id="main">
        <section className="wrap hero">
          <h1 className="h">Fix accessibility.<br />Get a React site.</h1>
          <p>Upload a static WordPress export. Five agents find the problems, repair them, check every fix, then build a React site from the result.</p>
          <div className="hero-cta">
            {/* the app sends a visitor who is not signed in to /login */}
            <Link to="/app" className="btn btn-w">Sign in</Link>
            <a href="#demo" className="btn">See how it works</a>
          </div>
        </section>

        <section id="demo" className="wrap">
          <div className="win">
            <div className="bar demo-bar">
              <Dots /><span className="bar-t">arcwise.app</span><span className="example">Example</span>
              {at.m !== 0 && (
                <button type="button" className="themeb demo-pp" aria-label={`${demo.playing("m") ? "Pause" : "Play"} the demo`} onClick={() => demo.toggle("m")}>
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d={demo.playing("m") ? PAUSE : PLAY} /></svg>
                </button>
              )}
            </div>
            <div className="demo-body">
              <div className="agl">
                <span className="agl-file">demo-site.zip</span>
                {AGENTS.map((name, i) => (
                  <div key={name} className={`ag${i === at.m ? " now" : i < at.m ? " was" : ""}`}><span>{name}</span><span>{i < at.m ? "✓" : ""}</span></div>
                ))}
              </div>
              <div className="demo-main">
                {at.m === 0 && (
                  <div className="demo-start">
                    <p className="h">Watch one job from upload to React site</p>
                    <button type="button" className="playb" onClick={() => demo.toggle("m")}>
                      <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d={PLAY} /></svg>Play demo
                    </button>
                  </div>
                )}
                <div className="demo-scene"><Scene q={SCENES.m[at.m]} step={at.m} /></div>
              </div>
            </div>
          </div>
        </section>

        <section id="features" className="wrap">
          <Feature title={["Find every issue", "before users do"]} text="A real browser opens your page and runs 17 checks: 12 from axe-core and 5 of our own."
            points={["Image descriptions and link names", "Colour contrast and tap size", "Headings, labels and focus outlines"]}
            link={<Link to="/app" className="more">Analyze a site ›</Link>}>
            <Demo label="Agents 1 and 2" numbers><Scene q={SCENES.a[at.a]} step={at.a} /></Demo>
            <Controls k="a" label="Find demo steps" demo={demo} />
          </Feature>

          <Feature reverse title={["Fix with AI,", "then prove it worked"]} text="Edits go to a copy of your site. A fix is kept only if the score goes up and nothing critical appears."
            points={["HTML pass, then CSS pass", "Re-scored on every attempt", "Up to 3 retries with the reason"]}
            link={<a href="#pipeline" className="more">See the loop ›</a>}>
            <Demo label="Agents 3 and 4" numbers><Scene q={SCENES.b[at.b]} step={at.b} /></Demo>
            <Controls k="b" label="Fix demo steps" demo={demo} />
          </Feature>

          <Feature title={["Get a React site", "with all your content"]}
            text="The builder reads your fixed page and pours its words, links and images into a template you choose: Floatbar, Sidebar or Big name. Pick one of 3 colour sets and 3 fonts. Nothing is added that was not on your page."
            points={["Your words in a template you choose", "Content kept, checked 3 ways", "Source and built site in one .zip"]}
            link={<Link to="/app" className="more">Build a site ›</Link>}>
            <Demo label="Agent 5"><div className={at.c % 2 ? "pa" : "pb"}><img className="shot" src={SCENES.c[at.c].img} alt={SCENES.c[at.c].alt} /></div></Demo>
            <Controls k="c" label="Templates" demo={demo} />
          </Feature>
        </section>

        <section id="pipeline" className="wrap pipe">
          <h2 className="h">How the agents work together</h2>
          <p>Your upload goes through five agents, one after another. Only Agent 3 uses AI. Everything else is rule-based and repeatable.</p>
          <div className="rv pl-scroll" role="group" tabIndex={0} aria-label="Upload goes to Agents 1 to 5 in order. Agent 4 can send work back to Agent 3 up to 3 times.">
            <div className="pl">
              <div className="pline" aria-hidden="true"><span className="pd" /></div>
              <div className="pn">
                <div className="pnode"><b>Upload</b><span>Your .zip</span></div>
                <div className="pnode"><b>Agent 1</b><span>Analysis<br />17 checks</span></div>
                <div className="pnode"><b>Agent 2</b><span>Evaluate<br />score 0 to 100</span></div>
                <div className="pnode loop-end"><b>Agent 3</b><span>Improver<br />HTML, then CSS</span></div>
                <div className="pnode loop-end"><b>Agent 4</b><span>Validate<br />re-score</span></div>
                <div className="pnode"><b>Agent 5</b><span>Design<br />React site</span></div>
              </div>
              <div className="ploop-row">
                <div className="ploop" aria-hidden="true"><span className="ld" /></div>
                <span className="ploop-text">Not good enough? Try again, up to 3 times</span>
              </div>
            </div>
          </div>
        </section>

        <section id="faq" className="wrap faq">
          <div className="win"><h3 className="h">Is my site changed?</h3><p>No. Fixes happen on a copy. Your original stays as uploaded.</p></div>
          <div className="win"><h3 className="h">What do I get?</h3><p>A fixed copy of your site, before and after scores, and a React site (.zip) with its source and built files.</p></div>
        </section>
      </main>
    </div>
  );
}
