// einstellungenKonto.ts — die Einstellungen reisen mit dem Konto.
//
// Führend bleibt der Settings-Store (er ist schon da, bevor irgendetwas
// geladen ist). Hier wandert jede Änderung in EINEN Eintrag der Arbeitskopie
// und kommt von dort zurück, wenn ein anderes Gerät etwas umgestellt hat.
import { kvStorage } from '@/data/kvStorage';
import { beiFremderAenderung, flicke, hole, schreibe } from '@/data/web/idb';
import { gleich } from '@/data/web/zusammenfuehren';
import { useSettings } from '@/theme/settings.store';

const ID = 'app';
const AUSRICHTUNG = 'ausrichtung:';
const ERINNERUNG = 'erinnerung:';
/** Was noch nicht in der Arbeitskopie steht. Die schreibt nebenher, und liest gerade
 *  ein großer Kalender, dauert das: wer umstellt und sofort schließt, fände sonst
 *  beim nächsten Öffnen den alten Stand. Das hier schreibt sofort. */
const OFFEN = 'stoa.einstellungen.offen';

// Nicht dabei: was nur dieses Gerät betrifft (Sperre, Datei-Sicherung, das
// zuletzt erreichbare Modell) — und der Gemini-Schlüssel. Der ist ein
// Geheimnis und verlässt das Gerät nie, auf dem er eingetragen wurde.
const FELDER = [
  'themePref', 'motionPref', 'defaultDueTime', 'summaryEnabled', 'summaryTime', 'savedFilters',
  'recentSearches', 'welcomeDismissed', 'journalReminderEnabled', 'journalReminderTime',
  'journalCardOpen', 'assistantContextEnabled', 'assistantMemory', 'lastAutoBackupAt', 'antwortStand',
  'icloudAus', 'neueTermineIn', 'feiertage', 'notizAnsicht', 'terminVorgabe', 'terminVorgabeGanztags', 'terminStill',
  'haushalt', 'haushaltKategorien',
] as const;

type Zustand = ReturnType<typeof useSettings.getState>;
type Felder = Record<string, unknown>;

/** Jeder Tages-Satz und jede Erinnerung an einen Termin ist ein eigenes Feld: heute
 *  am Telefon, gestern am Rechner geschrieben — beides bleibt. */
export function zuFeldern(s: Pick<Zustand, (typeof FELDER)[number] | 'dayIntentions' | 'terminErinnerungen'>): Felder {
  const f: Felder = {};
  for (const k of FELDER) f[k] = s[k];
  for (const [tag, satz] of Object.entries(s.dayIntentions)) f[AUSRICHTUNG + tag] = satz;
  for (const [id, wert] of Object.entries(s.terminErinnerungen)) f[ERINNERUNG + id] = wert;
  return f;
}

/** Ein Feld einer neueren Fassung: stehen lassen, sonst löschte es jedes Gerät, das
 *  noch die alte zeigt. */
const kenne = (k: string): boolean => (FELDER as readonly string[]).includes(k) || k.startsWith(AUSRICHTUNG) || k.startsWith(ERINNERUNG);

const mitVorsatz = (f: Felder, vorsatz: string): Felder =>
  Object.fromEntries(Object.entries(f).filter(([k, w]) => k.startsWith(vorsatz) && w !== undefined).map(([k, w]) => [k.slice(vorsatz.length), w]));

export function ausFeldern(f: Felder): Partial<Zustand> {
  const out: Felder = {};
  for (const k of FELDER) if (f[k] !== undefined) out[k] = f[k];
  out.dayIntentions = mitVorsatz(f, AUSRICHTUNG);
  out.terminErinnerungen = mitVorsatz(f, ERINNERUNG);
  return out as Partial<Zustand>;
}

function offenes(): Felder {
  try {
    // Ein Feld ohne Wert ist eines, das gelöscht wurde.
    return Object.fromEntries((JSON.parse((kvStorage.getItem(OFFEN) as string | null) ?? '[]') as [string, unknown?][]).map(([k, w]) => [k, w]));
  } catch {
    return {};
  }
}

/** Nach dem Öffnen des Kontos. Liefert das Ende der Verbindung. */
export async function einstellungenVerbinden(): Promise<() => void> {
  let bekannt: Felder;
  const uebernehmen = async () => {
    const da = await hole<{ id: string } & Felder>('einstellungen', ID);
    if (!da) return false;
    const { id: _id, ...felder } = da;
    void _id;
    // Erst merken, dann setzen — sonst hielte der Horcher unten das eben
    // Empfangene für eine eigene Änderung.
    bekannt = felder;
    useSettings.setState(ausFeldern(felder));
    return true;
  };
  const liegen = offenes();
  if (Object.keys(liegen).length > 0 && (await hole('einstellungen', ID))) await flicke('einstellungen', ID, liegen);
  kvStorage.removeItem(OFFEN);
  if (!(await uebernehmen())) {
    bekannt = zuFeldern(useSettings.getState());
    await schreibe('einstellungen', [{ id: ID, ...bekannt }]);
  }

  // Nacheinander: bei schnellem Tippen darf nichts Älteres zuletzt ankommen.
  let schlange = Promise.resolve();
  let offen: Felder = {};
  const abmelden = useSettings.subscribe((s) => {
    const jetzt = zuFeldern(s);
    const patch: Felder = {};
    for (const k of new Set([...Object.keys(jetzt), ...Object.keys(bekannt).filter(kenne)])) if (!gleich(jetzt[k], bekannt[k])) patch[k] = jetzt[k];
    if (Object.keys(patch).length === 0) return;
    bekannt = { ...bekannt, ...patch };
    offen = { ...offen, ...patch };
    const stand = offen;
    kvStorage.setItem(OFFEN, JSON.stringify(Object.entries(offen).map(([k, w]) => (w === undefined ? [k] : [k, w]))));
    schlange = schlange
      .then(() => flicke('einstellungen', ID, patch))
      .then(() => {
        if (offen !== stand) return;
        offen = {};
        kvStorage.removeItem(OFFEN);
      })
      .catch(() => {});
  });
  const horchen = beiFremderAenderung(() => void schlange.then(uebernehmen).catch(() => {}));
  return () => {
    abmelden();
    horchen();
  };
}
