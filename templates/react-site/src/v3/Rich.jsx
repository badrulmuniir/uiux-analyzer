// The extractor's HTML strings as React elements, never as innerHTML. DOMParser reads the string into a document
// that runs nothing; only the tags and attributes listed here are made again. Any other tag keeps its text.
import { createElement, Fragment, useMemo } from 'react';
import { safeUrl } from './url.js';

const ALLOWED = new Set(['a', 'abbr', 'b', 'blockquote', 'br', 'caption', 'cite', 'code', 'dd', 'dl', 'dt', 'em', 'figcaption', 'figure', 'footer',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'i', 'img', 'li', 'mark', 'ol', 'p', 'pre', 'small', 'strong', 'sub', 'sup', 'table', 'tbody', 'td',
  'tfoot', 'th', 'thead', 'time', 'tr', 'u', 'ul']);
// code and embeds, not text of the page: their content is left out too
const NOT_TEXT = new Set(['script', 'style', 'template', 'noscript', 'iframe', 'object', 'embed', 'video', 'audio', 'canvas', 'svg', 'math', 'head', 'title']);
const NO_SPACE = new Set(['table', 'thead', 'tbody', 'tfoot', 'tr', 'ul', 'ol', 'dl']); // React allows no loose spaces here

function attributes(el, name) {
  const out = {};
  if (el.getAttribute('id')) out.id = el.getAttribute('id');
  if (name === 'td' || name === 'th') {
    for (const [from, to] of [['colspan', 'colSpan'], ['rowspan', 'rowSpan']]) if (Number(el.getAttribute(from)) > 1) out[to] = Number(el.getAttribute(from));
    if (['row', 'col', 'rowgroup', 'colgroup'].includes(el.getAttribute('scope'))) out.scope = el.getAttribute('scope');
  }
  return out;
}

function convert(node, key) {
  if (node.nodeType === 3) return NO_SPACE.has(node.parentNode?.nodeName.toLowerCase()) && !node.textContent.trim() ? null : node.textContent;
  if (node.nodeType !== 1) return null;
  const name = node.nodeName.toLowerCase();
  if (NOT_TEXT.has(name)) return null;
  if (name === 'br') return createElement('br', { key });
  if (name === 'img') {
    const src = safeUrl(node.getAttribute('src'), { image: true });
    const size = Object.fromEntries(['width', 'height'].filter((a) => Number(node.getAttribute(a)) > 0).map((a) => [a, Number(node.getAttribute(a))]));
    return src ? createElement('img', { key, src, alt: node.getAttribute('alt') || '', ...size }) : node.getAttribute('alt') || null;
  }
  const children = [...node.childNodes].map(convert);
  if (name === 'a') {
    const href = safeUrl(node.getAttribute('href'));
    return href === undefined ? createElement(Fragment, { key }, ...children) : createElement('a', { key, href, ...attributes(node, name) }, ...children);
  }
  return createElement(ALLOWED.has(name) ? name : Fragment, ALLOWED.has(name) ? { key, ...attributes(node, name) } : { key }, ...children);
}

export default function Rich({ html }) {
  return useMemo(() => [...new DOMParser().parseFromString(String(html || ''), 'text/html').body.childNodes].map(convert), [html]);
}
