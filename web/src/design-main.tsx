// design.html: the design system page on its own, so it can be published as a static site (design-site.sh).
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { DesignPage } from "./design/DesignPage";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DesignPage standalone />
  </StrictMode>,
);
