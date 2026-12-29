// server.ts — einen Server gibt es nur in der Web-App. Das iPhone behält alles im
// Gerät. Die Web-App nimmt server.web.ts; so kommt der Firebase-Client gar
// nicht erst in den iPhone-Bau.
import { type Server, ServerFehler } from './serverTyp';

export const server: Server | null = null;
export const auth = null;
export const sitzungDa = (): boolean => false;
export const beiNeuemStand = (_uid: string, _tun: () => void): void => {};
export const rufen = <T = unknown>(_name: 'aendern' | 'plan' | 'push' | 'icloud' | 'google' | 'googleKonto', _daten: object): Promise<T> =>
  Promise.reject(new ServerFehler('netz', 'kein Server'));
