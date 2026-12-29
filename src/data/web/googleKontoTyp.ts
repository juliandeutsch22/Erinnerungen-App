// googleKontoTyp.ts — der Stand der Google-Anmeldung.
import { create } from 'zustand';

import { type DavStand, LEER } from './davTyp';

export const useGoogleKonto = create<DavStand>(() => LEER);

/** Welche Google-Kalender die Anmeldung schon bringt, in Googles Schreibweise. */
export const ausKonto = (kalender: { id: string }[]): string[] => kalender.map((k) => decodeURIComponent(k.id.split('/')[3] ?? '').toLowerCase());
