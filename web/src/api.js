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
export const signOut = () => request("/auth/logout", { method: "POST" });
export const listJobs = (signal) => request("/api/jobs", { signal });
export const getJob = (id, signal) => request(`/api/jobs/${id}`, { signal });
const zipForm = (file, entry) => {
  const fd = new FormData();
  fd.append("file", file);
  if (entry) fd.append("entry", entry);
  return fd;
};
// Pick theme: upload without analysing, watch the previews being built, then start.
export async function createDraft(file, entry) {
  try { return await request("/api/drafts", { method: "POST", body: zipForm(file, entry) }); }
  catch (e) {
    if (e.status === 404) e.message = "The server is running an older version. Restart it, then try again.";
    throw e;
  }
}
const json = (body) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
export const getPreviews = (id, signal) => request(`/api/jobs/${id}/previews`, { signal });
export const retryPreviews = (id) => request(`/api/jobs/${id}/previews`, { method: "POST" });
export const themePreviewUrl = (id, template) => `/api/jobs/${id}/preview/${template}/`;
export const startJob = (id, choice) => request(`/api/jobs/${id}/start`, json(choice)); // { template, colours, font }
export const deleteDraft = (id) => request(`/api/jobs/${id}`, { method: "DELETE" });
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
