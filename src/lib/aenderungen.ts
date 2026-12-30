// aenderungen.ts — wie der Assistent BESTEHENDES anfasst: Termine, Notizen,
// Listen und Personen. Hier steht, wie er etwas benennt (Kürzel), was aus einem
// Termin oder einer Notiz nach der Änderung wird und wie sich das auf der Karte
// liest. Rein und testbar; geschrieben wird in applyActions.ts.
import { normalizeTag, type Note, type Task } from '@/data/types';
import { addDays, parseDateStr, toDateStr } from '@/lib/dates';
import type { DeviceEvent, EventDraft } from '@/lib/deviceCalendar';
import { checklistItems, toggleChecklistItem } from '@/lib/noteLogic';
import { ausMarkdown, klartext, tagErsetzen, tagsDazu, umgeschrieben } from '@/lib/notizForm';
import { geburtstagText } from '@/lib/geburtstage';
import { erinnerungText } from '@/lib/terminErinnerung';
import { endeAb } from '@/lib/terminZeit';

// ——— Formen ———

/**
 * Welcher Termin gemeint ist — so, wie er beim Vorschlag aussah. Wandert mit der
 * Karte in den Chat: sie bleibt lesbar, auch wenn der Termin längst woanders liegt.
 */
export type TerminBezug = { key: string; id: string; titel: string; start: string; ende: string; ganztags: boolean; serie?: boolean };
/** `stand` = `updatedAt` beim Vorschlag; daran fällt auf, wenn sie inzwischen anders lautet. */
export type NotizBezug = { id: string; titel: string; stand: string };

/** Zu welchem Termin etwas gehört: `termin` ist, was das Modell schrieb;
 *  gültig wird es erst durch den Bezug (gibt es schon) oder die Marke (entsteht
 *  auf derselben Karte). null = vom Termin lösen. */
export type TerminZiel<Leer = null> = { termin?: string | Leer; terminBezug?: TerminBezug; terminNeu?: string };
export type NeuerTermin = { titel: string; marke?: string };

export type TerminAenderung = {
  handle: string;
  bezug?: TerminBezug;
  titel?: string;
  /** Neuer erster Tag — die Dauer bleibt. */
  datum?: string;
  enddatum?: string;
  start?: string;
  ende?: string;
  ganztaegig?: true;
  ort?: string | null;
  /** Kommt dazu. */
  notiz?: string;
  /** Ersetzt die Notiz (null = weg). */
  notiz_neu?: string | null;
  personen?: string[];
  personen_weg?: string[];
  /** Minuten vor dem Beginn, −1 = keine. Gilt bei einer Serie für jedes Mal. */
  erinnerung?: number;
  absagen?: true;
};

/** Die Erinnerung gehört Stoa — sie geht auch, wo sich der Termin nur lesen lässt. */
export const nurErinnerung = (c: TerminAenderung): boolean =>
  c.erinnerung !== undefined && Object.entries(c).every(([k, v]) => v === undefined || ['handle', 'bezug', 'erinnerung'].includes(k));

export type NotizAenderung = {
  handle: string;
  bezug?: NotizBezug;
  titel?: string;
  /** Der ganze Text neu, erste Zeile = Titel. */
  text?: string;
  ersetzen?: { alt: string; neu: string }[];
  anhaengen?: string;
  punkte?: string[];
  punkte_abhaken?: string[];
  angeheftet?: boolean;
  /** Name oder Pfad; null = aus dem Ordner nehmen. */
  ordner?: string | null;
  tags?: string[];
  tags_weg?: string[];
  liste?: string | null;
  person?: string | null;
  papierkorb?: true;
} & TerminZiel;

/** Eine neue Notiz auf der Karte. */
export type NeueNotiz = { text: string; ordner?: string; liste?: string; person?: string } & TerminZiel<undefined>;

/** Mit Tags ist es ein intelligenter Ordner: er sammelt, statt zu enthalten. */
export type NeuerOrdner = { name: string; in?: string; tags?: string[] };
export type OrdnerAenderung = {
  name: string;
  neuer_name?: string;
  /** In diesen Ordner legen; null = ganz nach oben. */
  in?: string | null;
  /** Der Ordner geht, sein Inhalt rückt eine Stufe hinauf. */
  aufloesen?: true;
  /** Der Ordner geht SAMT Inhalt, die Notizen in den Papierkorb. */
  papierkorb?: true;
};
/** Gilt überall: Notizen, Aufgaben, intelligente Ordner. */
export type TagAenderung = { tag: string; neuer_name?: string; entfernen?: true };

