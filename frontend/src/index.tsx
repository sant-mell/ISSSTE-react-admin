import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { VistaPrevia } from "./components/VistaPrevia";

const container = document.getElementById("root") as HTMLElement;
const root = createRoot(container);

root.render(
  <React.StrictMode>
    <VistaPrevia />
    <App />
  </React.StrictMode>
);