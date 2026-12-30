// Thin wrapper over the job API (proxied by Vite: /api -> http://localhost:3001).
export const SIGNED_OUT = "arcwise:signed-out";
async function parse(res) {
  let body = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) {
    const err = new Error(body?.error || `Request failed (${res.status})`);
    err.status = res.status;
    if (res.status === 401) window.dispatchEvent(new Event(SIGNED_OUT)); // the session ended
    throw err;
  }
  return body;
}

const NETWORK = "Could not reach the server. Is it running on port 3001?";
async function request(url, opts) {
  let res;
  try { res = await fetch(url, opts); }
  catch (e) {
    if (e.name === "AbortError") throw e;
    const err = new Error(NETWORK);
    err.network = true;
    throw err;
  }
  return parse(res);
}

export const getMe = (signal) => request("/api/me", { signal });
export const adminJobs = (signal) => request("/api/admin/jobs", { signal });
export const adminCancelJob = (id) => request(`/api/admin/jobs/${id}/cancel`, { method: "POST" });
export const adminDeleteJob = (id) => request(`/api/admin/jobs/${id}`, { method: "DELETE" });
export const getChoices = (signal) => request("/api/choices", { signal });
export const adminChoices = (signal) => request("/api/admin/choices", { signal });
export const adminAddColours = (set) => request("/api/admin/choices/colours", json(set));
export const adminSetChoice = (kind, key, body) => request(`/api/admin/choices/${kind}/${key}`, json(body));
export const adminRemoveColours = (key) => request(`/api/admin/choices/colours/${key}`, { method: "DELETE" });
export const adminUsers = (signal) => request("/api/admin/users", { signal });
export const adminBlock = (id) => request(`/api/admin/users/${id}/block`, { method: "POST" });
export const adminUnblock = (id) => request(`/api/admin/users/${id}/unblock`, { method: "POST" });
export const signOut = () => request("/auth/logout", { method: "POST" });
export const listJobs = (signal) => request("/api/jobs", { signal });
export const getJob = (id, signal) => request(`/api/jobs/${id}`, { signal });
const zipForm = (file, entry) => {
  const fd = new FormData();
  fd.append("file", file);
  if (entry) fd.append("entry", entry);
  return fd;
};
// Upload a site and start Agent 1; after it the job waits for the next step.
export function createJob(file, entry) {
  const fd = zipForm(file, entry);
  fd.append("mode", "steps");
  return request("/api/jobs", { method: "POST", body: fd });
}
const json = (body) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
export const getPreviews = (id, signal) => request(`/api/jobs/${id}/previews`, { signal });
export const retryPreviews = (id) => request(`/api/jobs/${id}/previews`, { method: "POST" });
export const themePreviewUrl = (id, template) => `/api/jobs/${id}/preview/${template}/`;
export const rebuildJob = (id, template) => request(`/api/jobs/${id}/rebuild`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ template }) });
export const previewUrl = (id, name) => `/api/jobs/${id}/preview/${name}`;
export const downloadUrl = (id, what) => `/api/jobs/${id}/download/${what}`;
export const getSettings = (signal) => request("/api/settings", { signal });
export const deleteAllJobs = () => request("/api/jobs", { method: "DELETE" });
// Step by step: each call starts one agent; the job then runs and waits again.
export const nextAgent = (id, agent, choice) => request(`/api/jobs/${id}/next`, json({ agent, ...choice }));
export const rerunJob = (id) => request(`/api/jobs/${id}/rerun`, { method: "POST" });
export const finishJob = (id) => request(`/api/jobs/${id}/finish`, { method: "POST" });
export const retryAgent = (id) => request(`/api/jobs/${id}/retry`, { method: "POST" });