export type ListenAenderung = {
  name: string;
  neuer_name?: string;
  ziel?: string | null;
  deadline?: string | null;
  abgeschlossen?: boolean;
  papierkorb?: true;
};

/** Gibt es die Person, wird sie ergänzt; sonst entsteht sie. */
export type PersonenEintrag = { name: string; neuer_name?: string; telefon?: string; email?: string; geburtstag?: string; notiz?: string };

/** Ein Termin, wie ihn der Assistent zu sehen bekommt. */
export type SichtTermin = Pick<DeviceEvent, 'key' | 'id' | 'title' | 'notes' | 'location' | 'allDay' | 'start' | 'end' | 'recurring'> & {
  /** Abonnierte und geteilte Kalender lassen sich nur lesen. */
  nurLesen?: boolean;
  personen?: string[];
  /** Wann er sich meldet, als Text. */
  erinnerung?: string;
};

// ——— Kürzel ———

/** Termin-Kennungen sind lang und bei Serien nur samt Uhrzeit eindeutig — ein
 *  kurzer, immer gleicher Fingerabdruck genügt zum Zeigen. */
function fingerabdruck(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36).padStart(7, '0').slice(-6);
}

export const terminKuerzel = (key: string): string => `T-${fingerabdruck(key)}`;
export const notizKuerzel = (id: string): string => `N-${id.slice(-6)}`;

/** Kürzel → Eintrag. null bei unbekannt ODER mehrdeutig (nie raten). */
function finde<X>(handle: string, alle: X[], kuerzel: (x: X) => string): X | null {
  const h = handle.trim().replace(/^\[|\]$/g, '').toLowerCase();
  const treffer = alle.filter((x) => kuerzel(x).toLowerCase() === h);
  return treffer.length === 1 ? treffer[0] : null;
}
export const findeTerminKuerzel = (h: string, alle: SichtTermin[]): SichtTermin | null => finde(h, alle, (t) => terminKuerzel(t.key));
export const findeNotizKuerzel = (h: string, alle: Note[]): Note | null =>
  finde(h, alle.filter((n) => n.deletedAt === null), (n) => notizKuerzel(n.id));

const gleich = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Was das Modell als Termin nennt → der Termin. Es nimmt das Kürzel oder, bei
 *  einem neuen wie einem bekannten, den Titel. null, wenn mehrere passen. */
export function findeTerminZiel(h: string, termine: SichtTermin[], neue: NeuerTermin[]): Pick<TerminZiel, 'terminBezug' | 'terminNeu'> | null {
  const direkt = findeTerminKuerzel(h, termine);
  if (direkt) return { terminBezug: bezugZum(direkt) };
  const neu = neue.filter((t) => gleich(t.titel, h));
  if (neu.length > 0) return neu.length === 1 ? { terminNeu: neu[0].marke } : null;
  // Die Male einer Serie teilen sich die Kennung und sind EIN Ziel.
  const namens = termine.filter((t) => gleich(t.title, h));
  return namens.length > 0 && namens.every((t) => t.id === namens[0].id) ? { terminBezug: bezugZum(namens[0]) } : null;
}

/** Der Titel fürs Lesen — bei einem neuen so, wie er gerade auf der Karte steht. */
export const terminTitel = (z: TerminZiel, neue: NeuerTermin[]): string | undefined =>
  z.terminBezug?.titel ?? (z.terminNeu ? neue.find((t) => t.marke === z.terminNeu)?.titel : undefined);

export const bezugZum = (t: SichtTermin): TerminBezug => ({
  key: t.key,
  id: t.id,
  titel: t.title,
  start: t.start.toISOString(),
  ende: t.end.toISOString(),
  ganztags: t.allDay,
  ...(t.recurring ? { serie: true } : {}),
});

// ——— Termine ———

const hm = (d: Date): string => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const um = (tag: string, zeit: string): Date => {
  const d = parseDateStr(tag);
  const [h, m] = zeit.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d;
};
/** Ganztägiges endet EXKLUSIV (00:00 des Folgetags) — gemeint ist der Tag davor. */
const letzterTag = (t: { allDay: boolean; start: Date; end: Date }): string =>
  toDateStr(t.allDay ? new Date(Math.max(t.end.getTime() - 1, t.start.getTime())) : t.end);
const tageZwischen = (von: string, bis: string): number =>
  Math.round((parseDateStr(bis).getTime() - parseDateStr(von).getTime()) / 86_400_000);

