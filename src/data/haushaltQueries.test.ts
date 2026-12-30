jest.mock('@/data/kvStorage', () => ({ kvStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } }));
jest.mock('@/lib/photos', () => ({ deleteStoredPhoto: jest.fn() }));

import { alleVorkommen, belegeVon, type BuchungFelder } from '@/lib/haushalt';
import { angebotNachAbhaken, buchungAusAufgabe } from '@/lib/haushaltAufgabe';
import { deleteStoredPhoto } from '@/lib/photos';
import { useSettings } from '@/theme/settings.store';

import { InMemoryBuchungRepository } from './BuchungRepository';
import { buchungAnlegen, buchungEntfernen, buchungSchrittTun, haushaltStand } from './haushaltQueries';
import { __setBuchungRepositoryForTests, __setPhotoRepositoryForTests, getBuchungRepository, getPhotoRepository } from './index';
import { InMemoryPhotoRepository } from './PhotoRepository';
import type { Buchung, Task } from './types';

beforeEach(() => {
  __setBuchungRepositoryForTests(new InMemoryBuchungRepository());
  __setPhotoRepositoryForTests(new InMemoryPhotoRepository());
  useSettings.setState({ haushalt: true });
});
afterEach(() => {
  __setBuchungRepositoryForTests(null);
  __setPhotoRepositoryForTests(null);
});

const alle = () => getBuchungRepository().getAll();
/** Was im Buch steht, Mal für Mal — daran muss ein Rückgängig gemessen werden. */
const male = async () => alleVorkommen(await alle(), '2026-01-01', '2026-06-30').map((v) => `${v.tag} ${v.betrag}`).reverse();
const miete = (): Promise<Buchung> => buchungAnlegen({ betrag: 800, art: 'aus', titel: ' Miete ', kategorie: 'wohnen', datum: '2026-01-31', rrule: 'monthly' });
const felder = (b: Buchung, o: Partial<BuchungFelder>): BuchungFelder => ({ betrag: b.betrag, art: b.art, titel: b.titel, kategorie: b.kategorie, datum: b.datum, rrule: b.rrule, bis: b.bis, notiz: null, personId: null, listId: null, taskId: null, ...o });
const VOLL = ['2026-01-31 800', '2026-02-28 800', '2026-03-31 800', '2026-04-30 800', '2026-05-31 800', '2026-06-30 800'];

it.each([
  ['nur ein Mal', (b: Buchung) => buchungSchrittTun(b, { was: 'mal', tag: '2026-02-28', betrag: 5 }), { 1: '2026-02-28 5' }, 1],
  ['ein Mal löst sich', (b: Buchung) => buchungSchrittTun(b, { was: 'malAnders', tag: '2026-02-28', felder: felder(b, { datum: '2026-03-02', betrag: 7 }) }), { 1: '2026-03-02 7' }, 2],
  ['ab einem Mal', (b: Buchung) => buchungSchrittTun(b, { was: 'ab', v: { buchung: b, tag: '2026-05-31', soll: '2026-05-31', betrag: 800 }, felder: felder(b, { datum: '2026-05-31', betrag: 9 }) }), { 4: '2026-05-31 9', 5: '2026-06-30 9' }, 2],
  ['beenden', (b: Buchung) => buchungSchrittTun(b, { was: 'beenden', tag: '2026-06-30' }), { 5: undefined }, 1],
])('%s — und zurück steht alles wie vorher da', async (_n, tun, anders, anzahl) => {
  const b = await miete();
  expect(b.titel).toBe('Miete');
  expect(await male()).toEqual(VOLL);
  const zurueck = await tun(b);
  expect(await male()).toEqual(VOLL.flatMap((v, i) => (i in anders ? ((anders as Record<number, string | undefined>)[i] ?? []) : v)));
  expect(await alle()).toHaveLength(anzahl);
  await zurueck();
  expect(await male()).toEqual(VOLL);
  expect(await alle()).toHaveLength(1);
});

it('endgültig löschen nimmt die Fotos der Belege mit, fremde bleiben', async () => {
  const b = await miete();
  await getPhotoRepository().restore([['f1', belegeVon(b.id)], ['f2', 'termin']].map(([id, eventId]) => ({ id, eventId, uri: `u-${id}`, addedAt: '' })));
  await buchungEntfernen(b.id);
  expect(await alle()).toEqual([]);
  expect((await getPhotoRepository().getAll()).map((f) => f.id)).toEqual(['f2']);
  expect(deleteStoredPhoto).toHaveBeenCalledTimes(1);
  expect(deleteStoredPhoto).toHaveBeenCalledWith('u-f1');
});

it('für den Assistenten: ausgeschaltet gibt es nichts, Gelöschtes nie', async () => {
  const b = await miete();
  expect((await haushaltStand())?.buchungen).toHaveLength(1);
  await getBuchungRepository().update(b.id, { deletedAt: 'x' });
  expect((await haushaltStand())?.buchungen).toEqual([]);
  useSettings.setState({ haushalt: false });
  expect(await haushaltStand()).toBeUndefined();
});

describe('aus einer Aufgabe', () => {
  const t = (title: string, o: Partial<Task> = {}) => ({ id: 't', title, listId: 'l', personId: 'p', rrule: null, ...o }) as Task;
  it('nimmt Betrag, Titel und Verknüpfungen mit', () => {
    expect(buchungAusAufgabe(t('Stromrechnung 84,20 € zahlen'), '2026-12-29')).toEqual({ betrag: 8420, art: 'aus', titel: 'Stromrechnung', datum: '2026-12-29', personId: 'p', listId: 'l', taskId: 't' });
    expect(buchungAusAufgabe(t('Überweisen', { listId: 'default' }), '2026-12-29')).toMatchObject({ betrag: undefined, titel: 'Überweisen', listId: null });
  });
  it('bietet das Eintragen nur an, wenn es etwas einzutragen gibt', async () => {
    expect((await angebotNachAbhaken(t('Rechnung 80 €')))?.label).toBe('Eintragen');
    expect(await angebotNachAbhaken(t('Rechnung holen'))).toBeUndefined();
    await buchungAnlegen({ betrag: 1, art: 'aus', titel: 'x', kategorie: 'x', datum: '2026-01-01', taskId: 't' });
    expect(await angebotNachAbhaken(t('Rechnung 80 €'))).toBeUndefined();
    expect((await angebotNachAbhaken(t('Miete 80 €', { rrule: 'monthly' })))?.label).toBe('Eintragen');
    useSettings.setState({ haushalt: false });
    expect(await angebotNachAbhaken(t('Miete 80 €', { rrule: 'monthly' }))).toBeUndefined();
  });
});
