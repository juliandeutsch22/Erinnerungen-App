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
//    Hier zählt nur der Finger (`rollenKlapptZu`). Wer schreibt und dabei liest
//    (Notiz), rollt, ohne dass sie zugeht (`schreibRoller`).
//  · Das Feld rückt nur so weit wie nötig: knapp über das, was es verdeckt. Alles
//    geschieht im selben Augenblick, in dem es den Fokus bekommt. Safari sieht
//    dann ein freies Feld und schiebt nicht selbst; und nichts steht ein Bild
//    lang am falschen Ort. Deshalb hängt hier auch nichts an React: was bei
//    offener Tastatur weicht, regelt `html[data-tastatur]` (public/index.html).
//  · Bei offener Tastatur lässt Safari die ganze Seite mit dem Finger verschieben,
//    sobald darunter nichts (mehr) rollt. Das wird gar nicht erst zugelassen
//    (`halteSeite`): sonst rückte sie weg und spränge zurück, mitten im Rollen.
//  · Verschiebt Safari die Seite trotzdem, wird sie zurückgesetzt — aber nie unter
//    dem Finger.
import { passeAn } from '@/lib/feldhoehe';
import { gleite } from '@/lib/gleiten';

const MERKER = 'stoa.tastatur';
/** Weniger ist keine Tastatur, sondern die Leiste einer angesteckten. */
const MINDESTENS = 120;
const GEDULD_MS = 900;
/** So viel bleibt um das Feld herum frei. */
const LUFT = 16;

let hoehe = 0;
let imSchirm = false;
let wartet: ReturnType<typeof setTimeout> | null = null;
/** Worin zuletzt getippt wurde: rollt beim Zuklappen womöglich zurück. */
let roller: HTMLElement | null = null;
/** Wo der Finger zuletzt auftraf: in einem langen Feld steht dort der Cursor. */
let finger = { x: 0, y: 0, zeit: -Infinity };
let beruehrt = false;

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

export function rollerVon(el: Element | null): HTMLElement | null {
  for (let e = el?.parentElement ?? null; e && e !== document.body; e = e.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(e).overflowY)) return e;
  }
  return null;
}

/** Oberkante ohne die Fahrt, die gerade läuft (`gleite` bewegt `translate`). */
function ruhend(el: HTMLElement): number {
  return el.getBoundingClientRect().top - (parseFloat(getComputedStyle(el).translate?.split(' ')[1] ?? '') || 0);
}

const inhaltVon = (r: HTMLElement | null) => (r?.isConnected ? (r.firstElementChild as HTMLElement | null) : null);

/** Wo ein Teil steht. Inhalt: an der Oberkante, gemessen an seinem Rahmen — ein
 *  Fenster bewegt sich selbst (BottomSheet.web.tsx). Schwebendes: an der Unterkante
 *  ohne den Fußraum, denn der ist bei offener Tastatur ein anderer. */
function kante(el: HTMLElement): number {
  const r = el.getBoundingClientRect();
  return el.dataset.schwebt === undefined ? r.top - el.parentElement!.getBoundingClientRect().top : r.bottom - parseFloat(getComputedStyle(el).paddingBottom);
}

/** Ändert das Layout und lässt alles Betroffene vom alten an den neuen Platz gleiten. */
function verschiebe(teile: (HTMLElement | null)[], aendere: () => void): void {
  const vorher = teile.filter((el) => el !== null).map((el) => ({ el, y: kante(el) }));
  aendere();
  // Erst alle messen, dann bewegen.
  const wege = vorher.map(({ el, y }) => ({ el, weg: y - kante(el) }));
  for (const { el, weg } of wege) gleite(el, weg);
}

function setze(neu: number): void {
  const wurzel = document.getElementById('root');
  const feld = neu > 0 && tippbar(document.activeElement) ? document.activeElement : null;
  const drin = !!feld && !!wurzel?.contains(feld);
  if (feld) roller = rollerVon(feld);
  const gleich = neu === hoehe && drin === imSchirm;
  if (gleich && !feld) return;
  const schwebende = gleich ? [] : [...document.querySelectorAll<HTMLElement>('#root [data-schwebt]')].filter((el) => el.offsetHeight > 0);
  verschiebe([...schwebende, inhaltVon(roller)], () => {
    hoehe = neu;
    imSchirm = drin;
    // Nur solange sie offen ist: ein Lauscher, der abwenden darf, bremst jedes Rollen.
    if (neu > 0) document.addEventListener('touchmove', halteSeite, { passive: false, capture: true });
    else document.removeEventListener('touchmove', halteSeite, { capture: true });
    const html = document.documentElement;
    html.style.setProperty('--tastatur', `${neu}px`);
    // Unter einem offenen Fenster bleibt die Seite stehen, wie sie ist.
    html.style.setProperty('--tastatur-seite', `${drin ? neu : 0}px`);
    html.toggleAttribute('data-tastatur', drin);
    if (feld) insBild(feld);
  });
}

/** Rollt so weit, dass das Feld frei liegt, und keinen Strich weiter. `stelle`:
 *  passt es nicht ganz hinein, zählt diese Höhe im Bild (der Cursor). */
