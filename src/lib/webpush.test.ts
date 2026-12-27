/** @jest-environment node */
// Das Beispiel aus RFC 8291, Anhang A: gleiche Eingaben, gleiche Bytes.
import { ausB64, schluesselpaarErzeugen, verschluesseln, zuB64 } from '../../supabase/functions/mitteilungen/webpush';

const p256 = { name: 'ECDH', namedCurve: 'P-256' } as const;
const g = {
  endpunkt: 'https://push.example.net/x',
  p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
};

it('verschlüsselt wie im RFC', async () => {
  const pub = ausB64('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
  const xy = { kty: 'EC', crv: 'P-256', x: zuB64(pub.slice(1, 33)), y: zuB64(pub.slice(33)) };
  const paar = {
    publicKey: await crypto.subtle.importKey('jwk', xy, p256, true, []),
    privateKey: await crypto.subtle.importKey('jwk', { ...xy, d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' }, p256, true, ['deriveBits']),
  };
  const out = await verschluesseln('When I grow up, I want to be a watermelon', g, { salt: ausB64('DGv6ra1nlYgDCS1FRnbzlw'), paar });
  expect(zuB64(out)).toBe(
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
  );
});

it('erzeugt ein Paar, das ein Browser als Schlüssel annimmt', async () => {
  expect(ausB64((await schluesselpaarErzeugen()).oeffentlich)).toHaveLength(65);
});
