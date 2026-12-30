// haushaltQueries.ts — das Haushaltsbuch lesen und ändern. Jeder Schritt lässt sich
// zurücknehmen; gerechnet wird in lib/haushalt.ts.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { abDiesemMal, alleMale, belegeVon, type BuchungFelder, endetVor, nurDiesesMal, type Vorkommen } from '@/lib/haushalt';
import type { BuchungSchritt, HaushaltStand } from '@/lib/haushaltAssistent';
import { deleteStoredPhoto } from '@/lib/photos';
import { rememberUndo } from '@/lib/undo';
import { useSettings } from '@/theme/settings.store';

import { getBuchungRepository, getPhotoRepository } from './index';
import { type Buchung, newId, type NeueBuchung } from './types';

/** Papierkorb und Bestand hängen am selben Schlüssel: was einen ändert, ändert beide. */
export const buchungenKey = ['buchungen'] as const;

export function useBuchungen() {
  return useQuery<Buchung[]>({ queryKey: buchungenKey, queryFn: async () => (await getBuchungRepository().getAll()).filter((b) => b.deletedAt === null) });
}

export function useBuchungenPapierkorb() {
  return useQuery<Buchung[]>({ queryKey: [...buchungenKey, 'papierkorb'], queryFn: async () => (await getBuchungRepository().getAll()).filter((b) => b.deletedAt !== null) });
}

export async function buchungAnlegen(n: NeueBuchung): Promise<Buchung> {
  const b: Buchung = {
    id: newId(),
    betrag: n.betrag,
    art: n.art,
    titel: n.titel.trim(),
    kategorie: n.kategorie,
    datum: n.datum,
    rrule: n.rrule ?? null,
    bis: n.rrule ? (n.bis ?? null) : null,
    ausnahmen: n.ausnahmen ?? {},
    notiz: n.notiz ?? null,
    personId: n.personId ?? null,
    listId: n.listId ?? null,
    taskId: n.taskId ?? null,
    createdAt: new Date().toISOString(),
    deletedAt: null,
  };
  await getBuchungRepository().create(b);
  return b;
}

/** Ändert und liefert den Weg zurück: nur die angefassten Felder. */
export async function buchungAendern(b: Buchung, patch: Partial<Omit<Buchung, 'id'>>): Promise<() => Promise<void>> {
  const vorher = Object.fromEntries(Object.keys(patch).map((k) => [k, b[k as keyof Buchung]])) as Partial<Omit<Buchung, 'id'>>;
  await getBuchungRepository().update(b.id, patch);
  return () => getBuchungRepository().update(b.id, vorher);
}

/** Ab einem Mal anders — als EIN Schritt, der sich als Ganzes zurücknehmen lässt. */
export async function serieAendern(b: Buchung, v: Pick<Vorkommen, 'tag' | 'soll'>, felder: BuchungFelder): Promise<() => Promise<void>> {
  const { patch, neu } = abDiesemMal(b, v, felder);
  // Erst die neue Serie, dann das Ende der alten: bricht es dazwischen ab, steht
  // etwas doppelt da, statt zu fehlen.
  const angelegt = neu ? await buchungAnlegen(neu) : null;
  const zurueck = await buchungAendern(b, patch);
  return async () => {
    await zurueck();
    if (angelegt) await getBuchungRepository().remove(angelegt.id);
  };
}

/** Nur dieses Mal, aber mehr als der Betrag: es löst sich als einzelner Eintrag aus der Serie. */
export async function malLoesen(b: Buchung, tag: string, felder: BuchungFelder): Promise<() => Promise<void>> {
  const einzeln = await buchungAnlegen({ ...felder, rrule: null, bis: null });
  const zurueck = await buchungAendern(b, nurDiesesMal(b, tag, null));
  return async () => {
    await zurueck();
    await getBuchungRepository().remove(einzeln.id);
  };
}

/** Endgültig, samt der Fotos von Belegen. */
export async function buchungEntfernen(id: string): Promise<void> {
  await getBuchungRepository().remove(id);
  for (const f of await getPhotoRepository().getForEvent(belegeVon(id))) {
    await getPhotoRepository().remove(f.id);
    deleteStoredPhoto(f.uri);
  }
}

