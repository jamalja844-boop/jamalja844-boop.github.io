import React from "react";
import { createRoot } from "react-dom/client";
import "./common/style.css";
import "./work.css";
import { App } from "./App";
import { ToastProvider } from "./common/ui";

const saved = localStorage.getItem("clean_theme");
document.documentElement.dataset.theme = saved || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
createRoot(document.getElementById("root")!).render(<React.StrictMode><ToastProvider><App /></ToastProvider></React.StrictMode>);
