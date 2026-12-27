// server.ts — auf dem iPhone gibt es keinen Server: der Bestand liegt dort im
// Gerät. Die Web-App nimmt server.web.ts; so kommt der Supabase-Client gar
// nicht erst in die iPhone-App.
import type { SupabaseClient } from '@supabase/supabase-js';

import type { Server } from './serverTyp';

export const server: Server | null = null;
export const supabase: SupabaseClient | null = null;
