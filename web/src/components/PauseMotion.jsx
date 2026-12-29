import { useMotion } from "../motion.jsx";

export default function PauseMotion({ floating = false }) {
  const { on, setOn } = useMotion();
  return <button type="button" className={`pinkb motionb${floating ? " floating" : ""}`} aria-pressed={!on} onClick={() => setOn(!on)}>Pause motion</button>;
}
