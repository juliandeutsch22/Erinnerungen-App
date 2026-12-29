// tagQueries.ts — einen Tag überall umbenennen oder entfernen: an Aufgaben, im
// Text der Notizen, in intelligenten Ordnern und in gespeicherten Filtern.
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { tagErsetzen } from '@/lib/notizForm';
import { notizTags } from '@/lib/tags';
import { rememberUndo } from '@/lib/undo';
import { useSettings } from '@/theme/settings.store';

import { getFolderRepository, getNoteRepository, getTaskRepository } from './index';

const tausche = (tags: string[], alt: string, neu: string | null): string[] => [...new Set(tags.flatMap((t) => (t === alt ? (neu ? [neu] : []) : [t])))];

/** Liefert den Weg zurück. */
export async function tagAendern(alt: string, neu: string | null): Promise<() => Promise<void>> {
  const zurueck: (() => Promise<void>)[] = [];
  const [tasks, notes, folders] = [getTaskRepository(), getNoteRepository(), getFolderRepository()];
  for (const t of await tasks.getAll()) {
    if (!t.tags?.includes(alt)) continue;
    await tasks.update(t.id, { tags: tausche(t.tags, alt, neu) });
    zurueck.push(() => tasks.update(t.id, { tags: t.tags }));
  }
  for (const n of await notes.getAll()) {
    if (!notizTags(n).includes(alt)) continue;
    const body = tagErsetzen(n.body, alt, neu);
    await notes.update(n.id, { body });
    // Inzwischen weitergeschrieben? Dann bleibt das Neue stehen.
    zurueck.push(async () => {
      const da = (await notes.getAll()).find((x) => x.id === n.id);
      if (da?.body === body) await notes.update(n.id, { body: n.body });
    });
  }
  for (const f of await folders.getAll()) {
    if (!f.smart?.tags?.includes(alt)) continue;
    const smart = f.smart;
    await folders.update(f.id, { smart: { ...smart, tags: tausche(smart.tags!, alt, neu) } });
    zurueck.push(() => folders.update(f.id, { smart }));
  }
  const filter = useSettings.getState().savedFilters;
  if (filter.some((f) => f.tags.includes(alt))) {
    useSettings.getState().setSavedFilters(filter.map((f) => (f.tags.includes(alt) ? { ...f, tags: tausche(f.tags, alt, neu) } : f)));
    zurueck.push(async () => useSettings.getState().setSavedFilters(filter));
  }
  return async () => {
    for (const z of zurueck) await z();
  };
}

export function useTagAendern() {
  const qc = useQueryClient();
  const auffrischen = () => void qc.invalidateQueries();
  return useMutation({
    mutationFn: async ({ alt, neu }: { alt: string; neu: string | null }) => {
      const zurueck = await tagAendern(alt, neu);
      rememberUndo(neu ? `#${alt} heißt jetzt #${neu}` : `#${alt} entfernt`, async () => {
        await zurueck();
        auffrischen();
      });
    },
    onSuccess: auffrischen,
  });
}
