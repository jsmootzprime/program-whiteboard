// Tell Excalidraw to load its fonts from this site (./fonts/...) instead of a CDN. Must run before Excalidraw loads.
import "./assetpath.js";
import React from "react";
import { createRoot } from "react-dom/client";
import "@excalidraw/excalidraw/index.css";
import "./app.css";
import App from "./App.jsx";

createRoot(document.getElementById("root")).render(<App />);
