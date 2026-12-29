// folderQueries.ts — Ordner für Notizen: lesen, anlegen, umräumen, löschen.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useDocuments } from '@/data/documentQueries';
import { notesKey } from '@/data/noteQueries';
import { useAllPhotos } from '@/data/photoQueries';
import { darunter, notizZuAnhang } from '@/lib/ordnerLogic';
import { rememberUndo } from '@/lib/undo';

import { getFolderRepository, getNoteRepository } from './index';
import { newId, type Note, type NoteFolder, type OrdnerRegeln } from './types';

export const foldersKey = ['note-folders'] as const;

export function useFolders() {
  return useQuery<NoteFolder[]>({ queryKey: foldersKey, queryFn: () => getFolderRepository().getAll() });
}

/** Notizen mit Fotos oder Dokumenten. */
export function useMitAnhang(): Set<string> {
  const { data: photos } = useAllPhotos();
  const { data: docs } = useDocuments();
  return useMemo(() => new Set([...(photos ?? []), ...(docs ?? [])].flatMap((x) => notizZuAnhang(x.eventId) ?? [])), [photos, docs]);
}

function useAuffrischen() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: foldersKey });
    void qc.invalidateQueries({ queryKey: notesKey });
  };
}

export function useCreateFolder() {
  const auffrischen = useAuffrischen();
  return useMutation({
    mutationFn: async (input: { name: string; parentId?: string | null; smart?: OrdnerRegeln | null }) => {
      const folder: NoteFolder = {
        id: newId(),
        name: input.name.trim(),
        parentId: input.parentId ?? null,
        smart: input.smart ?? null,
        sort: Date.now(),
        createdAt: new Date().toISOString(),
      };
      await getFolderRepository().create(folder);
      return folder;
    },
    onSuccess: auffrischen,
  });
}

export function useUpdateFolder() {
  const auffrischen = useAuffrischen();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<Omit<NoteFolder, 'id'>> }) => getFolderRepository().update(id, patch),
    onSuccess: auffrischen,
  });
}

/**
 * Löscht einen Ordner und liefert den Weg zurück. `mitInhalt`: alles darunter geht
 * mit, die Notizen in den Papierkorb. Sonst rückt der Inhalt eine Stufe hinauf.
 */
export async function ordnerLoeschen(id: string, mitInhalt: boolean): Promise<() => Promise<void>> {
  const folders = getFolderRepository();
  const notes = getNoteRepository();
  const alle = await folders.getAll();
  const ziel = alle.find((f) => f.id === id);
  if (!ziel) return async () => {};
  const weg = mitInhalt ? [ziel, ...darunter(alle, id)] : [ziel];
  const wegIds = new Set(weg.map((f) => f.id));
  const zurueck: (() => Promise<void>)[] = [];
  const jetzt = new Date().toISOString();
  for (const n of await notes.getAll()) {
    if (!n.folderId || !wegIds.has(n.folderId)) continue;
    const vorher: Partial<Note> = mitInhalt ? { deletedAt: n.deletedAt } : { folderId: n.folderId };
    // Was schon im Papierkorb lag, behält seine Frist.
    if (mitInhalt && n.deletedAt) continue;
    await notes.update(n.id, mitInhalt ? { deletedAt: jetzt } : { folderId: ziel.parentId });
    zurueck.push(() => notes.update(n.id, vorher));
  }
  if (!mitInhalt) {
    for (const f of alle) {
      if (f.parentId !== id) continue;
      await folders.update(f.id, { parentId: ziel.parentId });
      zurueck.push(() => folders.update(f.id, { parentId: id }));
    }
  }
  for (const f of weg) await folders.remove(f.id);
  return async () => {
    for (const f of weg) await folders.create(f);
    for (const z of zurueck) await z();
  };
}

export function useDeleteFolder() {
  const auffrischen = useAuffrischen();
  return useMutation({
    mutationFn: async ({ folder, mitInhalt }: { folder: NoteFolder; mitInhalt: boolean }) => {
      const zurueck = await ordnerLoeschen(folder.id, mitInhalt);
      rememberUndo(`Ordner „${folder.name}“ gelöscht`, async () => {
        await zurueck();
        auffrischen();
      });
    },
    onSuccess: auffrischen,
  });
}
