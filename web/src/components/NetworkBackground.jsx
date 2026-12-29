import { useEffect, useMemo, useRef } from "react";
import dark from "../assets/network-background.html?raw"; // a copy of the design's render: do not edit
import { useMotion } from "../motion.jsx";
import { useTheme } from "../theme.jsx";

// The light version differs only in these colours and one flag (bgCss and bgJs in source/Upload.dc.html).
const LIGHT = [["#37425F", "#CFCAC0"], ["#151D36", "#FFFFFF"], ["#EEF1F8", "#0E1426"], ["#1B2544", "#F1EFEA"], ["LIGHT=false", "LIGHT=true"]];

export function networkDoc(light) {
  const doc = (light ? LIGHT.reduce((s, [from, to]) => s.replaceAll(from, to), dark) : dark)
    // the app's motion setting decides, not the frame's own reduced-motion test
    .replace('var rm=false;try{rm=window.matchMedia("(prefers-reduced-motion: reduce)").matches}catch(e){}', "var rm=false;")
    // the pointer listener on the app's window goes away with the frame
    .replace('parent.addEventListener("pointermove",pm)', 'parent.addEventListener("pointermove",pm);addEventListener("pagehide",function(){parent.removeEventListener("pointermove",pm)})');
  return doc;
}

// Behind the page content. Its own pause button and "Pause motion" are one setting. A hidden page draws nothing.
export default function NetworkBackground() {
  const { on, setOn } = useMotion();
  const { resolved } = useTheme();
  const doc = useMemo(() => networkDoc(resolved === "light"), [resolved]);
  const frame = useRef(null);
  const wanted = useRef(on);
  wanted.current = on;

  const button = () => frame.current?.contentDocument?.getElementById("b");
  const running = (b) => b.getAttribute("aria-pressed") !== "true";
  const sync = () => { const b = button(); if (b && running(b) !== wanted.current) b.click(); };
  function loaded() {
    const b = button();
    if (!b) return;
    b.addEventListener("click", () => { if (running(b) !== wanted.current) setOn(running(b)); }); // after the frame's own handler
    sync();
  }
  useEffect(sync, [on]);

  return <iframe key={resolved} ref={frame} className="net-frame" srcDoc={doc} title="Background animation with a pause button" onLoad={loaded} />;
}