/** Der Termin NACH der Änderung. Was nicht genannt ist, bleibt — auch die Dauer. */
export function terminEntwurf(t: EventDraft, c: TerminAenderung): EventDraft {
  const alterTag = toDateStr(t.start);
  const tag = c.datum ?? alterTag;
  const eigenesEnde = c.enddatum !== undefined && c.enddatum >= tag;
  const tage = tageZwischen(alterTag, letzterTag(t));
  const bis = eigenesEnde ? c.enddatum! : addDays(tag, tage);
  const allDay = c.ganztaegig === true || (t.allDay && !c.start);

  let start: Date;
  let end: Date;
  if (allDay) {
    start = parseDateStr(tag);
    end = parseDateStr(addDays(bis, 1));
  } else {
    start = um(tag, c.start ?? hm(t.start));
    const dauer = t.end.getTime() - t.start.getTime();
    if (c.ende) {
      // Mehrere Tage: das Ende liegt am letzten. Sonst am selben Abend oder,
      // über Mitternacht, in der Nacht darauf.
      end = eigenesEnde || (!t.allDay && dauer >= 86_400_000) || (t.allDay && tage > 0) ? um(bis, c.ende) : endeAb(start, c.ende);
    } else if (t.allDay) {
      end = bis > tag ? um(bis, c.start!) : new Date(start.getTime() + 3_600_000);
    } else if (eigenesEnde || !c.start) {
      // Nach der Uhr, nicht in Millisekunden: über die Zeitumstellung hinweg
      // bliebe aus „bis 11 Uhr“ sonst „bis 12 Uhr“.
      end = um(bis, hm(t.end));
    } else end = new Date(start.getTime() + dauer);
    if (end.getTime() <= start.getTime()) end = new Date(start.getTime() + 3_600_000);
  }

  return {
    title: c.titel ?? t.title,
    notes: notizNach(t.notes, c),
    location: c.ort !== undefined ? c.ort : t.location,
    allDay,
    start,
    end,
  };
}

/** Was da steht, bleibt stehen; Neues kommt darunter. */
export const angehaengt = (alt: string | null | undefined, neu: string): string => (alt?.trim() ? `${alt.trimEnd()}\n${neu}` : neu);

/** Die Notiz an einer Aufgabe oder einem Termin: erst ersetzen, dann anhängen. */
export function notizNach(alt: string | null | undefined, c: { notiz?: string; notiz_neu?: string | null }): string | null {
  const basis = c.notiz_neu !== undefined ? c.notiz_neu : (alt ?? null);
  return c.notiz ? angehaengt(basis, c.notiz) : basis;
}

/** „3. Jan. · 15:00–16:00“ — für vorher wie nachher dieselbe Schreibweise. */
export function terminWann(t: { allDay: boolean; start: Date; end: Date }, fmt: (d: string) => string): string {
  const von = toDateStr(t.start);
  const bis = letzterTag(t);
  if (t.allDay) return `${bis > von ? `${fmt(von)} – ${fmt(bis)}` : fmt(von)} · ganztägig`;
  // Über Mitternacht, aber kein ganzer Tag: das versteht man ohne zweites Datum.
  const nacht = t.end.getTime() - t.start.getTime() < 86_400_000;
  return bis > von && !nacht ? `${fmt(von)} ${hm(t.start)} – ${fmt(bis)} ${hm(t.end)}` : `${fmt(von)} · ${hm(t.start)}–${hm(t.end)}`;
}

const gekuerzt = (s: string, max = 140): string => {
  const eine = s.replace(/\s*\n\s*/g, ' / ').trim();
  return eine.length > max ? `${eine.slice(0, max - 1)}…` : eine;
};

export function notizZeile(c: { notiz?: string; notiz_neu?: string | null }): string[] {
  if (c.notiz_neu === undefined) return c.notiz ? [`Notiz dazu: ${gekuerzt(c.notiz)}`] : [];
  const neu = notizNach(null, c);
  return [neu ? `Notiz neu: ${gekuerzt(neu)}` : 'Notiz entfernen'];
}

