// google.ts — am iPhone kommen Google-Kalender über die Accounts von iOS; verbinden
// muss man dort nichts. Die Web-App nimmt google.web.ts.
import type { DeviceCalendar, DeviceEvent } from '@/lib/deviceCalendar';

export const googleKalender = (): DeviceCalendar[] => [];
export const googleListe = async (_from: Date, _to: Date): Promise<DeviceEvent[]> => [];
