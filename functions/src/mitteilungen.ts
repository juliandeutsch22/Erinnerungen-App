// mitteilungen.ts — Mitteilungen auch bei geschlossener App.
//
// Was wann zu melden ist, weiß die App (Zeitzone, Wiederholung, Wartendes) und
// legt es als Plan ab: EIN Dokument je Konto. Jede Minute sieht `verschicken`
// nach, wessen nächste Fälligkeit erreicht ist.
//
// `plaene`, `geraete` und `intern` sind für die App gesperrt (firestore.rules).
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { createHash } from 'node:crypto';

import { Unzulaessig } from './bestand.js';
import { schluesselpaarErzeugen, senden, type Geraet, type Schluesselpaar } from './webpush.js';

const STUNDE = 3_600_000;
const VERSUCHE = 5;

type Inhalt = { title: string; body?: string; url?: string; taskId?: string };
type Eintrag = { tag: string; at: number; inhalt: Inhalt; versuche?: number };
type Plan = { offen: Eintrag[]; gesendet: Record<string, number> };

const planRef = (uid: string) => getFirestore().doc(`plaene/${uid}`);
const lesen = (d: FirebaseFirestore.DocumentData | undefined): Plan => ({
  offen: JSON.parse(d?.offen ?? '[]') as Eintrag[],
  gesendet: JSON.parse(d?.gesendet ?? '{}') as Record<string, number>,
});
const alsDokument = (p: Plan) => ({
  offen: JSON.stringify(p.offen),
  gesendet: JSON.stringify(p.gesendet),
  naechste: p.offen.length ? Timestamp.fromMillis(Math.min(...p.offen.map((e) => e.at))) : null,
});

const kurz = (w: unknown, n: number): string | undefined => (typeof w === 'string' ? Array.from(w).slice(0, n).join('') : undefined);

/** Ersetzt den Plan ab jetzt: [{ tag, faellig, inhalt }] */
export async function planSetzen(uid: string, roh: unknown): Promise<void> {
  if (!Array.isArray(roh) || roh.length > 1000) throw new Unzulaessig('kein Plan mit höchstens 1000 Einträgen');
  const jetzt = Date.now();
  const neu = roh
    .map((x: { tag?: unknown; faellig?: unknown; inhalt?: Record<string, unknown> }): Eintrag => ({
      tag: kurz(x?.tag, 300) ?? '',
      at: Date.parse(String(x?.faellig)),
      // Der Push-Dienst nimmt rund 4 KB; eine lange Notiz passt nicht hinein.
      inhalt: { title: kurz(x?.inhalt?.title, 200) ?? 'Stoa', body: kurz(x?.inhalt?.body, 400), url: kurz(x?.inhalt?.url, 300), taskId: kurz(x?.inhalt?.taskId, 300) },
    }))
    .filter((e) => e.tag && e.at > jetzt)
    .sort((a, b) => a.at - b.at);

  await getFirestore().runTransaction(async (t) => {
    const alt = (await t.get(planRef(uid))).data();
    const p = lesen(alt);
    // Was in diesem Augenblick fällig ist, bleibt: es wird gleich verschickt.
    const offen = p.offen.filter((e) => e.at <= jetzt && e.at > jetzt - STUNDE);
    const gesendet = Object.fromEntries(Object.entries(p.gesendet).filter(([, at]) => at > jetzt - 48 * STUNDE));
    const belegt = new Set([...Object.keys(gesendet), ...offen.map((e) => e.tag)]);
    for (const e of neu) {
      if (belegt.has(e.tag)) continue;
      belegt.add(e.tag);
      offen.push(e);
    }
    // Ein Dokument fasst 1 MB. Reicht es nicht, fällt das Fernste weg — die App
    // schickt den Plan bei jedem Öffnen neu.
    let d = alsDokument({ offen, gesendet });
    while (Buffer.byteLength(d.offen) > 900_000) {
      offen.length = Math.floor(offen.length * 0.8);
      d = alsDokument({ offen, gesendet });
    }
    if (alt?.offen !== d.offen || alt?.gesendet !== d.gesendet) t.set(planRef(uid), d);
  });
}

// ─── Geräte ─────────────────────────────────────────────────────────────────

const geraetRef = (endpunkt: string) => getFirestore().doc(`geraete/${createHash('sha256').update(endpunkt).digest('hex')}`);

