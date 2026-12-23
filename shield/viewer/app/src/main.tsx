import "@fontsource/atkinson-hyperlegible-mono/400.css";
import "@fontsource/atkinson-hyperlegible-next/400.css";
import "@fontsource/atkinson-hyperlegible-next/600.css";
import "@fontsource/atkinson-hyperlegible-next/700.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/document.css";
import "./styles/feature.css";
// Last, so that it wins over the rest.
import "./styles/print.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { takeOverScrolling } from "./shell/scrollMemory";

takeOverScrolling();
createRoot(document.querySelector("[data-app]")!).render(<StrictMode><App /></StrictMode>);
