jest.mock('@/data/kvStorage', () => ({ kvStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } }));

import { useSettings } from '@/theme/settings.store';

import { InMemoryFolderRepository } from './FolderRepository';
import { __setFolderRepositoryForTests, __setNoteRepositoryForTests, __setTaskRepositoryForTests, getFolderRepository, getNoteRepository, getTaskRepository } from './index';
import { InMemoryNoteRepository } from './NoteRepository';
import { InMemoryTaskRepository } from './TaskRepository';
import { tagAendern } from './tagQueries';
import type { Note, Task } from './types';

beforeEach(async () => {
  __setFolderRepositoryForTests(new InMemoryFolderRepository());
  __setNoteRepositoryForTests(new InMemoryNoteRepository());
  __setTaskRepositoryForTests(new InMemoryTaskRepository());
  await getTaskRepository().create({ id: 't', title: 'A', tags: ['garten', 'haus'], subtasks: [] } as unknown as Task);
  for (const [id, body] of [['n', 'Beet #Garten'], ['m', 'Ohne']]) await getNoteRepository().create({ id, body, deletedAt: null } as unknown as Note);
  await getFolderRepository().create({ id: 'f', name: 'Grün', parentId: null, smart: { alle: true, tags: ['garten'] }, sort: 0, createdAt: '' });
  useSettings.setState({ savedFilters: [{ id: 's', name: 'F', tags: ['garten'] }] as never });
});
afterEach(() => {
  __setFolderRepositoryForTests(null);
  __setNoteRepositoryForTests(null);
  __setTaskRepositoryForTests(null);
  useSettings.setState({ savedFilters: [] });
});

const stand = async () => ({
  aufgabe: (await getTaskRepository().getAll())[0].tags,
  notizen: Object.fromEntries((await getNoteRepository().getAll()).map((n) => [n.id, n.body])),
  ordner: (await getFolderRepository().getAll())[0].smart?.tags,
  filter: useSettings.getState().savedFilters[0].tags,
});

it('benennt einen Tag überall um — und ganz zurück', async () => {
  const vorher = await stand();
  const zurueck = await tagAendern('garten', 'haus');
  expect(await stand()).toEqual({ aufgabe: ['haus'], notizen: { n: 'Beet #haus', m: 'Ohne' }, ordner: ['haus'], filter: ['haus'] });
  await zurueck();
  expect(await stand()).toEqual(vorher);
});

it('lässt beim Zurücknehmen stehen, was inzwischen geschrieben wurde', async () => {
  const zurueck = await tagAendern('garten', null);
  await getNoteRepository().update('n', { body: 'Neu' });
  await zurueck();
  expect((await stand()).notizen.n).toBe('Neu');
});
