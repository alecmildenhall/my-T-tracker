// src/components/UpdateBar.tsx
//
// A slim bar across the top of every tab when a new version is ready. The app
// never moves onto one by itself: people choose when (Alec, 2026-12-24).
// No ✕: it goes once you update, and closing the app for good updates it too.
import React, { useEffect, useRef, useState } from "react";
import { Modal } from "./Modal";

/** What a reload would throw away, in the words of the question about it. */
export interface Unsaved {
  title: string;
  text: string;
  /** The way back to it. */
  keep: string;
  onKeep: (opener: HTMLElement | null) => void;
}

/** Whether to make room for the bar. That moves the page down, so not under
 *  someone who has scrolled: it waits until they are back at the top. */
function useRoomAtTop(ready: boolean): boolean {
  const [made, setMade] = useState(false);
  useEffect(() => {
    if (!ready || made) return;
    // Below 0 while an iPhone's page bounces.
    const look = () => {
      if (window.scrollY <= 0) setMade(true);
    };
    look();
    window.addEventListener("scroll", look, { passive: true });
    return () => window.removeEventListener("scroll", look);
  }, [ready, made]);
  return ready && made;
}

export const UpdateBar: React.FC<{
  ready: boolean;
  updating: boolean;
  unsaved: Unsaved | null;
  /** Whether the question about it is open. */
  asking: boolean;
  onAsk: (asking: boolean) => void;
  onUpdate: () => void;
}> = ({ ready, updating, unsaved, asking, onAsk, onUpdate }) => {
  const shown = useRoomAtTop(ready);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);

  const press = () => {
    if (updating) return;
    // Tapping a button on an iPhone leaves the field focused, and some fields
    // save when you leave them.
    const field = document.activeElement;
    if (field instanceof HTMLElement && field.matches("input, textarea, select"))
      field.blur();
    if (unsaved) onAsk(true);
    else onUpdate();
  };

  return (
    <>
      <div className={`update-bar${shown ? " update-bar--shown" : ""}`}>
        <div className="update-bar__clip">
          <div className="update-bar__row">
            {/* Always here, because a live region announces a change to it and
                not what it first held. */}
            <p role="status" className="update-bar__text">
              {shown ? "An update is ready" : ""}
            </p>
            {shown && (
              <button
                ref={buttonRef}
                type="button"
                className="secondary-button update-bar__go"
                // Not `disabled`, which would drop focus from it.
                aria-disabled={updating || undefined}
                onClick={press}
              >
                {updating ? "Updating…" : "Update now"}
              </button>
            )}
          </div>
        </div>
      </div>
      {asking && unsaved && (
        <Modal
          labelledBy="update-unsaved-title"
          onClose={() => onAsk(false)}
          initialFocusRef={keepRef}
          fallbackFocusRef={buttonRef}
        >
          <h3 id="update-unsaved-title">{unsaved.title}</h3>
          <p className="dialog-text">{unsaved.text}</p>
          <div className="dialog-actions">
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                onAsk(false);
                onUpdate();
              }}
            >
              Update anyway
            </button>
            <button
              ref={keepRef}
              type="button"
              className="primary-button"
              onClick={() => {
                onAsk(false);
                unsaved.onKeep(buttonRef.current);
              }}
            >
              {unsaved.keep}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
};
