// Was die Anmeldung bei Google in der App auslöst: der Merker über die
// Seitenwechsel hinweg, die Vorauswahl der Kalender, das Ziel für Neues.
import 'fake-indexeddb/auto';

import { useSettings } from '@/theme/settings.store';

const merker = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => merker.get(k) ?? null, setItem: (k: string, v: string) => void merker.set(k, v), removeItem: (k: string) => void merker.delete(k) },
});
const wege: string[] = [];
Object.assign(globalThis, { window: Object.assign(globalThis.window ?? {}, { matchMedia: () => ({ matches: false }), location: { assign: (u: string) => wege.push(u) } }) });

let mockAntwort: object = {};
const mockGefragt: object[] = [];
jest.mock('@/data/kvStorage', () => ({ kvStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } }));
jest.mock('./server.web', () => ({
  rufen: async (_: string, d: object) => {
    mockGefragt.push(d);
    return mockAntwort;
  },
}));

import { LEER } from './davTyp';
import { zielVon } from './fremde.web';
import { ausDatei, googleAnmelden } from './googleKonto.web';
import { useGoogleKonto } from './googleKontoTyp';

const k = (id: string, mehr = {}) => ({ id, name: id, farbe: null, schreibbar: true, marke: null, ...mehr });

beforeEach(() => {
  merker.clear();
  useGoogleKonto.setState(LEER);
  useSettings.setState({ icloudAus: ['x'] });
});

it('beim ersten Verbinden beginnt Ausgeblendetes ausgeblendet, danach nie wieder', async () => {
  mockAntwort = { url: 'https://accounts.google.com/x' };
  expect(await googleAnmelden({ id: 'a', geheim: 'b' })).toBeNull();
  expect([wege.at(-1), mockGefragt.at(-1)]).toEqual(['https://accounts.google.com/x', { was: 'anmelden', eigenes: false, id: 'a', geheim: 'b' }]);
  useGoogleKonto.setState({ benutzer: 'ich@gmail.com', kalender: [k('haupt'), k('alt', { leise: true })] });
  expect(useSettings.getState().icloudAus).toEqual(['x', 'alt']);
  useSettings.setState({ icloudAus: [] });
  useGoogleKonto.setState({ zuletzt: 5 });
  expect(useSettings.getState().icloudAus).toEqual([]);
  // Neu angemeldet, weil Google die alte nicht mehr nahm: die Schalter bleiben.
  await googleAnmelden(null);
  useGoogleKonto.setState({ zuletzt: 6 });
  expect(merker.size).toBe(1);
  useGoogleKonto.setState({ zuletzt: Date.now() + 1 });
  expect([merker.size, useSettings.getState().icloudAus]).toEqual([0, []]);
});

it('Falsches sagt, woran es liegt, und geht nirgendwohin', async () => {
  const vorher = wege.length;
  mockAntwort = { fehler: 'id' };
  expect(await googleAnmelden({ id: 'x', geheim: 'y' })).toMatch(/Client-ID/);
  mockAntwort = { fehler: 'geheim' };
  expect(await googleAnmelden({ id: 'x', geheim: 'y' })).toMatch(/Clientschlüssel/);
  expect([wege.length, merker.size]).toEqual([vorher, 0]);
});

it('liest die Zugangsdaten aus Googles JSON-Datei', () => {
  expect(ausDatei('{"web":{"client_id":"i","project_id":"p","client_secret":"s"}}')).toEqual({ id: 'i', geheim: 's' });
  expect([ausDatei('i.apps.googleusercontent.com'), ausDatei('{}'), ausDatei('7'), ausDatei('null')]).toEqual([null, null, null, null]);
});

it('Neues kommt dorthin, wo man es will: Gewähltes, iPhone, Google, Stoa', () => {
  const iphone = [k('/1/arbeit/'), k('/1/home/')];
  const google = [k('g1', { schreibbar: false }), k('g2')];
  expect(zielVon([...iphone, ...google], '', [])).toBe('/1/home/');
  expect(zielVon([...iphone, ...google], 'g2', [])).toBe('g2');
  expect(zielVon([...iphone, ...google], 'g1', [])).toBe('/1/home/');
  expect(zielVon(google, '', [])).toBe('g2');
  expect(zielVon(google, 'g2', ['g2'])).toBeNull();
  expect(zielVon([...iphone, ...google], 'stoa', [])).toBeNull();
});
