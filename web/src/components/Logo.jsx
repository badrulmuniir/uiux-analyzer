import { useMemo } from "react";
import template from "../assets/logo-template.html?raw"; // a copy of the design's template: do not edit
import { useMotion } from "../motion.jsx";
import { useTheme } from "../theme.jsx";

// The placeholders as arcDoc() in design/arcwise-v3/source/Flow.dc.html fills them, every occurrence (as in the
// renders in design/arcwise-v3/reference/), then two run-time switches:
// "still" takes the place of the template's own reduced-motion test, and a hidden page draws nothing.
export function logoDoc(n, light, small, still) {
  return template
    .replaceAll("__N__", String(n)).replaceAll("__L__", String(light)).replaceAll("__S__", small ? "1.3" : "1").replaceAll("__W__", small ? "5" : "3")
    .replaceAll("__A__", light ? "#5B73D6" : "#5D74C9").replaceAll("__B__", light ? "#24357F" : "#AFC0FF")
    .replaceAll("__F__", light ? "none" : small ? "drop-shadow(0 0 1.5px #7F9CFF)" : "drop-shadow(0 0 3px #7F9CFF) drop-shadow(0 0 10px rgba(70,100,255,.5))")
    .replace("var RM=matchMedia('(prefers-reduced-motion: reduce)').matches;", `var RM=${still};`)
    .replace("last=now;clk+=dt;", "last=now;if(document.hidden){requestAnimationFrame(f);return}clk+=dt;");
}

// n: 0 = the loop, 1 to 5 = running with n agents lit. light: defaults to the theme (the running overlay passes false).
export default function Logo({ n = 0, size = 42, small = false, light, className = "", style }) {
  const { on } = useMotion();
  const { resolved } = useTheme();
  const isLight = light ?? resolved === "light";
  const doc = useMemo(() => logoDoc(n, isLight, small, !on), [n, isLight, small, on]);
  // a new document gets a new frame, so the browser's history gets no entry for it
  return <iframe key={`${n}-${isLight}-${small}-${on}`} className={`logo-frame ${className}`} srcDoc={doc} title="ArcWise logo animation" tabIndex={-1} aria-hidden="true" style={{ width: size, height: size, ...style }} />;
}
