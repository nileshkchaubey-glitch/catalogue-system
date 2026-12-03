export const noteTasks = [
  ["entry", "Product entry"], ["board", "Product board"], ["photos", "Image manager"],
  ["review", "Catalogue health"], ["rates", "Pending rates"], ["builder", "Catalogue builder"],
  ["customers", "Customers"], ["share", "Send catalogue"],
];
export const maxNotes = 30;
export const maxNoteLength = 1000;
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function validNoteTask(value) {
  return noteTasks.some(([task]) => task === value);
}

export function validNotes(notes) {
  if (!Array.isArray(notes) || notes.length > maxNotes) return false;
  const ids = new Set();
  let foundUnpinned = false;
  for (const note of notes) {
    if (!note || typeof note.id !== "string" || !uuid.test(note.id) || ids.has(note.id) ||
        typeof note.text !== "string" || note.text.length > maxNoteLength || !note.text.isWellFormed() ||
        note.text.includes("\0") || typeof note.pinned !== "boolean" || (foundUnpinned && note.pinned) ||
        (Object.hasOwn(note, "task") && !validNoteTask(note.task)) ||
        Object.keys(note).length !== (Object.hasOwn(note, "task") ? 4 : 3)) return false;
    ids.add(note.id);
    foundUnpinned ||= !note.pinned;
  }
  return true;
}

export function validNoteDocument(doc) {
  return doc && (doc.revision === null ? Array.isArray(doc.notes) && doc.notes.length === 0 : typeof doc.revision === "string" && uuid.test(doc.revision)) &&
    validNotes(doc.notes);
}

export function sameNotes(a, b) {
  return a.length === b.length && a.every((note, i) =>
    note.id === b[i].id && note.text === b[i].text && note.pinned === b[i].pinned && note.task === b[i].task);
}
