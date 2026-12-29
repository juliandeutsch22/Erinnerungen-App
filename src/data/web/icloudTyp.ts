// icloudTyp.ts — der Stand des iPhone-Kalenders.
import { create } from 'zustand';

import { type DavStand, LEER } from './davTyp';

export const useIcloud = create<DavStand>(() => LEER);