/** Ab einem Mal beenden; war davor nichts, kommt der Eintrag in den Papierkorb. */
export const serieBeenden = (b: Buchung, tag: string): Promise<() => Promise<void>> =>
  buchungAendern(b, endetVor(b, tag) ?? { deletedAt: new Date().toISOString() });

/** Ein Schritt aus einem Vorschlag des Assistenten — dieselben Wege wie von Hand. */
export function buchungSchrittTun(b: Buchung, s: BuchungSchritt): Promise<() => Promise<void>> {
  switch (s.was) {
    case 'patch':
      return buchungAendern(b, s.patch);
    case 'mal':
      return buchungAendern(b, nurDiesesMal(b, s.tag, s.betrag));
    case 'malAnders':
      return malLoesen(b, s.tag, s.felder);
    case 'ab':
      return serieAendern(b, s.v, s.felder);
    case 'beenden':
      return serieBeenden(b, s.tag);
  }
}

/** Was der Assistent vom Haushaltsbuch weiß. undefined, wenn es ausgeschaltet ist. */
export async function haushaltStand(): Promise<HaushaltStand | undefined> {
  const { haushalt, haushaltKategorien } = useSettings.getState();
  if (!haushalt) return undefined;
  return { kategorien: haushaltKategorien, buchungen: (await getBuchungRepository().getAll()).filter((b) => b.deletedAt === null) };
}

/** Was die Oberfläche tut: ausführen, neu zeigen, „Rückgängig“ anbieten. */
export function useHaushaltTun() {
  const qc = useQueryClient();
  const neuLesen = () => void qc.invalidateQueries({ queryKey: buchungenKey });
  const { mutateAsync } = useMutation({
    mutationFn: async ({ label, tun }: { label: string; tun: () => Promise<() => Promise<void>> }) => {
      const zurueck = await tun();
      if (label) {
        rememberUndo(label, async () => {
          await zurueck();
          neuLesen();
        });
      }
    },
    onSuccess: neuLesen,
  });
  const los = (label: string, tun: () => Promise<() => Promise<void>>) => mutateAsync({ label, tun });
  const papierkorb = () => ({ deletedAt: new Date().toISOString() });

  return {
    anlegen: async (n: NeueBuchung, label = `${n.art === 'ein' ? 'Einnahme' : 'Ausgabe'} eingetragen`): Promise<Buchung> => {
      let b!: Buchung;
      await los(label, async () => {
        b = await buchungAnlegen(n);
        return () => getBuchungRepository().remove(b.id);
      });
      return b;
    },
    aendern: (b: Buchung, felder: BuchungFelder) => los(b.rrule ? 'Ganze Serie geändert' : 'Eintrag geändert', () => buchungAendern(b, b.rrule ? alleMale(b, felder) : felder)),
    /** null = dieses Mal entfällt. */
    diesesMal: (b: Buchung, tag: string, betrag: number | null) => los(betrag === null ? 'Dieses Mal gestrichen' : 'Dieses Mal geändert', () => buchungAendern(b, nurDiesesMal(b, tag, betrag))),
    /** Dieses Mal ganz anders (anderer Tag, anderer Titel …). */
    malAnders: (b: Buchung, tag: string, felder: BuchungFelder) => los('Dieses Mal geändert', () => malLoesen(b, tag, felder)),
    abJetzt: (b: Buchung, v: Pick<Vorkommen, 'tag' | 'soll'>, felder: BuchungFelder) => los('Ab jetzt geändert', () => serieAendern(b, v, felder)),
    beenden: (b: Buchung, tag: string) => los('Serie beendet', () => serieBeenden(b, tag)),
    loeschen: (b: Buchung) => los(b.rrule ? 'Ganze Serie in den Papierkorb gelegt' : 'In den Papierkorb gelegt', () => buchungAendern(b, papierkorb())),
    zurueckholen: (b: Buchung) => los('', () => buchungAendern(b, { deletedAt: null })),
    endgueltig: (ids: string[]) =>
      los('', async () => {
        for (const id of ids) await buchungEntfernen(id);
        void qc.invalidateQueries({ queryKey: ['photos'] });
        return async () => {};
      }),
  };
}
