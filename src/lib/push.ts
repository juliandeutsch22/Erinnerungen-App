// push.ts — Mitteilungen über den Server gibt es nur in der Web-App (push.web.ts).
export type PushStand = 'an' | 'aus';
export const pushEinrichten = async (): Promise<PushStand> => 'aus';
export const pushAbmelden = async (): Promise<void> => {};
