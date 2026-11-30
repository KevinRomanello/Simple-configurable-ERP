import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { isUnauthorized, postAside } from "../core/api";
import { useNotify } from "../core/Notice";
import { useSession } from "../core/session";
import { isEditable, noteRedone, noteUndone, ownUndo, takeRedo, takeUndo, undoKeyOf } from "../core/undo";

// Ctrl+Z and Ctrl+Shift+Z (⌘Z and ⌘⇧Z on a Mac, Ctrl+Y too on Windows) everywhere in the site (docs/accesso-e-storico.md, §8.6): outside
// the boxes to type in, they undo and redo the last saves made on the page (and in its popups). The server puts the rows back
// (POST /api/changes/undo) and says what; every page then reads its data again. Mounted once, by the Shell.

interface UndoAnswer {
  changeId: number | null;
  summary: string[];
}

const isMac = () => /Mac|iPhone|iPad/.test(navigator.userAgent);

export function useUndoKeys() {
  const { userId, expired } = useSession();
  const notify = useNotify();
  const queryClient = useQueryClient();
  const busy = useRef(false);

  // the lists of this tab are the person's: another person who signed in here starts with none
  useEffect(() => ownUndo(userId), [userId]);

  useEffect(() => {
    const mac = isMac();
    const run = async (asked: "undo" | "redo") => {
      const page = window.location.pathname;
      const entry = asked === "undo" ? takeUndo(page) : takeRedo(page);
      if (!entry) return notify("info", asked === "undo" ? "Nothing to undo on this page" : "Nothing to redo on this page");
      busy.current = true;
      try {
        const answer = await postAside<UndoAnswer>("/changes/undo", { ids: entry.ids });
        if (answer.changeId !== null) (asked === "undo" ? noteUndone : noteRedone)(page, answer.changeId);
        const redo = asked === "undo" ? ` (${mac ? "⌘⇧Z" : "Ctrl+Shift+Z"} to redo)` : "";
        notify("info", `${asked === "undo" ? "Undone" : "Redone"}: ${answer.summary.join("; ")}${redo}`);
      } catch (error) {
        // refused (changed again afterwards, not allowed any more…): the save is left to be changed by hand
        if (isUnauthorized(error)) expired();
        else notify("error", error instanceof Error ? error.message : "Something went wrong");
      } finally {
        busy.current = false;
        await queryClient.invalidateQueries();
      }
    };
    const onKey = (event: KeyboardEvent) => {
      const asked = undoKeyOf({
        key: event.key,
        ctrl: event.ctrlKey,
        meta: event.metaKey,
        shift: event.shiftKey,
        alt: event.altKey,
        mac,
        editable: isEditable(event.target),
        handled: event.defaultPrevented,
      });
      if (!asked) return;
      event.preventDefault();
      if (!busy.current) void run(asked); // one at a time: the next press waits for the answer of this one
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [notify, queryClient, expired]);
}