export function describeTerminAenderung(c: TerminAenderung, fmt: (d: string) => string): string {
  const b = c.bezug;
  const alt = b && { title: b.titel, notes: null, location: null, allDay: b.ganztags, start: new Date(b.start), end: new Date(b.ende) };
  const teile: string[] = [];
  if (c.absagen) teile.push(alt ? `${terminWann(alt, fmt)}: aus dem Kalender löschen` : 'aus dem Kalender löschen');
  else {
    const vorher = alt && terminWann(alt, fmt);
    const nachher = alt && terminWann(terminEntwurf(alt, c), fmt);
    if (alt && vorher !== nachher) teile.push(`${vorher} → ${nachher}`);
    else if (!alt && (c.datum || c.start)) teile.push(`auf ${[c.datum && fmt(c.datum), c.start].filter(Boolean).join(' · ')}`);
    // Auch wenn sich die Zeit nicht ändert, muss dastehen, welcher gemeint ist.
    else if (vorher) teile.push(vorher);
    if (c.titel) teile.push(`umbenennen in „${c.titel}“`);
    if (c.ort === null) teile.push('Ort entfernen');
    else if (c.ort) teile.push(`Ort: ${c.ort}`);
    if (c.personen) teile.push(`mit ${c.personen.join(', ')}`);
    if (c.personen_weg) teile.push(`ohne ${c.personen_weg.join(', ')}`);
    teile.push(...notizZeile(c));
    if (c.erinnerung !== undefined) teile.push(erinnerungText(c.erinnerung, alt ? terminEntwurf(alt, c).allDay : false));
  }
  if (b?.serie && !nurErinnerung(c)) teile.push('nur dieses eine Mal');
  return teile.join(' · ');
}

// ——— Notizen ———

/** Wohin eine neue Notiz kommt und was in ihr steht, ohne den Titel. */
export function describeNeueNotiz(n: NeueNotiz, neue: NeuerTermin[] = []): string {
  const termin = terminTitel(n, neue);
  const rest = klartext(n.text).split('\n').filter((z) => z.trim()).slice(1).join('\n');
  return [n.ordner && `→ ${n.ordner}`, n.liste && `Liste „${n.liste}“`, n.person && `Person: ${n.person}`, termin && `zum Termin „${termin}“`, rest && gekuerzt(rest)]
    .filter(Boolean)
    .join(' · ');
}

