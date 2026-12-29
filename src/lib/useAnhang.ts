// useAnhang.ts — Fotos und Dokumente an eine Notiz hängen, aus dem Auswahlfenster,
// der Zwischenablage oder hineingezogen.
import { useAddDocument } from '@/data/documentQueries';
import { useAddPhotos } from '@/data/photoQueries';
import { bildVerkleinern, dateiAblegen, DateiZuGross } from '@/data/web/dateien';
import { pickAndStoreDocument } from '@/lib/documents';
import { hapticSuccess } from '@/lib/haptics';
import { anhangVon } from '@/lib/ordnerLogic';
import { pickAndStorePhotos, unlesbarText } from '@/lib/photos';
import { melde } from '@/lib/undo';

export function useAnhang(noteId: string) {
  const addPhotos = useAddPhotos();
  const addDocument = useAddDocument();
  const eventId = anhangVon(noteId);

  const versuche = async (tun: () => Promise<void>) => {
    try {
      await tun();
    } catch (e) {
      melde(e instanceof DateiZuGross ? e.message : 'Das ließ sich nicht anhängen — vielleicht ist der Speicher voll.');
    }
  };
  const fertig = (was: string) => {
    hapticSuccess();
    melde(was);
  };

  return {
    foto: () =>
      versuche(async () => {
        const { uris, unlesbar } = await pickAndStorePhotos();
        if (uris.length > 0) {
          await addPhotos.mutateAsync({ eventId, uris });
          fertig(uris.length === 1 ? 'Foto angehängt' : `${uris.length} Fotos angehängt`);
        }
        if (unlesbar > 0) melde(unlesbarText(unlesbar));
      }),
    dokument: () =>
      versuche(async () => {
        const d = await pickAndStoreDocument();
        if (!d) return;
        await addDocument.mutateAsync({ eventId, ...d });
        fertig(`„${d.name}“ angehängt`);
      }),
    dateien: (alle: File[]) =>
      versuche(async () => {
        const uris: string[] = [];
        let dokumente = 0;
        for (const f of alle) {
          const bild = f.type.startsWith('image/') ? await bildVerkleinern(f) : null;
          if (bild) uris.push(await dateiAblegen(bild, 'jpg'));
          else {
            const name = f.name || 'Datei';
            const ext = /\.([a-z0-9]{1,8})$/i.exec(name)?.[1].toLowerCase() ?? 'bin';
            await addDocument.mutateAsync({ eventId, name, uri: await dateiAblegen(f, ext) });
            dokumente += 1;
          }
        }
        if (uris.length > 0) await addPhotos.mutateAsync({ eventId, uris });
        const n = uris.length + dokumente;
        fertig(n === 1 ? (dokumente ? 'Dokument angehängt' : 'Foto angehängt') : `${n} Dateien angehängt`);
      }),
  };
}
