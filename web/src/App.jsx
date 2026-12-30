import { Routes, Route, Navigate } from "react-router-dom";
import Landing from "./pages/Landing.jsx";
import AppLayout from "./pages/AppLayout.jsx";
import NewJob from "./pages/NewJob.jsx";
import JobView from "./pages/JobView.jsx";
import TemplatePage from "./pages/TemplatePage.jsx";
import Settings from "./pages/Settings.jsx";
import Login from "./pages/Login.jsx";
import Admin from "./pages/Admin.jsx";
import RequireSignIn from "./RequireSignIn.jsx";
import DevKit from "./pages/DevKit.jsx";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/admin/:view?" element={<RequireSignIn><Admin /></RequireSignIn>} />
      <Route path="/app" element={<RequireSignIn><AppLayout /></RequireSignIn>}>
        <Route index element={<NewJob />} />
        <Route path="settings" element={<Settings />} />
      </Route>
      <Route path="/app/:id" element={<RequireSignIn><JobView /></RequireSignIn>} />
      <Route path="/app/:id/template" element={<RequireSignIn><TemplatePage /></RequireSignIn>} />
      {import.meta.env.DEV && <Route path="/dev-kit" element={<DevKit />} />}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
