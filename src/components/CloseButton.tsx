// The X that closes a full-screen sheet: the log form, "See this shot" and the
// install steps.

import React from "react";

export const CloseButton: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  // Always "Close", for an edit too. Closing keeps what was typed and brings it
  // back next time, so "Cancel" would be wrong.
  <button
    type="button"
    className="sheet-close"
    onClick={onClick}
    aria-label="Close"
  >
    {/* Drawn, not a typed ✕: each phone's font has its own size for that. */}
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M5.5 5.5l13 13M18.5 5.5l-13 13" />
    </svg>
  </button>
);
