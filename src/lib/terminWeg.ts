/** Adresse eines Termins. Kennungen aus dem iPhone-Kalender enthalten Doppel-
 *  punkte und Schrägstriche. `tag` wählt bei Serien das richtige Vorkommen. */
export const terminWeg = (id: string, tag?: string) =>
  `/termin/${encodeURIComponent(id)}${tag ? `?tag=${tag}` : ''}` as const;
