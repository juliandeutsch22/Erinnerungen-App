// serverTyp.ts — was der Abgleich vom Server braucht. Die echte Seite steht in
// server.web.ts; die Prüfungen setzen eine nachgebaute ein.
import type { Ablage } from './idb';

/** Unter diesem Namen legt der Supabase-Client die Anmeldung im Browser ab. */
export const SITZUNG_KEY = 'stoa.sitzung';

export type ServerZeile = { ablage: Ablage; id: string; daten: Record<string, unknown>; geloescht: boolean; stand: number };
export type Aenderung = {
  ablage: Ablage;
  id: string;
  felder?: Record<string, unknown>;
  weg?: string[];
  neu?: boolean;
  geloescht?: boolean;
};

export interface Server {
  senden(aenderungen: Aenderung[]): Promise<void>;
  /** Aufsteigend nach Stand, höchstens `limit`. */
  holen(abStand: number, limit: number): Promise<ServerZeile[]>;
  dateiHochladen(name: string, blob: Blob): Promise<void>;
  /** null = gibt es dort nicht. */
  dateiHolen(name: string): Promise<Blob | null>;
  dateienLoeschen(namen: string[]): Promise<void>;
  dateienAuflisten(ordner: string): Promise<string[]>;
}

/** `netz`: später noch einmal. `anmeldung`: erst nach neuer Anmeldung.
 *  `abgelehnt`: derselbe Versuch scheitert immer wieder. */
export class ServerFehler extends Error {
  constructor(
    readonly art: 'netz' | 'anmeldung' | 'abgelehnt',
    text: string,
  ) {
    super(text);
  }
}
