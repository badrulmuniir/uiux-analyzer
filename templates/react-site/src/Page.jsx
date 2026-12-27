import React, { useLayoutEffect } from 'react';
import App from './App.jsx';

// The one tree that is pre-rendered at build time and hydrated in the browser.
export default function Page({ content }) {
  // index.html keeps the pre-rendered page hidden (only when scripting is on) until the script has taken it over
  useLayoutEffect(() => { document.getElementById('root').setAttribute('data-ready', ''); }, []);
  return <App content={content} />;
}
