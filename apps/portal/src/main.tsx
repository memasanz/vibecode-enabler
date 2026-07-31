import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App.js";
import { EmbeddedPreview } from "./EmbeddedPreview.js";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Portal root element was not found.");

const embedded = new URLSearchParams(window.location.search).has("embedded-preview");

createRoot(root).render(
  <StrictMode>
    {embedded ? <EmbeddedPreview /> : <App />}
  </StrictMode>,
);
