import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/dm-sans/opsz.css'; // Sidebar template (bundled, works offline)
import './index.css';
import content from './content.json';
import App from './App.jsx';
createRoot(document.getElementById('root')).render(<App content={content} />);
