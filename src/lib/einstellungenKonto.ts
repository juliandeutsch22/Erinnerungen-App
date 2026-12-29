// einstellungenKonto.ts — die Einstellungen reisen mit dem Konto.
//
// Führend bleibt der Settings-Store (er ist schon da, bevor irgendetwas
// geladen ist). Hier wandert jede Änderung in EINEN Eintrag der Arbeitskopie
// und kommt von dort zurück, wenn ein anderes Gerät etwas umgestellt hat.
import { beiFremderAenderung, flicke, hole, schreibe } from '@/data/web/idb';
import { gleich } from '@/data/web/zusammenfuehren';
import { useSettings } from '@/theme/settings.store';

const ID = 'app';
const AUSRICHTUNG = 'ausrichtung:';

// Nicht dabei: was nur dieses Gerät betrifft (Sperre, Datei-Sicherung, das
// zuletzt erreichbare Modell) — und der Gemini-Schlüssel. Der ist ein
// Geheimnis und verlässt das Gerät nie, auf dem er eingetragen wurde.
const FELDER = [
  'themePref', 'motionPref', 'defaultDueTime', 'summaryEnabled', 'summaryTime', 'savedFilters',
  'recentSearches', 'welcomeDismissed', 'journalReminderEnabled', 'journalReminderTime',
  'journalCardOpen', 'assistantContextEnabled', 'assistantMemory', 'lastAutoBackupAt', 'antwortStand',
  'icloudAus', 'neueTermineIn', 'feiertage', 'notizAnsicht',
] as const;

type Zustand = ReturnType<typeof useSettings.getState>;
type Felder = Record<string, unknown>;

/** Jeder Tages-Satz ist ein eigenes Feld: heute am Telefon, gestern am Rechner
 *  geschrieben — beides bleibt. */
export function zuFeldern(s: Pick<Zustand, (typeof FELDER)[number] | 'dayIntentions'>): Felder {
  const f: Felder = {};
  for (const k of FELDER) f[k] = s[k];
  for (const [tag, satz] of Object.entries(s.dayIntentions)) f[AUSRICHTUNG + tag] = satz;
  return f;
}

export function ausFeldern(f: Felder): Partial<Zustand> {
  const out: Felder = {};
  for (const k of FELDER) if (f[k] !== undefined) out[k] = f[k];
  out.dayIntentions = Object.fromEntries(
    Object.entries(f).filter(([k, w]) => k.startsWith(AUSRICHTUNG) && w !== undefined).map(([k, w]) => [k.slice(AUSRICHTUNG.length), w]),
  );
  return out as Partial<Zustand>;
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
  if (!(await uebernehmen())) {
    bekannt = zuFeldern(useSettings.getState());
    await schreibe('einstellungen', [{ id: ID, ...bekannt }]);
  }

  // Nacheinander: bei schnellem Tippen darf nichts Älteres zuletzt ankommen.
  let schlange = Promise.resolve();
  const abmelden = useSettings.subscribe((s) => {
    const jetzt = zuFeldern(s);
    const patch: Felder = {};
    for (const k of new Set([...Object.keys(jetzt), ...Object.keys(bekannt)])) if (!gleich(jetzt[k], bekannt[k])) patch[k] = jetzt[k];
    if (Object.keys(patch).length === 0) return;
    bekannt = { ...bekannt, ...patch };
    schlange = schlange.then(() => flicke('einstellungen', ID, patch)).catch(() => {});
  });
  const horchen = beiFremderAenderung(() => void schlange.then(uebernehmen).catch(() => {}));
  return () => {
    abmelden();
    horchen();
  };
}
