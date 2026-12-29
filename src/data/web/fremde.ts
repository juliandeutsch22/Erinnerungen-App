// fremde.ts — auf dem iPhone kommen alle Kalender aus EventKit; verbinden muss man
// dort nichts. Die Web-App nimmt fremde.web.ts — so bleibt iCalendar aus dem
// iPhone-Bau heraus.
import type { DeviceCalendar, DeviceEvent, EventDraft } from '@/lib/deviceCalendar';

export const fremdeKalender = (): DeviceCalendar[] => [];
export const fremdeListe = async (_from: Date, _to: Date): Promise<DeviceEvent[]> => [];
export const fremdNeu = async (_kalender: string, _d: EventDraft): Promise<string | null> => null;
export const fremdWeg = async (_ev: DeviceEvent): Promise<(() => Promise<void>) | null> => null;
/** Der Kalender, in den Neues kommt; null = der eigene von Stoa. */
export const neuesKommtIn = (): string | null => null;
