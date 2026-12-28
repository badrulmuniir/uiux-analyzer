import React, { Component } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import './look.js'; // fonts (bundled, works offline) and styles of the chosen template
import content from './content.json';
import Page from './Page.jsx';

const node = document.getElementById('root');
const served = [...node.childNodes].map((n) => n.cloneNode(true)); // the pre-rendered page, as it came

// React empties the page when rendering it fails: the pre-rendered page is put back.
class Keep extends Component {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidCatch() {
    node.replaceChildren(...served);
    document.documentElement.setAttribute('data-plain', '');
    node.setAttribute('data-ready', '');
  }

  render() { return this.state.failed ? null : this.props.children; }
}

const page = <Keep><Page content={content} /></Keep>;
node.setAttribute('data-started', '');
document.documentElement.removeAttribute('data-plain'); // React came late: the page is measured as usual
// a built site has the page in its HTML already (prerender.mjs); `npm run dev` starts from an empty one
if (node.firstElementChild) hydrateRoot(node, page);
else createRoot(node).render(page);
