// feldhoehe.ts — am iPhone wachsen mehrzeilige Felder von selbst.

/** Gibt einem mehrzeiligen Feld die Höhe seines Textes (nur Browser). */
export function passeAn(_feld: unknown): void {}

/** Hält die Höhe, auch wenn Text oder Breite sich ohne Tippen ändern. Gibt das Ende zurück. */
export function haltePassend(_feld: unknown): (() => void) | undefined {
  return undefined;
}
