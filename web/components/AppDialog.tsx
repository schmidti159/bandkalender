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
 *
 * A dialog may give that entry an address (`historyUrl`, e.g. the direct link of the event it shows): the entry
 * shows the address of the topmost open dialog that has one, otherwise the page's own. The page's entry is never
 * changed, so closing the dialog (also with "back") brings the page's address back.
 */

type Close = () => void;
interface OpenDialog {
  close: Close;
  url: string | undefined;
}

const openDialogs: OpenDialog[] = [];
let entryPushed = false;
let pageUrl = "";
let ignoreNextPop = false;
let syncScheduled = false;

function wantedUrl(): string {
  return openDialogs.findLast((d) => d.url !== undefined)?.url ?? pageUrl;
}

function sync() {
  if (syncScheduled) return;
  syncScheduled = true;
  queueMicrotask(() => {
    syncScheduled = false;
    if (openDialogs.length > 0 && !entryPushed) {
      pageUrl = window.location.href;
      history.pushState({ ...(history.state as object | null), dialog: true }, "", wantedUrl());
      entryPushed = true;
    } else if (openDialogs.length === 0 && entryPushed) {
      entryPushed = false;
      ignoreNextPop = true;
      history.back();
    } else if (entryPushed && window.location.href !== new URL(wantedUrl(), window.location.href).href) {
      history.replaceState(history.state, "", wantedUrl());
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
    openDialogs.at(-1)?.close();
    // If closing did not remove the dialog (or more remain open), sync re-pushes the entry.
    sync();
  });
}

/** Registers an open dialog with the back-button handling; `onClose` is read fresh on every call. */
function useCloseOnBack(open: boolean, onClose: Close | undefined, url: string | undefined) {
  const latest = useRef(onClose);
  latest.current = onClose;
  const entry = useRef<OpenDialog | null>(null);
  const closable = open && onClose !== undefined;
  useEffect(() => {
    if (!closable) return;
    const dialog: OpenDialog = { close: () => latest.current?.(), url: undefined };
    entry.current = dialog;
    openDialogs.push(dialog);
    sync();
    return () => {
      entry.current = null;
      openDialogs.splice(openDialogs.indexOf(dialog), 1);
      sync();
    };
  }, [closable]);
  useEffect(() => {
    if (!entry.current || entry.current.url === url) return;
    entry.current.url = url;
    sync();
  }, [closable, url]);
}

interface AppDialogProps extends DialogProps {
  /** Address shown in the address bar while this dialog is open (e.g. a direct link to what it shows). */
  historyUrl?: string;
}

/** MUI Dialog that also closes on the browser's back button (see above). Use it instead of `@mui/material/Dialog`. */
export default function AppDialog({ historyUrl, ...props }: AppDialogProps) {
  const { open, onClose } = props;
  useCloseOnBack(open, onClose ? () => onClose({}, "escapeKeyDown") : undefined, historyUrl);
  return <Dialog {...props} />;
}
