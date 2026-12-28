// fehlersatz.ts — ein Fehler, dessen Text man so zeigen kann. Alles
// andere (IndexedDB, SQLite, Netz) bekommt beim Speichern den allgemeinen Satz.
export class Fehlersatz extends Error {}

export const speicherfehler = (e: unknown): string =>
  e instanceof Fehlersatz ? e.message : 'Das konnte nicht gespeichert werden — vielleicht ist der Speicher voll.';
