import React from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import './look.js'; // fonts (bundled, works offline) and styles of the chosen template
import content from './content.json';
import Page from './Page.jsx';

const node = document.getElementById('root');
const page = <Page content={content} />;
// a built site has the page in its HTML already (prerender.mjs); `npm run dev` starts from an empty one
if (node.firstElementChild) hydrateRoot(node, page);
else createRoot(node).render(page);
