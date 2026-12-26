// A URL from the source page is used only when it cannot run code: relative, #, http(s), mailto, tel (and, for a
// picture, an embedded bitmap). Anything else (javascript:, data:, vbscript:, file:, ...) gives undefined.
export function safeUrl(url, { image = false } = {}) {
  if (typeof url !== 'string') return undefined;
  const bare = url.replace(/[\u0000-\u0020\u007f-\u009f]/g, ''); // browsers ignore these inside a scheme
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(bare)?.[1].toLowerCase();
  if (!scheme || ['http', 'https', 'mailto', 'tel'].includes(scheme)) return url;
  if (image && /^data:image\/(png|jpe?g|gif|webp|avif);/i.test(bare)) return url;
  return undefined;
}
