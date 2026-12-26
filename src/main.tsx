// src/main.tsx
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ShotsProvider } from "./context/ShotsContext";
import { ProfileProvider } from "./context/ProfileContext";
import { StorageHealthProvider } from "./context/StorageHealthContext";
import { clearStaleOverlayEntry } from "./hooks/useBackToClose";
import { askToKeepData } from "./utils/keepData";
import { followPhoneTextSize } from "./utils/phoneTextSize";
import { holdSafeTop } from "./utils/safeTop";
import "./styles.css";

// Before anything can mount an overlay: a reload (or a mobile browser restoring
// a discarded tab) while a dialog was open leaves its history marker behind,
// where it would quietly eat the user's next Back press.
clearStaleOverlayEntry();
// Closing a dialog steps back over its history entry, and the browser would then
// put the page back where it was scrolled before. That undid a link inside a
// sheet that closes it and goes to a part of Settings. Nothing here needs the
// browser's version: every launch opens on Home, at the top.
window.history.scrollRestoration = "manual";

void askToKeepData();
holdSafeTop();
followPhoneTextSize();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      {/* Outside the stores: they report their write results into it. */}
      <StorageHealthProvider>
        <ShotsProvider>
          <ProfileProvider>
            <App />
          </ProfileProvider>
        </ShotsProvider>
      </StorageHealthProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
