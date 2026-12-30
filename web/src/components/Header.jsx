import { Link } from "react-router-dom";
import Logo from "./Logo.jsx";
import Wordmark from "./Wordmark.jsx";

// Logo, wordmark, then whatever the page adds.
export default function Header({ home = "/app", children, end }) {
  return (
    <header className="app-head">
      <Link to={home} className="app-head-home" aria-label="ArcWise home">
        <Logo small size={42} style={{ margin: -6 }} />
        <Wordmark />
      </Link>
      {children}
      <div className="app-head-end">{end}</div>
    </header>
  );
}
