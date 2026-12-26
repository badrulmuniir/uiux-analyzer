import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import './look.js'; // fonts (bundled, works offline) and styles of the chosen template
import content from './content.json';
import App from './App.jsx';
// rendered at once: the page and its menu are there when the browser says it has loaded
const root = createRoot(document.getElementById('root'));
flushSync(() => root.render(<App content={content} />));
