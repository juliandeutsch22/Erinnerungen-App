// webpush.ts — eine Mitteilung verschlüsselt an den Push-Dienst des Browsers
// geben (RFC 8291, RFC 8292). Nur Web Crypto, keine Bibliothek: es sind drei
// Ableitungen und eine Unterschrift, und nichts Fremdes sieht den Inhalt.

export type Geraet = { endpunkt: string; p256dh: string; auth: string };
export type Schluesselpaar = { oeffentlich: string; privat: JsonWebKey };
type Bytes = Uint8Array<ArrayBuffer>;

const text = (s: string): Bytes => new TextEncoder().encode(s) as Bytes;
export const zuB64 = (b: Uint8Array): string =>
  btoa(Array.from(b, (x) => String.fromCharCode(x)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const ausB64 = (s: string): Bytes =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const kette = (...teile: Uint8Array[]): Bytes => {
  const out = new Uint8Array(teile.reduce((n, t) => n + t.length, 0));
  let i = 0;
  for (const t of teile) {
    out.set(t, i);
    i += t.length;
  }
  return out;
};

export async function schluesselpaarErzeugen(): Promise<Schluesselpaar> {
  const paar = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return {
    oeffentlich: zuB64(new Uint8Array(await crypto.subtle.exportKey('raw', paar.publicKey))),
    privat: await crypto.subtle.exportKey('jwk', paar.privateKey),
  };
}

async function ableiten(ikm: Bytes, salt: Bytes, info: Bytes, laenge: number): Promise<Bytes> {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, laenge * 8));
}

/** `fest` nur für die Prüfung gegen das Beispiel aus dem RFC. */
export async function verschluesseln(klar: string, g: Geraet, fest?: { salt: Bytes; paar: CryptoKeyPair }): Promise<Bytes> {
  const empfaenger = ausB64(g.p256dh);
  const paar = fest?.paar ?? (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']));
  const salt = fest?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const eigen = new Uint8Array(await crypto.subtle.exportKey('raw', paar.publicKey));
  const fremd = await crypto.subtle.importKey('raw', empfaenger, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const gemeinsam = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: fremd }, paar.privateKey, 256));

  const ikm = await ableiten(gemeinsam, ausB64(g.auth), kette(text('WebPush: info\0'), empfaenger, eigen), 32);
  const schluessel = await ableiten(ikm, salt, text('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await ableiten(ikm, salt, text('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', schluessel, 'AES-GCM', false, ['encrypt']);
  const geheim = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, kette(text(klar), new Uint8Array([2]))),
  );
  // Kopf: Salz, Satzgröße 4096, Länge und eigener öffentlicher Schlüssel.
  return kette(salt, new Uint8Array([0, 0, 16, 0, eigen.length]), eigen, geheim);
}

async function ausweis(endpunkt: string, paar: Schluesselpaar, kontakt: string): Promise<string> {
  const teil = (o: object) => zuB64(text(JSON.stringify(o)));
  const roh = `${teil({ typ: 'JWT', alg: 'ES256' })}.${teil({
    aud: new URL(endpunkt).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: kontakt,
  })}`;
  const k = await crypto.subtle.importKey('jwk', paar.privat, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const u = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, text(roh)));
  return `vapid t=${roh}.${zuB64(u)}, k=${paar.oeffentlich}`;
}

export type Ergebnis = 'gesendet' | 'geraet-weg' | 'spaeter' | 'abgelehnt';

export async function senden(klar: string, g: Geraet, paar: Schluesselpaar, kontakt: string): Promise<Ergebnis> {
  try {
    const r = await fetch(g.endpunkt, {
      method: 'POST',
      headers: {
        Authorization: await ausweis(g.endpunkt, paar, kontakt),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        // Ist das Gerät aus, hebt der Dienst die Mitteilung vier Stunden auf.
        TTL: '14400',
        Urgency: 'high',
      },
      body: await verschluesseln(klar, g),
      signal: AbortSignal.timeout(10_000),
    });
    await r.body?.cancel();
    if (r.ok) return 'gesendet';
    if (r.status === 404 || r.status === 410) return 'geraet-weg';
    if (r.status === 429 || r.status >= 500) return 'spaeter';
    console.error('Push abgelehnt', r.status, new URL(g.endpunkt).origin);
    return 'abgelehnt';
  } catch (e) {
    console.error('Push nicht erreichbar', String(e));
    return 'spaeter';
  }
}
