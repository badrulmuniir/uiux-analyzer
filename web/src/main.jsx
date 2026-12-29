import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import { ThemeProvider } from "./theme.jsx";
import { MotionProvider } from "./motion.jsx";
// the headings of the three font sets, bundled: the font choices on the Pick template screen are shown in them
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/bricolage-grotesque/wdth.css";
import "@fontsource-variable/roboto-serif/wdth.css";
import "./styles/tokens.css";
import "./styles.css";
import "./styles/motion.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ThemeProvider><MotionProvider><BrowserRouter>
      <App />
    </BrowserRouter></MotionProvider></ThemeProvider>
  </React.StrictMode>
);
