// icloud.ts — auf dem iPhone kommt der Kalender aus EventKit; verbinden muss man
// dort nichts. Die Web-App nimmt icloud.web.ts — so bleibt iCalendar aus dem
// iPhone-Bau heraus.
import type { DeviceCalendar, DeviceEvent, EventDraft } from '@/lib/deviceCalendar';

export const icloudKalender = async (): Promise<DeviceCalendar[]> => [];
export const icloudListe = async (_from: Date, _to: Date): Promise<DeviceEvent[]> => [];
export const icloudNeu = async (_kalender: string, _d: EventDraft): Promise<string | null> => null;
export const icloudWeg = async (_ev: DeviceEvent): Promise<(() => Promise<void>) | null> => null;
/** Der Kalender, in den Neues kommt; null = der eigene von Stoa. */
export const neuesKommtIn = async (): Promise<string | null> => null;
