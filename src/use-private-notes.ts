import { useCallback, useEffect, useRef, useState } from "react";
import {
  maxNoteLength, maxNotes, sameNotes, validNoteDocument, validNoteTask,
} from "../shared/private-notes.mjs";
import type { Note, NoteDocument } from "../shared/private-notes.mjs";

type Mode = "device" | "synced";
type SaveAttempt = { expectedRevision: string | null; newRevision: string; notes: Note[] };

function loadDeviceNotes(key: string): Note[] {
  try {
    const data = JSON.parse(localStorage.getItem(key) || "[]");
    if (!Array.isArray(data)) return [];
    const ids = new Set<string>();
    const notes: Note[] = [];
    for (const item of data) {
      if (!item || typeof item.id !== "string" || typeof item.text !== "string" || typeof item.pinned !== "boolean" ||
          ids.has(item.id)) continue;
      ids.add(item.id);
      const { id, text, pinned, task } = item;
      notes.push({ id, text: text.slice(0, maxNoteLength), pinned, ...(validNoteTask(task) ? { task } : {}) });
      if (notes.length === maxNotes) break;
    }
    return notes.sort((a, b) => Number(b.pinned) - Number(a.pinned));
  } catch {
    return [];
  }
}

function loadMode(key: string): Mode {
  try { return localStorage.getItem(key) === "synced" ? "synced" : "device"; }
  catch { return "device"; }
}

