// What the user can pick (GET /api/choices): an admin can hide, rename and add. BUILT_IN is what there is with no
// changes, and what the pages show if the list cannot be read (the server refuses what is not offered).
import { useEffect, useState } from "react";
import { getChoices } from "./api.js";
import { THEMES, themeName } from "./util.js";
import { COLOUR_SETS, TEMPLATES } from "../../shared/design.mjs";

const named = (names, sets) => Object.entries(names).map(([key, v]) => ({ key, ...v, ...sets?.[key] }));
export const BUILT_IN = {
  templates: Object.entries(THEMES).map(([key, t]) => ({ key, name: t.name, description: t.subtitle, colours: TEMPLATES[key].colours, font: TEMPLATES[key].font })),
  colours: named({ moonlight: { name: "Moonlight" }, garden: { name: "Garden" }, fiesta: { name: "Fiesta" } }, COLOUR_SETS),
  fonts: named({ strong: { name: "Strong", description: "Wide and heavy" }, friendly: { name: "Friendly", description: "Soft and rounded" }, classic: { name: "Classic", description: "Like a book" } }),
};
export const loadChoices = async (signal) => {
  try { return await getChoices(signal); }
  catch (e) {
    if (e.name === "AbortError") throw e;
    return BUILT_IN;
  }
};
export function useChoices() {
  const [choices, setChoices] = useState(BUILT_IN);
  useEffect(() => {
    const ctl = new AbortController();
    loadChoices(ctl.signal).then(setChoices).catch(() => {});
    return () => ctl.abort();
  }, []);
  return choices;
}
// the name of the template a job was built with: the admin's, if it was renamed when the job was made
export const jobTemplateName = (meta, template) => meta.templateName || themeName(template);
// the colour set and font a template starts with: its suggested ones, or the first offered if those are not
export function startLook(choices, template) {
  const has = (list, key) => (list.some((c) => c.key === key) ? key : list[0].key);
  return { colours: has(choices.colours, TEMPLATES[template].colours), font: has(choices.fonts, TEMPLATES[template].font) };
}
