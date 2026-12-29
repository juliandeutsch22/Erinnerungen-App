// zugeklappt.ts — welche Abschnitte einer Notiz zu sind. Nur auf diesem Gerät: es
// ist Blickführung, kein Inhalt.
import { kvStorage } from '@/data/kvStorage';

const SCHLUESSEL = 'stoa.zugeklappt';
const HOECHSTENS = 100;

async function lies(): Promise<Record<string, string[]>> {
  try {
    return JSON.parse((await kvStorage.getItem(SCHLUESSEL)) ?? '{}') as Record<string, string[]>;
  } catch {
    return {};
  }
}

export const zugeklappt = async (noteId: string): Promise<string[]> => (await lies())[noteId] ?? [];

export async function merkeZugeklappt(noteId: string, zu: string[]): Promise<void> {
  const { [noteId]: _alt, ...rest } = await lies();
  void _alt;
  await kvStorage.setItem(SCHLUESSEL, JSON.stringify(Object.fromEntries([...Object.entries(rest).slice(1 - HOECHSTENS), ...(zu.length > 0 ? [[noteId, zu]] : [])])));
}
