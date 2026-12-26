import React from 'react';
import { createRoot } from 'react-dom/client';
import './look.js'; // fonts (bundled, works offline) and styles of the chosen template
import content from './content.json';
import App from './App.jsx';
createRoot(document.getElementById('root')).render(<App content={content} />);
