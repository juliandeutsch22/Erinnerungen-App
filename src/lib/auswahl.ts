// auswahl.ts — was eine lange Auswahl zeigt (components/AuswahlSuche).

/** Genug für den Alltag, kurz genug fürs Fenster. */
export const AUSWAHL_MAX = 30;

/** `wort` ist klein geschrieben und ohne Rand; leer heißt: die ersten. */
export function kuerzeAuswahl<X>(alle: X[], lies: (x: X) => string, wort: string, max = AUSWAHL_MAX): { zeige: X[]; mehr: number } {
  const treffer = wort ? alle.filter((x) => lies(x).toLowerCase().includes(wort)) : alle;
  return { zeige: treffer.slice(0, max), mehr: Math.max(0, treffer.length - max) };
}
