import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { savesData, scheduleWarmOfflineCache } from "./lib/warmCache";
import { loadPagesAhead } from "./routes";
import "@fontsource-variable/mona-sans/wdth.css";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// After the open page has had time to load and draw.
if (!savesData()) setTimeout(() => void loadPagesAhead(), 3000);

// Production only: in development the worker would serve a stale shell over hot updates.
if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // A failed registration costs offline support and nothing else.
    });
    // Saves the unopened pages for a start with no signal; only beside a worker, which reads the store.
    scheduleWarmOfflineCache();
  });
}
