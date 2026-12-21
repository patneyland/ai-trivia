import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./pages/App";
import "./index.css";
import { installTvCompat } from "./lib/tv-compat";

installTvCompat();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
