import { Routes, Route, Navigate } from "react-router-dom";
import Landing from "./pages/Landing.jsx";
import AppLayout from "./pages/AppLayout.jsx";
import NewJob from "./pages/NewJob.jsx";
import JobView from "./pages/JobView.jsx";
import Settings from "./pages/Settings.jsx";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/app" element={<AppLayout />}>
        <Route index element={<NewJob />} />
        <Route path="settings" element={<Settings />} />
        <Route path=":id" element={<JobView />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
