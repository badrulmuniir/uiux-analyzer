import { Link } from "react-router-dom";
import Logo from "./Logo.jsx";
import Wordmark from "./Wordmark.jsx";
import PauseMotion from "./PauseMotion.jsx";

// Logo, wordmark, then whatever the page adds; "Pause motion" is always last.
export default function Header({ home = "/app", children, end }) {
  return (
    <header className="app-head">
      <Link to={home} className="app-head-home" aria-label="ArcWise home">
        <Logo small size={42} style={{ margin: -6 }} />
        <Wordmark />
      </Link>
      {children}
      <div className="app-head-end">{end}<PauseMotion /></div>
    </header>
  );
}
