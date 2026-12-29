import 'fake-indexeddb/auto';

import { flicke, hole, meldeFremdes, schreibe, setzeKonto } from '@/data/web/idb';
import { useSettings } from '@/theme/settings.store';

import { einstellungenVerbinden } from './einstellungenKonto';

jest.mock('@/data/kvStorage', () => ({ kvStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } }));

const eintrag = () => hole<Record<string, unknown>>('einstellungen', 'app');
const ruhe = (ms = 40) => new Promise((r) => setTimeout(r, ms));

it('Einstellungen gehen hin und zurück — der Gemini-Schlüssel nie', async () => {
  await setzeKonto('konto');
  useSettings.getState().setGeminiApiKey('geheim');
  useSettings.getState().setSummaryTime('07:00');
  const ende = await einstellungenVerbinden();
  expect(await eintrag()).toMatchObject({ summaryTime: '07:00' });

  useSettings.getState().setDayIntention('2026-01-01', 'Ruhe');
  await ruhe();
  expect(await eintrag()).toMatchObject({ 'ausrichtung:2026-01-01': { text: 'Ruhe', done: false } });
  expect(JSON.stringify(await eintrag())).not.toContain('geheim');

  // Ein anderes Gerät
  await flicke('einstellungen', 'app', { summaryTime: '10:00', 'ausrichtung:2026-01-02': { text: 'Mut', done: true } } as never);
  meldeFremdes();
  await ruhe(250);
  expect(useSettings.getState()).toMatchObject({ summaryTime: '10:00', geminiApiKey: 'geheim' });
  expect(Object.keys(useSettings.getState().dayIntentions)).toEqual(['2026-01-01', '2026-01-02']);

  useSettings.getState().setDayIntention('2026-01-01', '');
  await ruhe();
  expect((await eintrag())?.['ausrichtung:2026-01-01']).toBeUndefined();
  meldeFremdes();
  await ruhe(250);
  expect(Object.keys(useSettings.getState().dayIntentions)).toEqual(['2026-01-02']);
  ende();
});

it('Erinnerungen an Termine reisen einzeln mit, und Unbekanntes bleibt stehen', async () => {
  await setzeKonto('konto2');
  useSettings.setState({ terminVorgabe: 30, terminErinnerungen: {} });
  await schreibe('einstellungen', [{ id: 'app', terminVorgabe: 60, 'erinnerung:a': 5, 'erinnerung:b': null, ausDerZukunft: 1 } as never]);
  const ende = await einstellungenVerbinden();
  await ruhe();
  expect(useSettings.getState()).toMatchObject({ terminVorgabe: 60, terminErinnerungen: { a: 5, b: null } });

  useSettings.getState().setTerminErinnerung('a', undefined);
  useSettings.getState().setTerminErinnerung('c', 120);
  await ruhe();
  expect(await eintrag()).toMatchObject({ 'erinnerung:b': null, 'erinnerung:c': 120, ausDerZukunft: 1 });
  expect((await eintrag())?.['erinnerung:a']).toBeUndefined();
  ende();
});
