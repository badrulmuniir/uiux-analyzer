// The "Colours" card of the Pick theme step (reference/fe16). Rules and swatches: shared/colors.mjs.
import { useState } from "react";
import { DEFAULT_COLORS, PRESETS, palette, snap, swatches } from "../../../shared/colors.mjs";

const KEYS = ["primary", "secondary", "third"];
const TABS = ["1 Primary: nav bar", "2 Secondary: body", "3 Third: accent (pops)"];
const HINTS = [
  "Start here. Dark colours only, so white text on the nav bar reads well.",
  "Light colours that suit your Primary: the same colour family, or neutral.",
  "Bright colours that stand out from your Primary. Button text turns white or dark by itself.",
];
export const INITIAL_CHOICE = { mode: "site", colors: DEFAULT_COLORS, shine: false };

export default function Colours({ value, onChange }) {
  const [role, setRole] = useState(0);
  const { mode, colors, shine } = value;
  const custom = mode === "custom";
  const pal = palette(colors);
  const set = (patch) => onChange({ ...value, ...patch });
  const same = (other) => KEYS.every((k) => other[k] === colors[k]);

  return (
    <section className="card cols" aria-labelledby="col-h">
      <div className="cols-head">
        <div>
          <h2 id="col-h">Colours</h2>
          <p>{custom
            ? "Pick Primary first. Secondary and Third then show only colours that suit it. Primary is the nav bar (about 20%), Secondary the body (about 70%), Third the buttons (about 10%). Only colours that pass WCAG AA are shown."
            : "The colours come from your own page, as the previews above show. Switch to custom colours to set all three."}</p>
        </div>
        <div className="cols-mode" role="group" aria-label="Colour source">
          <button type="button" className="chipb" aria-pressed={!custom} onClick={() => set({ mode: "site" })}>From my site</button>
          <button type="button" className="chipb" aria-pressed={custom} onClick={() => set({ mode: "custom" })}>Custom colours</button>
        </div>
      </div>
      {custom && (
        <>
          <div aria-hidden="true">
            <div className="cols-bar"><div style={{ width: "20%", background: pal.nav }} /><div style={{ width: "70%", background: pal.body }} /><div style={{ width: "10%", background: pal.accent }} /></div>
            <div className="cols-legend"><span style={{ width: "20%" }}>Nav 20%</span><span style={{ width: "70%" }}>Body 70%</span><span style={{ width: "10%" }}>Accent 10%</span></div>
          </div>
          <div>
            <div id="set-l" className="cols-label">Start from a set</div>
            <div className="cols-row" role="group" aria-labelledby="set-l">
              {PRESETS.map((p) => (
                <button key={p.name} type="button" className="chipb preset" aria-pressed={same(p.colors)} onClick={() => set({ colors: p.colors })}>
                  <span aria-hidden="true" className="dots">{KEYS.map((k) => <i key={k} style={{ background: p.colors[k] }} />)}</span>{p.name}
                </button>
              ))}
            </div>
          </div>
          <div className="cols-row" role="group" aria-label="Which colour to set">
            {TABS.map((label, i) => (
              <button key={label} type="button" className="chipb tab" aria-pressed={role === i} onClick={() => setRole(i)}>
                <i aria-hidden="true" style={{ background: colors[KEYS[i]] }} />{label}
              </button>
            ))}
          </div>
          <div className="cols-row swatches" role="group" aria-label="Colour swatches">
            {swatches(role, colors.primary).map((c) => (
              <button key={c} type="button" className="sw" style={{ background: c }} aria-label={c} aria-pressed={colors[KEYS[role]] === c}
                onClick={() => set({ colors: snap({ ...colors, [KEYS[role]]: c }) })} />
            ))}
          </div>
          <p>{HINTS[role]} What you click is exactly what the site uses.</p>
          <ul className="cols-checks" aria-label="Contrast" aria-live="polite">
            {pal.checks.map(([label, r]) => <li key={label}><span>{label}</span><span>{(Math.floor(r * 10) / 10).toFixed(1)} to 1, {r >= 4.5 ? "pass" : "check"}</span></li>)}
          </ul>
          <div className="cols-row">
            <button type="button" className="btn" aria-pressed={shine} onClick={() => set({ shine: !shine })}>{shine ? "Shine: on" : "Shine: off"}</button>
            <button type="button" className="btn" onClick={() => set({ colors: DEFAULT_COLORS })}>Reset colours</button>
          </div>
        </>
      )}
    </section>
  );
}
