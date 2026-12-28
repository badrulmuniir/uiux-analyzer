import React from 'react';
import Floatbar from './v3/Floatbar.jsx';
import Sidebar from './v3/Sidebar.jsx';
import BigName from './v3/BigName.jsx';

// The build writes content.site.template as one of these keys (old names are mapped in shared/design.mjs).
const TEMPLATES = { floatbar: Floatbar, sidebar: Sidebar, bigname: BigName };

export default function App({ content }) {
  const Template = TEMPLATES[content.site?.template] || Floatbar;
  return <Template content={content} />;
}
