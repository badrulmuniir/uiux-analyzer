import { useEffect, useRef, useState } from "react";
import { adminAddColours, adminChoices, adminRemoveColours, adminSetChoice } from "../api.js";
import { useList } from "../useList.js";
import { FONT_SETS } from "../../../shared/design.mjs";

// The Templates and "Colours and fonts" views of the Admin area (design/arcwise-v3/source/Admin.dc.html).
function Switch({ item, onToggle }) {
  return (
    <div className="adm-show">
      <span className="muted" aria-hidden="true">{item.shown ? "Shown" : "Hidden"}</span>
      <button type="button" className="adm-sw" role="switch" aria-checked={item.shown} aria-label={`Show ${item.name} to users`} onClick={onToggle}><span /></button>
    </div>
  );
}

const Head = ({ title, text }) => (
  <div className="adm-head"><div><h1 className="h" tabIndex={-1}>{title}</h1><p className="muted">{text}</p></div></div>
);

const State = ({ rows, error }) => (
  <>
    {error && <p className="err" role="alert">{error}</p>}
    {rows === null && !error && <p role="status">Loading…</p>}
  </>
);

// The button that opened a form gets the focus back when the form goes.
function useReturnFocus(open) {
  const from = useRef(null);
  useEffect(() => { if (!open && from.current) { from.current.focus(); from.current = null; } }, [open]);
  return () => { from.current = document.activeElement; };
}

function TemplateForm({ template, onCancel, onSave }) {
  const [name, setName] = useState(template.name);
  const [description, setDescription] = useState(template.description);
  const [error, setError] = useState("");
  async function save(e) {
    e.preventDefault();
    try { await onSave({ name, description }); }
    catch (x) { setError(x.message); }
  }
  return (
    <form className="adm-form" aria-label={`Edit ${template.name}`} onSubmit={save} onKeyDown={(e) => e.key === "Escape" && onCancel()} noValidate>
      <div className="adm-fields">
        <label>Name<input className="adm-in" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoFocus /></label>
        <label>Short description<input className="adm-in" value={description} maxLength={80} onChange={(e) => setDescription(e.target.value)} /></label>
      </div>
      <div className="adm-form-b">
        <span className="err" role="alert">{error}</span>
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button type="submit" className="pinkb">Save changes</button>
      </div>
    </form>
  );
}

export function Templates({ change, say }) {
  const { rows, error, reload } = useList(adminChoices);
  const [editing, setEditing] = useState(null);
  const remember = useReturnFocus(editing);
  return (
    <>
      <Head title="Templates" text="The layouts users pick before Agent 5 builds their site. Keep at least one shown." />
      <State rows={rows} error={error} />
      <ul className="adm-list">
        {rows?.templates.map((t) => (
          <li key={t.key} className="adm-item">
            <div className={`adm-thumb ${t.key}`} aria-hidden="true"><i /><i /></div>
            <div className="adm-what"><strong>{t.name}</strong><span>{t.description}</span><span className="muted">{t.long}</span></div>
            <Switch item={t} onToggle={() => change(() => adminSetChoice("template", t.key, { shown: !t.shown }), `${t.name} is now ${t.shown ? "hidden" : "shown"}.`, reload)} />
            <button type="button" className="btn btn-sm" aria-label={`Edit ${t.name}`} aria-expanded={editing === t.key} onClick={() => { remember(); setEditing(t.key); }}>Edit</button>
            {editing === t.key && (
              <TemplateForm template={t} onCancel={() => setEditing(null)} onSave={async (body) => {
                await adminSetChoice("template", t.key, body);
                await reload();
                setEditing(null);
                say(`Saved ${body.name.trim()}.`);
              }} />
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

const COLOUR_FIELDS = [["primary", "Main colour"], ["secondary", "Soft background"], ["third", "Accent"]];

function ColourForm({ onCancel, onSave }) {
  const [set, setSet] = useState({ name: "", primary: "#2B2D42", secondary: "#EDF2F4", third: "#D90429" });
  const [error, setError] = useState("");
  const update = (field, value) => { setSet((s) => ({ ...s, [field]: value })); setError(""); };
  async function save(e) {
    e.preventDefault();
    try { await onSave(set); }
    catch (x) { setError(x.message); }
  }
  return (
    <form className="adm-form adm-item" aria-label="Add a colour set" onSubmit={save} onKeyDown={(e) => e.key === "Escape" && onCancel()} noValidate>
      <div className="adm-fields"><label>Name<input className="adm-in" value={set.name} maxLength={40} onChange={(e) => update("name", e.target.value)} autoFocus /></label></div>
      <div className="adm-picks">
        {COLOUR_FIELDS.map(([field, label]) => (
          <label key={field}>{label}
            <span><input type="color" value={set[field]} onChange={(e) => update(field, e.target.value.toUpperCase())} />{set[field]}</span>
          </label>
        ))}
      </div>
      <div className="adm-form-b">
        <span className="err" role="alert">{error}</span>
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button type="submit" className="pinkb">Save colour set</button>
      </div>
    </form>
  );
}

export function Looks({ ask, act, change, say }) {
  const { rows, error, reload } = useList(adminChoices);
  const [adding, setAdding] = useState(false);
  const remember = useReturnFocus(adding);
  const toggle = (kind, item) => change(() => adminSetChoice(kind, item.key, { shown: !item.shown }), `${item.name} is now ${item.shown ? "hidden" : "shown"}.`, reload);
  const remove = (c) => ask({ title: `Remove ${c.name}?`, text: "Users can no longer pick it. Sites already built keep their look.", back: "Cancel", ok: "Remove" },
    () => act(() => adminRemoveColours(c.key), "Colour set removed.", reload));

  return (
    <>
      <Head title="Colours and fonts" text="Choose which colour sets and fonts users can pick in Agent 5. Keep at least one of each shown." />
      <State rows={rows} error={error} />
      {rows && (
        <>
          <div className="adm-sub">
            <h2 className="h">Colour sets</h2>
            <button type="button" className="btn btn-sm" aria-expanded={adding} onClick={() => { remember(); setAdding(true); }}>Add colour set</button>
          </div>
          {adding && (
            <ColourForm onCancel={() => setAdding(false)} onSave={async (set) => {
              await adminAddColours(set);
              await reload();
              setAdding(false);
              say(`Saved ${set.name.trim()}.`);
            }} />
          )}
          <ul className="adm-list">
            {rows.colours.map((c) => (
              <li key={c.key} className="adm-item">
                <div className="adm-rounds" aria-hidden="true">{[c.primary, c.secondary, c.third].map((v, i) => <i key={i} style={{ background: v }} />)}</div>
                <div className="adm-what"><strong>{c.name}</strong><span className="muted">{[c.primary, c.secondary, c.third].join("  ")}</span></div>
                <Switch item={c} onToggle={() => toggle("colours", c)} />
                <button type="button" className="btn btn-sm adm-red" aria-label={`Remove ${c.name}`} onClick={() => remove(c)}>Remove</button>
              </li>
            ))}
          </ul>
          <div className="adm-sub"><h2 className="h">Fonts</h2></div>
          <ul className="adm-list">
            {rows.fonts.map((f) => {
              const set = FONT_SETS[f.key];
              return (
                <li key={f.key} className="adm-item">
                  <div className="adm-sample" aria-hidden="true" style={{ fontFamily: `'${set.heading.family}'`, fontWeight: set.hw, fontStretch: set.w }}>Crumb</div>
                  <div className="adm-what"><strong>{f.name}</strong><span className="muted">{f.description}. {set.heading.family}</span></div>
                  <Switch item={f} onToggle={() => toggle("font", f)} />
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}
