// push.web.ts — dieser Browser darf vom Server geweckt werden.
import { supabase } from '@/data/web/server';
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
    if (mitteilungsStand() !== 'erlaubt' || !supabase) return 'aus';
    const reg = await registrierung();
    if (!reg) return 'aus';
    const { data, error } = await supabase.functions.invoke<{ schluessel: string }>('mitteilungen', { body: {} });
    if (error || !data) throw new Error('kein Schlüssel');
    let abo = await reg.pushManager.getSubscription();
    if (abo && alsText(abo.options.applicationServerKey) !== data.schluessel) {
      await abo.unsubscribe();
      abo = null;
    }
    abo ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: data.schluessel });
    const { endpoint, keys } = abo.toJSON();
    const { error: e2 } = await supabase.rpc('push_anmelden', { p_endpunkt: endpoint, p_p256dh: keys?.p256dh, p_auth: keys?.auth });
    if (e2) throw new Error(e2.message);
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
  await supabase?.rpc('push_abmelden', { p_endpunkt: abo.endpoint });
  await abo.unsubscribe();
}