export const describeNeuerOrdner = (o: NeuerOrdner): string =>
  [o.tags && `sammelt ${o.tags.map((t) => `#${t}`).join(' und ')}`, o.in && `in „${o.in}“`].filter(Boolean).join(' · ');

export function describeOrdnerAenderung(c: OrdnerAenderung): string {
  if (c.papierkorb) return 'löschen, samt Notizen in den Papierkorb';
  if (c.aufloesen) return 'auflösen, die Notizen bleiben';
  return [c.neuer_name && `umbenennen in „${c.neuer_name}“`, c.in === null && 'ganz nach oben', c.in && `in „${c.in}“ legen`].filter(Boolean).join(' · ');
}

export const describeTagAenderung = (c: TagAenderung): string => (c.neuer_name ? `überall umbenennen in #${c.neuer_name}` : 'überall entfernen');

const kleinerText = (s: string) => s.trim().toLowerCase();

/** Wie oft eine Stelle vorkommt. Nur eine eindeutige lässt sich ersetzen. */
export const vorkommen = (body: string, stelle: string): number => (stelle ? body.split(stelle).length - 1 : 0);

function ersetze(body: string, alt: string, neu: string): string {
  const i = body.indexOf(alt);
  if (i < 0) return body;
  const danach = body.slice(0, i) + neu + body.slice(i + alt.length);
  if (neu !== '') return danach;
  // Eine ganze Zeile gelöscht: dann bleibt auch keine Lücke.
  const von = danach.lastIndexOf('\n', i - 1) + 1;
  const ende = danach.indexOf('\n', i);
  if (danach.slice(von, ende < 0 ? undefined : ende).trim() !== '') return danach;
  return ende < 0 ? danach.slice(0, Math.max(0, von - 1)) : danach.slice(0, von) + danach.slice(ende + 1);
}

/** Der Text der Notiz NACH der Änderung. */
export function notizText(body: string, c: NotizAenderung): string {
  let b = c.text ? umgeschrieben(c.text, body) : body;
  for (const { alt, neu } of c.ersetzen ?? []) b = ersetze(b, alt, neu);
  for (const p of c.punkte_abhaken ?? []) {
    const punkt = checklistItems(b).find((x) => !x.done && kleinerText(x.text) === kleinerText(p));
    if (punkt) b = toggleChecklistItem(b, punkt.lineIndex);
  }
  if (c.titel) {
    const zeilen = b.split('\n');
    const i = zeilen.findIndex((z) => z.trim().length > 0);
    zeilen[Math.max(0, i)] = c.titel;
    b = zeilen.join('\n');
  }
  if (c.anhaengen) b = angehaengt(b, ausMarkdown(c.anhaengen, true));
  if (c.punkte) b = angehaengt(b, c.punkte.map((p) => `- [ ] ${p}`).join('\n'));
  for (const t of c.tags_weg ?? []) b = tagErsetzen(b, normalizeTag(t), null);
  if (c.tags) b = tagsDazu(b, c.tags);
  return b;
}

export function describeNotizAenderung(c: NotizAenderung, neue: NeuerTermin[] = []): string {
  if (c.papierkorb) return 'in den Papierkorb';
  const teile: string[] = [];
  if (c.titel) teile.push(`umbenennen in „${c.titel}“`);
  if (c.text) teile.push(`Text neu: ${gekuerzt(c.text)}`);
  for (const { alt, neu } of c.ersetzen ?? []) teile.push(neu ? `„${gekuerzt(alt, 60)}“ → „${gekuerzt(neu, 60)}“` : `„${gekuerzt(alt, 60)}“ streichen`);
  if (c.anhaengen) teile.push(`dazu: ${gekuerzt(c.anhaengen)}`);
  if (c.punkte) teile.push(`${c.punkte.length === 1 ? 'Punkt' : 'Punkte'} dazu: ${gekuerzt(c.punkte.join(', '))}`);
  if (c.punkte_abhaken) teile.push(`abhaken: ${gekuerzt(c.punkte_abhaken.join(', '))}`);
  if (c.angeheftet !== undefined) teile.push(c.angeheftet ? 'anheften' : 'nicht mehr anheften');
  if (c.ordner === null) teile.push('aus dem Ordner nehmen');
  else if (c.ordner) teile.push(`in den Ordner „${c.ordner}“`);
  if (c.tags) teile.push(c.tags.map((t) => `#${t}`).join(' ') + ' dazu');
  if (c.tags_weg) teile.push(c.tags_weg.map((t) => `#${t}`).join(' ') + ' weg');
  if (c.liste === null) teile.push('von der Liste lösen');
  else if (c.liste) teile.push(`zur Liste „${c.liste}“`);
  if (c.person === null) teile.push('Person lösen');
  else if (c.person) teile.push(`Person: ${c.person}`);
  const termin = terminTitel(c, neue);
  if (c.termin === null) teile.push('vom Termin lösen');
  else if (termin) teile.push(`zum Termin „${termin}“`);
  return teile.join(' · ');
}


// ——— Listen und Personen ———

export function describeListenAenderung(c: ListenAenderung, fmt: (d: string) => string): string {
  if (c.papierkorb) return 'samt Aufgaben in den Papierkorb';
  const teile: string[] = [];
  if (c.neuer_name) teile.push(`umbenennen in „${c.neuer_name}“`);
  if (c.ziel === null) teile.push('Ziel entfernen');
  else if (c.ziel) teile.push(`Ziel: ${c.ziel}`);
  if (c.deadline === null) teile.push('Deadline entfernen');
  else if (c.deadline) teile.push(`Deadline ${fmt(c.deadline)}`);
  if (c.abgeschlossen !== undefined) teile.push(c.abgeschlossen ? 'abschließen' : 'wieder aufnehmen');
  return teile.join(' · ');
}

export function describePerson(c: PersonenEintrag): string {
  return [
    c.neuer_name && `umbenennen in „${c.neuer_name}“`,
    c.telefon && `Telefon: ${c.telefon}`,
    c.email && `E-Mail: ${c.email}`,
    c.geburtstag && `Geburtstag: ${geburtstagText(c.geburtstag)}`,
    c.notiz && `Notiz dazu: ${gekuerzt(c.notiz)}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

// ——— Schritte und Tags einer Aufgabe ———

/** Schritte über ihren Wortlaut: abhaken und streichen. */
export function schritteNach(t: Pick<Task, 'subtasks'>, abhaken: string[] = [], weg: string[] = []): Task['subtasks'] {
  const ab = new Set(abhaken.map(kleinerText));
  const fort = new Set(weg.map(kleinerText));
  return t.subtasks
    .filter((s) => !fort.has(kleinerText(s.title)))
    .map((s) => (ab.has(kleinerText(s.title)) && !s.done ? { ...s, done: true } : s));
}

export const fehlendeSchritte = (t: Pick<Task, 'subtasks'>, namen: string[]): string[] =>
  namen.filter((n) => !t.subtasks.some((s) => kleinerText(s.title) === kleinerText(n)));

export function tagsNach(alt: string[], dazu: string[] = [], weg: string[] = []): string[] {
  const fort = new Set(weg.map(normalizeTag));
  return [...new Set([...alt, ...dazu])].filter((t) => !fort.has(t));
}
