// push.web.ts — dieser Browser darf vom Server geweckt werden.
import { rufen, server } from '@/data/web/server';
import { mitteilungsStand, setzeUeberServer } from '@/lib/webMitteilungen';

export type PushStand = 'an' | 'aus';

const alsText = (b: ArrayBuffer | null) =>
  btoa(String.fromCharCode(...new Uint8Array(b ?? new ArrayBuffer(0)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const registrierung = async (): Promise<ServiceWorkerRegistration | null> => {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  if (!(await navigator.serviceWorker.getRegistration())) return null; // `expo start` hat keinen
  return navigator.serviceWorker.ready;
};

/** Bei jedem Start: Browser wechseln ihre Adresse gelegentlich von selbst, und
 *  ein Gerät, das der Server vergessen hat, meldet sich so wieder an. */
export async function pushEinrichten(): Promise<PushStand> {
  try {
    if (mitteilungsStand() !== 'erlaubt' || !server) return 'aus';
    const reg = await registrierung();
    if (!reg) return 'aus';
    const { schluessel } = await rufen<{ schluessel: string }>('push', { was: 'schluessel' });
    let abo = await reg.pushManager.getSubscription();
    if (abo && alsText(abo.options.applicationServerKey) !== schluessel) {
      await abo.unsubscribe();
      abo = null;
    }
    abo ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: schluessel });
    const { endpoint, keys } = abo.toJSON();
    await rufen('push', { was: 'anmelden', endpunkt: endpoint, p256dh: keys?.p256dh, auth: keys?.auth });
    setzeUeberServer(true);
    return 'an';
  } catch {
    // Dann meldet sich die App wie bisher selbst, solange sie offen ist.
    setzeUeberServer(false);
    return 'aus';
  }
}

export async function pushAbmelden(): Promise<void> {
  const abo = await (await registrierung())?.pushManager.getSubscription();
  if (!abo) return;
  // Ohne Netz bleibt das Gerät beim Server stehen; das Abo hier ist trotzdem
  // weg, und der nächste Versand räumt es dort ab.
  await rufen('push', { was: 'abmelden', endpunkt: abo.endpoint }).catch(() => {});
  await abo.unsubscribe();
}
