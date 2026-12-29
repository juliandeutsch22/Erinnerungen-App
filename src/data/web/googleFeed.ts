// googleFeed.ts — liest eine ganze Kalenderdatei, wie Google sie ausgibt: alle
// Termine seit jeher in einem Stück. ical.ts liest je Termin eine Datei; hier wird
// das Stück zerlegt, und ausgerechnet wird nur, was im Zeitraum liegen kann.
import { lesen, type Gelesen, type Vorkommen } from './ical';

type Stueck = { uid: string; roh: string[]; serie: boolean; von: number; bis: number; gelesen?: Gelesen | null };
export type Feed = { zahl: number; im: (from: Date, to: Date) => Vorkommen[] };

const TAG_MS = 86_400_000;
const zeile = (block: string, name: string) => new RegExp(`^${name}(?:;[^:\\r\\n]*)?:(.*)$`, 'mi').exec(block)?.[1].trim() ?? '';
/** Auf den Tag genau und ohne Zeitzone — der Rand von zwei Tagen fängt sie auf. */
const tag = (wert: string): number => {
  const t = /^(\d{4})(\d\d)(\d\d)/.exec(wert);
  return t ? Date.UTC(Number(t[1]), Number(t[2]) - 1, Number(t[3])) : NaN;
};

export function feedLesen(ics: string, ich: string): Feed {
  const glatt = ics.replace(/\r?\n[ \t]/g, '');
  const zonen = [...glatt.matchAll(/^BEGIN:VTIMEZONE[\s\S]*?^END:VTIMEZONE/gm)].map((m) => ({ id: zeile(m[0], 'TZID'), text: m[0] }));
  const stuecke = new Map<string, Stueck>();
  let nr = 0;
  for (const [block] of glatt.matchAll(/^BEGIN:VEVENT[\s\S]*?^END:VEVENT/gm)) {
    nr += 1;
    const uid = zeile(block, 'UID') || `ohne-${nr}`;
    const von = tag(zeile(block, 'DTSTART'));
    const bis = tag(zeile(block, 'DTEND')) || von;
    // Eine Dauer statt eines Endes, oder keine lesbare Zeit: lieber genau hinsehen.
    const offen = /^(RRULE|RDATE|RECURRENCE-ID|DURATION)[;:]/m.test(block) || Number.isNaN(von);
    const da = stuecke.get(uid);
    if (!da) stuecke.set(uid, { uid, roh: [block], serie: offen, von, bis });
    else {
      da.roh.push(block);
      da.serie = true;
    }
  }

  const gelesen = (s: Stueck): Gelesen | null => {
    if (s.gelesen !== undefined) return s.gelesen;
    const text = s.roh.join('\r\n');
    const kopf = zonen.filter((z) => z.id && text.includes(z.id)).map((z) => z.text);
    try {
      s.gelesen = lesen(['BEGIN:VCALENDAR', 'VERSION:2.0', ...kopf, text, 'END:VCALENDAR', ''].join('\r\n'), ich);
    } catch {
      // Ein kaputter Termin darf nicht den ganzen Kalender verdecken.
      s.gelesen = null;
    }
    return s.gelesen;
  };

  return {
    zahl: stuecke.size,
    im(from, to) {
      const aus: Vorkommen[] = [];
      for (const s of stuecke.values()) {
        if (!s.serie && (s.von > +to + 2 * TAG_MS || s.bis < +from - 2 * TAG_MS)) continue;
        for (const v of gelesen(s)?.bis(to, from) ?? []) {
          if (+v.start <= +to && (+v.end > +from || +v.start >= +from)) aus.push(v.uid ? v : { ...v, uid: s.uid });
        }
      }
      return aus.sort((a, b) => +a.start - +b.start);
    },
  };
}