export function usePrivateNotes(ownerId: string, checkSession: () => Promise<void>, active: boolean) {
  const deviceKey = "xl.catalogue.notes.v1." + ownerId;
  const modeKey = "xl.catalogue.notes.mode.v1." + ownerId;
  const [mode, setMode] = useState(() => loadMode(modeKey));
  const [deviceNotes, setDeviceNotes] = useState(() => loadDeviceNotes(deviceKey));
  const [storageError, setStorageError] = useState(false);
  const [remote, setRemote] = useState<NoteDocument | null>(null);
  const [draft, setDraft] = useState<Note[]>([]);
  const [conflict, setConflict] = useState<NoteDocument | null>(null);
  const [busy, setBusy] = useState<"read" | "write" | "">("");
  const [pending, setPending] = useState(false);
  const [issue, setIssue] = useState("");
  const [status, setStatus] = useState("");
  const requestRef = useRef<AbortController | null>(null);
  const editEpoch = useRef(0);
  const attemptRef = useRef<SaveAttempt | null>(null);
  const dirty = pending || !!remote && !sameNotes(remote.notes, draft);
  useEffect(() => () => {
    requestRef.current?.abort();
    requestRef.current = null;
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(deviceKey, JSON.stringify(deviceNotes));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [deviceKey, deviceNotes]);

  const applyDocument = useCallback((doc: NoteDocument) => {
    setRemote(doc);
    setDraft(doc.notes);
    setConflict(null);
    setPending(false);
    attemptRef.current = null;
  }, []);

  const requestNotes = useCallback(async (controller: AbortController, attempt?: SaveAttempt) => {
    const headers = { "X-Owner-Profile": ownerId, ...(attempt ? { "Content-Type": "application/json" } : {}) };
    const response = await fetch("/api/notes", {
      cache: "no-store", signal: controller.signal, headers, method: attempt ? "PUT" : "GET",
      body: attempt ? JSON.stringify(attempt) : undefined,
    });
    if ([401, 403].includes(response.status)) {
      await checkSession();
      throw Error("Check your sign-in and retry.");
    }
    if (response.status === 404) throw Error("Synced notes are unavailable for this workspace.");
    if (!response.ok && !(attempt && response.status === 409)) {
      const body = await response.json().catch(() => null);
      throw Error(typeof body?.error === "string" ? body.error : "Could not reach synced notes. Try again.");
    }
    const document: unknown = await response.json();
    if (!validNoteDocument(document)) throw Error("Could not verify synced notes. Try again.");
    return { document, conflict: response.status === 409 };
  }, [ownerId, checkSession]);

  const refresh = useCallback(async () => {
    if (dirty || conflict || requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = editEpoch.current;
    setBusy("read");
    setIssue("");
    try {
      const { document } = await requestNotes(controller);
      if (!controller.signal.aborted && epoch === editEpoch.current) applyDocument(document);
    } catch (error) {
      if (!controller.signal.aborted)
        setIssue(error instanceof Error && error.name !== "TypeError" ? error.message : "Could not load synced notes. Try again.");
    } finally {
      if (requestRef.current === controller) { requestRef.current = null; setBusy(""); }
    }
  }, [dirty, conflict, requestNotes, applyDocument]);

  useEffect(() => {
    if (!active || mode !== "synced" || dirty || conflict) return;
    void refresh();
    const retryWhenVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = window.setInterval(retryWhenVisible, 30000);
    window.addEventListener("focus", retryWhenVisible);
    window.addEventListener("online", retryWhenVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", retryWhenVisible);
      window.removeEventListener("online", retryWhenVisible);
    };
  }, [active, mode, dirty, conflict, refresh]);

  function switchMode(next: Mode) {
    setMode(next);
    try { localStorage.setItem(modeKey, next); } catch { /* The chosen mode still applies in memory. */ }
  }

  function changeNotes(edit: (notes: Note[]) => Note[]) {
    if (mode === "device") {
      setDeviceNotes(edit);
    } else if (remote && busy !== "write" && !conflict) {
      editEpoch.current++;
      setStatus("");
      setDraft(edit);
    }
  }

  function copyDeviceNotes() {
    if (!remote || conflict || requestRef.current) return;
    const known = new Set(draft.map(note => note.id));
    const newNotes = deviceNotes.filter(note => !known.has(note.id));
    if (newNotes.length > maxNotes - draft.length) {
      setIssue("There is not enough room to copy these notes. Remove synced notes to make room, then retry.");
      return;
    }
    changeNotes(notes => [...notes, ...newNotes].sort((a, b) => Number(b.pinned) - Number(a.pinned)));
    setIssue("");
    setStatus(newNotes.length ? "Device notes copied into this draft. Save them to sync across devices." : "No new device notes to copy.");
  }

  async function save(useLatestRevision = false) {
    if (!remote || requestRef.current || (!conflict && !dirty)) return;
    const expectedRevision = conflict && useLatestRevision ? conflict.revision : remote.revision;
    const previous = attemptRef.current;
    const attempt: SaveAttempt = previous && previous.expectedRevision === expectedRevision && sameNotes(previous.notes, draft)
      ? previous : { expectedRevision, newRevision: crypto.randomUUID(), notes: draft };
    attemptRef.current = attempt;
    const controller = new AbortController();
    requestRef.current = controller;
    setPending(true);
    setBusy("write");
    setIssue("");
    setStatus("");
    try {
      const result = await requestNotes(controller, attempt);
      if (controller.signal.aborted) return;
      if (result.conflict) {
        setConflict(result.document);
        setPending(false);
      } else {
        applyDocument(result.document);
        setStatus("Notes synced.");
      }
    } catch (error) {
      if (!controller.signal.aborted)
        setIssue(error instanceof Error && error.name !== "TypeError" ? error.message : "Could not confirm the sync. Retry save.");
    } finally {
      if (requestRef.current === controller) { requestRef.current = null; setBusy(""); }
    }
  }

  return {
    mode, switchMode, notes: mode === "device" ? deviceNotes : draft, changeNotes,
    dirty, remote, conflict, busy, issue, status, storageError, refresh, save,
    hasDeviceNotes: deviceNotes.length > 0, copyDeviceNotes,
    useSyncedVersion() {
      if (conflict && !requestRef.current) {
        applyDocument(conflict);
        setStatus("Latest synced notes loaded.");
      }
    },
  };
}

export type PrivateNoteSync = ReturnType<typeof usePrivateNotes>;