function insBild(feld: HTMLElement, stelle?: number): void {
  if (!roller) return;
  const rahmen = roller.getBoundingClientRect();
  let oben = rahmen.top + LUFT;
  let unten = rahmen.top + roller.clientHeight - LUFT;
  if (imSchirm) {
    oben += parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--rand-oben')) || 0;
    // Die Eingabezeile liegt über der Seite.
    for (const el of document.querySelectorAll<HTMLElement>('#root [data-schwebt]')) {
      if (el.offsetHeight > 0 && !el.contains(feld)) unten = Math.min(unten, ruhend(el) - LUFT);
    }
  }
  const r = feld.getBoundingClientRect();
  let von = r.top;
  let bis = r.bottom;
  if (r.height > unten - oben) {
    const y = stelle ?? (performance.now() - finger.zeit < 700 && finger.y >= r.top && finger.y <= r.bottom ? finger.y : null);
    // Ohne Anhaltspunkt hält der Browser den Cursor selbst im Bild.
    if (y === null) return;
    von = y - 24;
    bis = y + 24;
  }
  const weg = bis > unten ? bis - unten : von < oben ? von - oben : 0;
  if (Math.abs(weg) >= 1) roller.scrollTop += weg;
}

function zurechtruecken(): void {
  if (gezoomt() || beruehrt) return;
  if ((window.visualViewport?.offsetTop ?? 0) > 0 || window.scrollY > 0) window.scrollTo(0, 0);
  if (document.body.scrollTop > 0) document.body.scrollTop = 0;
}

/** Der Roller, der dieser Bewegung folgt — oder keiner. */
function rolltMit(ziel: Element | null, quer: boolean): HTMLElement | null {
  for (let e = ziel; e && e !== document.body; e = e.parentElement) {
    if (!(e instanceof HTMLElement) || (quer ? e.scrollWidth <= e.clientWidth : e.scrollHeight <= e.clientHeight)) continue;
    const s = getComputedStyle(e);
    if (/auto|scroll/.test(quer ? s.overflowX : s.overflowY)) return e;
  }
  return null;
}

/** Je Berührung einmal entschieden: rollt hier nichts, bleibt die Seite stehen. */
let haelt: boolean | null = null;
/** So lange liegt der Finger still, wenn er den Cursor versetzt oder Text wählt. */
const CURSOR_MS = 350;

function halteSeite(e: TouchEvent): void {
  if (hoehe === 0 || e.touches.length !== 1 || gezoomt()) return;
  if (haelt === null) {
    const dx = Math.abs(e.touches[0].clientX - finger.x);
    const dy = Math.abs(e.touches[0].clientY - finger.y);
    if (dx === 0 && dy === 0) return;
    const ziel = e.target as Element;
    const waehlt = tippbar(ziel) && (performance.now() - finger.zeit > CURSOR_MS || !(document.getSelection()?.isCollapsed ?? true));
    const mit = waehlt ? null : rolltMit(ziel, dx > dy);
    // Am Rand ginge das Rollen sonst auf die Seite über.
    if (mit) mit.style.overscrollBehavior = 'contain';
    haelt = !waehlt && !mit;
  }
  if (haelt && e.cancelable) e.preventDefault();
}

function geduldEnde(): void {
  if (wartet) clearTimeout(wartet);
  wartet = null;
}

if (typeof window !== 'undefined' && window.visualViewport) {
  const beruehrung = window.matchMedia('(pointer: coarse)');

  // Das Feld wächst beim Schreiben: am Textende bleibt es über der Tastatur.
  document.addEventListener('input', (e) => {
    const feld = e.target;
    if (!(feld instanceof HTMLTextAreaElement)) return;
    passeAn(feld);
    if (hoehe === 0 || feld.selectionEnd !== feld.value.length) return;
    roller = rollerVon(feld);
    insBild(feld, feld.getBoundingClientRect().bottom - LUFT);
  });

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

  document.addEventListener(
    'touchstart',
    (e) => {
      beruehrt = true;
      haelt = null;
      finger = { x: e.touches[0].clientX, y: e.touches[0].clientY, zeit: performance.now() };
    },
    { passive: true, capture: true },
  );
  const losgelassen = (e: TouchEvent) => {
    if (e.touches.length > 0) return;
    beruehrt = false;
    zurechtruecken();
  };
  document.addEventListener('touchend', losgelassen, { passive: true, capture: true });
  document.addEventListener('touchcancel', losgelassen, { passive: true, capture: true });
  document.addEventListener(
    'touchmove',
    (e) => {
      const ziel = e.target as Element;
      if (!imSchirm || Math.abs(e.touches[0].clientY - finger.y) < 24 || tippbar(ziel) || !ziel.closest('[data-klappt-zu]')) return;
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

/** Auf den Roller einer Schreibfläche legen: er rollt bei offener Tastatur immer,
 *  auch wenn alles hineinpasst, und lässt sie offen (public/index.html). */
export const schreibRoller = { dataSet: { schreibt: '' } } as object;

/** Auf eine ScrollView legen: Rollen mit dem Finger klappt die Tastatur zu. */
export const rollenKlapptZu = { dataSet: { klapptZu: '' } } as object;
