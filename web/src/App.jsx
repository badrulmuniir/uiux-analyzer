import { Routes, Route, Navigate } from "react-router-dom";
import Landing from "./pages/Landing.jsx";
import AppLayout from "./pages/AppLayout.jsx";
import NewJob from "./pages/NewJob.jsx";
import JobView from "./pages/JobView.jsx";
import Settings from "./pages/Settings.jsx";
import Login from "./pages/Login.jsx";
import RequireSignIn from "./RequireSignIn.jsx";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/app" element={<RequireSignIn><AppLayout /></RequireSignIn>}>
        <Route index element={<NewJob />} />
        <Route path="settings" element={<Settings />} />
        <Route path=":id" element={<JobView />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
