import Dialog, { type DialogProps } from "@mui/material/Dialog";
import { useEffect, useRef } from "react";

/*
 * Browser/Android "back" closes the topmost open dialog instead of leaving the app.
 *
 * While at least one dialog is open, one extra history entry sits on top of the page's entry. "Back" pops it:
 * the topmost dialog is closed (like pressing Escape), and if other dialogs are still open the entry is pushed
 * again for the next "back". When the last dialog closes some other way (button, Escape, backdrop), the entry is
 * removed with history.back(). That check waits for a microtask so that one dialog replacing another in the same
 * render (details → edit form) keeps the entry instead of popping and pushing it.
 */

type Close = () => void;

const openDialogs: Close[] = [];
let entryPushed = false;
let ignoreNextPop = false;
let syncScheduled = false;

function sync() {
  if (syncScheduled) return;
  syncScheduled = true;
  queueMicrotask(() => {
    syncScheduled = false;
    if (openDialogs.length > 0 && !entryPushed) {
      history.pushState({ ...(history.state as object | null), dialog: true }, "");
      entryPushed = true;
    } else if (openDialogs.length === 0 && entryPushed) {
      entryPushed = false;
      ignoreNextPop = true;
      history.back();
    }
  });
}

if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    if (ignoreNextPop) {
      ignoreNextPop = false;
      return;
    }
    if (!entryPushed) return;
    entryPushed = false;
    openDialogs.at(-1)?.();
    // If closing did not remove the dialog (or more remain open), sync re-pushes the entry.
    sync();
  });
}

/** Registers an open dialog with the back-button handling; `onClose` is read fresh on every call. */
function useCloseOnBack(open: boolean, onClose: Close | undefined) {
  const latest = useRef(onClose);
  latest.current = onClose;
  const closable = open && onClose !== undefined;
  useEffect(() => {
    if (!closable) return;
    const close: Close = () => latest.current?.();
    openDialogs.push(close);
    sync();
    return () => {
      openDialogs.splice(openDialogs.indexOf(close), 1);
      sync();
    };
  }, [closable]);
}

/** MUI Dialog that also closes on the browser's back button (see above). Use it instead of `@mui/material/Dialog`. */
export default function AppDialog(props: DialogProps) {
  const { open, onClose } = props;
  useCloseOnBack(open, onClose ? () => onClose({}, "escapeKeyDown") : undefined);
  return <Dialog {...props} />;
}
