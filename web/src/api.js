// Thin wrapper over the job API (proxied by Vite: /api -> http://localhost:3001).
async function parse(res) {
  let body = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) {
    const err = new Error(body?.error || `Request failed (${res.status})`);
    err.status = res.status;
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

export const listJobs = (signal) => request("/api/jobs", { signal });
export const getJob = (id, signal) => request(`/api/jobs/${id}`, { signal });
const zipForm = (file, entry) => {
  const fd = new FormData();
  fd.append("file", file);
  if (entry) fd.append("entry", entry);
  return fd;
};
export function createJob(file, entry, template) {
  const fd = zipForm(file, entry);
  fd.append("template", template);
  return request("/api/jobs", { method: "POST", body: fd });
}
export const createPreview = (file, entry, signal) => request("/api/previews", { method: "POST", body: zipForm(file, entry), signal });
export const getPreview = (id, signal) => request(`/api/previews/${id}`, { signal });
export const themePreviewUrl = (id, template) => `/api/previews/${id}/${template}/index.html`;
export const rebuildJob = (id, template) => request(`/api/jobs/${id}/rebuild`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ template }) });
export const previewUrl = (id, name) => `/api/jobs/${id}/preview/${name}`;
export const downloadUrl = (id, what) => `/api/jobs/${id}/download/${what}`;
export const getSettings = (signal) => request("/api/settings", { signal });
export const deleteAllJobs = () => request("/api/jobs", { method: "DELETE" });