/** Das Schlüsselpaar des Versands entsteht beim ersten Gebrauch von selbst. */
export async function schluessel(): Promise<string> {
  const ref = getFirestore().doc('intern/versand');
  const da = (await ref.get()).data();
  if (da) return da.oeffentlich as string;
  const neu = await schluesselpaarErzeugen();
  return getFirestore().runTransaction(async (t) => {
    const inzwischen = (await t.get(ref)).data();
    if (inzwischen) return inzwischen.oeffentlich as string;
    t.set(ref, { oeffentlich: neu.oeffentlich, privat: JSON.stringify(neu.privat) });
    return neu.oeffentlich;
  });
}

export async function geraetAnmelden(uid: string, g: Partial<Geraet>): Promise<void> {
  const text = (w: unknown, n: number): w is string => typeof w === 'string' && w.length > 0 && w.length < n;
  if (!text(g.endpunkt, 2000) || !text(g.p256dh, 200) || !text(g.auth, 100)) throw new Unzulaessig('unvollständiges Gerät');
  if (!g.endpunkt.startsWith('https://')) throw new Unzulaessig('unzulässige Adresse');
  // Dasselbe Gerät kann das Konto wechseln: dann gehört es ab jetzt dem neuen.
  await geraetRef(g.endpunkt).set({ uid, endpunkt: g.endpunkt, p256dh: g.p256dh, auth: g.auth });
}

export async function geraetAbmelden(uid: string, endpunkt: unknown): Promise<void> {
  if (typeof endpunkt !== 'string') throw new Unzulaessig('kein Gerät');
  const ref = geraetRef(endpunkt);
  await getFirestore().runTransaction(async (t) => {
    if ((await t.get(ref)).data()?.uid === uid) t.delete(ref);
  });
}

// ─── Der Takt ───────────────────────────────────────────────────────────────

export async function verschicken(): Promise<number> {
  const db = getFirestore();
  const jetzt = Date.now();
  const faellige = await db.collection('plaene').where('naechste', '<=', Timestamp.fromMillis(jetzt)).get();
  if (faellige.empty) return 0;
  const v = (await db.doc('intern/versand').get()).data();
  const paar: Schluesselpaar | null = v ? { oeffentlich: v.oeffentlich, privat: JSON.parse(v.privat) as JsonWebKey } : null;
  const kontakt = `https://${process.env.GCLOUD_PROJECT}.web.app`;
  let gesendet = 0;

  await Promise.all(
    faellige.docs.map(async ({ id: uid, ref }) => {
      // Erst an sich nehmen, dann schicken: zwei Läufe schicken nichts doppelt.
      const meine = await db.runTransaction(async (t) => {
        const p = lesen((await t.get(ref)).data());
        const dran = p.offen.filter((e) => e.at <= jetzt);
        for (const e of dran) p.gesendet[e.tag] = jetzt;
        t.set(ref, alsDokument({ offen: p.offen.filter((e) => e.at > jetzt), gesendet: p.gesendet }));
        // Was über eine Stunde liegt, ist keine Erinnerung mehr, sondern Lärm.
        return dran.filter((e) => e.at > jetzt - STUNDE);
      });
      if (!paar || meine.length === 0) return;
      const geraete = (await db.collection('geraete').where('uid', '==', uid).get()).docs.map((d) => d.data() as Geraet);
      const zurueck: Eintrag[] = [];
      const weg = new Set<string>();
      await Promise.all(
        meine.map(async (e) => {
          const erg = await Promise.all(geraete.map((g) => senden(JSON.stringify({ ...e.inhalt, tag: e.tag }), g, paar, kontakt)));
          gesendet += erg.filter((x) => x === 'gesendet').length;
          geraete.forEach((g, i) => erg[i] === 'geraet-weg' && weg.add(g.endpunkt));
          const versuche = (e.versuche ?? 0) + 1;
          if (!erg.includes('gesendet') && erg.includes('spaeter') && versuche < VERSUCHE) zurueck.push({ ...e, versuche });
        }),
      );
      await Promise.all([...weg].map((e) => geraetRef(e).delete()));
      // Kein Gerät war erreichbar: in der nächsten Minute noch einmal.
      if (zurueck.length > 0) {
        await db.runTransaction(async (t) => {
          const p = lesen((await t.get(ref)).data());
          for (const e of zurueck) delete p.gesendet[e.tag];
          t.set(ref, alsDokument({ offen: [...zurueck, ...p.offen], gesendet: p.gesendet }));
        });
      }
    }),
  );
  return gesendet;
}
