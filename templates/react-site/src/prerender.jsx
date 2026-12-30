// The page as HTML, made at build time by the same components from the same content.json (see prerender.mjs).
import React from 'react';
import { renderToString } from 'react-dom/server';
import { parse, serialize } from 'parse5';
import content from './content.json';
import Page from './Page.jsx';

// The templates read the content's HTML strings with DOMParser, which Node does not have. parse5 follows the same
// parsing rules as the browser; this gives the few properties the templates use.
function node(n, parent) {
  const type = n.nodeName === '#text' ? 3 : n.tagName ? 1 : 8;
  return {
    nodeType: type,
    nodeName: type === 1 ? n.tagName.toUpperCase() : n.nodeName,
    parentNode: parent,
    get childNodes() { return (n.childNodes || []).map((child) => node(child, this)); },
    get textContent() { return type === 3 ? n.value : type === 1 ? this.childNodes.map((c) => (c.nodeType === 8 ? '' : c.textContent)).join('') : ''; },
    get innerHTML() { return serialize(n, { scriptingEnabled: false }); },
    getAttribute: (name) => n.attrs?.find((a) => a.name === name)?.value ?? null,
  };
}
globalThis.DOMParser = class {
  parseFromString(html) {
    const root = parse(html, { scriptingEnabled: false }).childNodes.find((n) => n.tagName === 'html');
    return { body: node(root.childNodes.find((n) => n.tagName === 'body'), null) };
  }
};
// what the two templates that look at the screen see before there is one (the same as the browser's first pass)
export const render = () => ({ html: renderToString(<Page content={content} />), site: content.site || {} });
