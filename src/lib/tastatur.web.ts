// tastatur.web.ts — die Bildschirmtastatur im Browser.
//
// Safari verkleinert die Seite nicht, wenn die Tastatur aufgeht. Es legt sie
// darüber und schiebt die ganze Seite hoch, bis das Feld zu sehen ist — daher
// kamen das Rucken und die leeren Flächen unter den Fenstern.
//
//  · Wie viel die Tastatur verdeckt, steht als `--tastatur` am <html>. Seite
//    (public/index.html) und Fenster (BottomSheet.web.tsx) enden darüber.
//  · Safari meldet die Höhe erst, wenn die Tastatur schon steht. Deshalb wird
//    beim Antippen eines Feldes die zuletzt gemessene Höhe angenommen: Fenster
//    und Tastatur fahren gemeinsam, und das Feld liegt von Anfang an frei.
//    Kommt keine Tastatur (Bluetooth), geht der Platz wieder zurück.
//  · Zuklappen beim Rollen: react-native-web täte das bei JEDEM Rollen, auch wenn
//    nur der Inhalt nachrückt — die Tastatur ginge auf und gleich wieder zu.
//    Hier zählt nur der Finger (`rollenKlapptZu`).
//  · Verschiebt Safari die Seite trotzdem, wird sie zurückgesetzt.
import { useSyncExternalStore } from 'react';

import { gleite } from '@/lib/gleiten';

const MERKER = 'stoa.tastatur';
/** Weniger ist keine Tastatur, sondern die Leiste einer angesteckten. */
const MINDESTENS = 120;
const GEDULD_MS = 900;

let hoehe = 0;
let imSchirm = false;
let wartet: ReturnType<typeof setTimeout> | null = null;
const hoerer = new Set<() => void>();

const schirm = () => document.documentElement.clientHeight;
const gezoomt = () => (window.visualViewport?.scale ?? 1) > 1.01;

function gemessen(): number {
  const h = Math.round(schirm() - (window.visualViewport?.height ?? schirm()));
  return h >= MINDESTENS ? h : 0;
}

function tippbar(el: Element | null): el is HTMLElement {
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) {
    return !el.readOnly && !el.disabled && !/^(button|checkbox|color|date|datetime-local|file|month|radio|range|submit|time|week)$/.test(el.type);
  }
  return el instanceof HTMLElement && el.isContentEditable;
}

/** Je Breite gemerkt: quer ist die Tastatur niedriger als hoch. */
function gemerkt(): number {
  try {
    const m = JSON.parse(localStorage.getItem(MERKER) ?? '{}') as Record<string, number>;
    const h = m[window.innerWidth];
    if (h >= MINDESTENS && h < schirm() * 0.75) return h;
  } catch {
    // Unlesbar: dann eben geschätzt.
  }
  return Math.round(schirm() * 0.46);
}

function merke(h: number): void {
  try {
    const m = JSON.parse(localStorage.getItem(MERKER) ?? '{}') as Record<string, number>;
    if (m[window.innerWidth] === h) return;
    localStorage.setItem(MERKER, JSON.stringify({ ...m, [window.innerWidth]: h }));
  } catch {
    // Nur ein Merker — beim nächsten Mal wird wieder geschätzt.
  }
}

function setze(neu: number): void {
  const wurzel = document.getElementById('root');
  const drin = neu > 0 && !!wurzel?.contains(document.activeElement);
  if (neu === hoehe && drin === imSchirm) return;
  const schwebende = [...document.querySelectorAll<HTMLElement>('[data-schwebt]')].map((el) => ({ el, vorher: el.getBoundingClientRect().bottom }));
  hoehe = neu;
  imSchirm = drin;
  const stil = document.documentElement.style;
  stil.setProperty('--tastatur', `${neu}px`);
  // Unter einem offenen Fenster bleibt die Seite stehen, wie sie ist.
  stil.setProperty('--tastatur-seite', `${drin ? neu : 0}px`);
  hoerer.forEach((h) => h());
  requestAnimationFrame(() => {
    for (const { el, vorher } of schwebende) {
      if (el.isConnected) gleite(el, vorher - el.getBoundingClientRect().bottom);
    }
    if (drin) insBild(document.activeElement);
  });
}

/** Holt das Feld über die Tastatur, wenn es darunter läge. */
function insBild(el: Element | null): void {
  if (!tippbar(el)) return;
  const r = el.getBoundingClientRect();
  const frei = schirm() - hoehe;
  // Ein Feld über den halben Schirm (Notiz) hält der Browser selbst beim Cursor.
  if (r.height > frei * 0.6) return;
  if (r.bottom > frei - 12 || r.top < 0) el.scrollIntoView({ block: 'center' });
}

function zurechtruecken(): void {
  if (gezoomt()) return;
  if ((window.visualViewport?.offsetTop ?? 0) > 0 || window.scrollY > 0) window.scrollTo(0, 0);
  if (document.body.scrollTop > 0) document.body.scrollTop = 0;
}

function geduldEnde(): void {
  if (wartet) clearTimeout(wartet);
  wartet = null;
}

if (typeof window !== 'undefined' && window.visualViewport) {
  const beruehrung = window.matchMedia('(pointer: coarse)');

  document.addEventListener('focusin', (e) => {
    if (!beruehrung.matches || !tippbar(e.target as Element)) return;
    const jetzt = gemessen();
    setze(jetzt || hoehe || gemerkt());
    geduldEnde();
    if (jetzt === 0) {
      wartet = setTimeout(() => {
        wartet = null;
        setze(gemessen());
      }, GEDULD_MS);
    }
  });

  document.addEventListener('focusout', () => {
    // Wandert der Fokus nur ins nächste Feld, bleibt die Tastatur stehen.
    setTimeout(() => {
      if (hoehe === 0 || tippbar(document.activeElement)) return;
      geduldEnde();
      setze(0);
    }, 60);
  });

  let finger = 0;
  document.addEventListener('touchstart', (e) => void (finger = e.touches[0].clientY), { passive: true });
  document.addEventListener(
    'touchmove',
    (e) => {
      const ziel = e.target as Element;
      if (!imSchirm || Math.abs(e.touches[0].clientY - finger) < 24 || tippbar(ziel) || !ziel.closest('[data-klappt-zu]')) return;
      (document.activeElement as HTMLElement | null)?.blur();
    },
    { passive: true },
  );

  window.visualViewport.addEventListener('resize', () => {
    if (gezoomt()) return;
    const h = gemessen();
    if (h > 0) {
      // Beim Zuklappen meldet Safari noch Zwischenhöhen, wenn das Feld schon weg ist.
      if (tippbar(document.activeElement)) {
        geduldEnde();
        merke(h);
        setze(h);
      }
    } else if (!wartet) setze(0);
    zurechtruecken();
  });
  window.visualViewport.addEventListener('scroll', zurechtruecken);
  window.addEventListener('scroll', zurechtruecken);
}

/** Auf eine ScrollView legen: Rollen mit dem Finger klappt die Tastatur zu. */
export const rollenKlapptZu = { dataSet: { klapptZu: '' } } as object;

const abonniere = (h: () => void) => {
  hoerer.add(h);
  return () => void hoerer.delete(h);
};

/** Verdeckt die Bildschirmtastatur gerade einen Teil der Seite (nicht nur eines Fensters)? */
export function useTastaturImSchirm(): boolean {
  return useSyncExternalStore(abonniere, () => imSchirm, () => false);
}
