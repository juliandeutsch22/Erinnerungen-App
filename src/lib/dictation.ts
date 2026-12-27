// dictation.ts — On-Device-Diktat (expo-speech-recognition). Die Stimme wird
// AUF DEM GERÄT zu Text (Apples Speech-Framework); nur der Text geht weiter in
// den bestehenden Assistenten-/QuickAdd-Fluss — kein Audio verlässt das Gerät,
// keine KI-Änderung. Lazy require, damit der Web-Bundle das native Modul nicht
// zieht. Im Web gibt es KEIN Diktat: die Spracherkennung der Browser schickt
// den Ton an deren Hersteller, und ein Knopf, der nur so tut, wäre schlimmer als
// keiner. (Die Bildschirmtastatur am Telefon hat ihre eigene Diktiertaste.)
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

const native = Platform.OS === 'ios' || Platform.OS === 'android';
// Im Web nur für die Browser-Tour sichtbar, die ein Transkript hineinreicht
// (`__stoaDictationDemo`, vor dem Laden gesetzt).
export const dictationAvailable =
  native || (Platform.OS === 'web' && (globalThis as { __stoaDictationDemo?: unknown }).__stoaDictationDemo !== undefined);

type SpeechModule = {
  ExpoSpeechRecognitionModule: {
    start: (opts: Record<string, unknown>) => void;
    stop: () => void;
    requestPermissionsAsync: () => Promise<{ granted: boolean }>;
    addListener: (event: string, cb: (e: unknown) => void) => { remove: () => void };
    isRecognitionAvailable?: () => boolean;
  };
};

let cached: SpeechModule | null = null;
function mod(): SpeechModule {
  if (!cached) cached = require('expo-speech-recognition') as SpeechModule;
  return cached;
}

type ResultEvent = { results?: { transcript?: string }[]; isFinal?: boolean };

/**
 * Nur für die Web-Vorschau: Ist `globalThis.__stoaDictationDemo` ein Text, wird
 * er als Transkript geliefert. Der Browser kann Apples Spracherkennung nicht
 * nachstellen — ohne diese Naht endet die Browser-Tour des Sprach-Zugriffs beim
 * „ich höre zu", und der Weg dahinter (sortieren, ändern, übernehmen) wäre nur
 * behauptet statt geprüft. Ist nichts gesetzt, bleibt die Vorschau exakt wie
 * bisher stumm; nativ hat das keinerlei Wirkung.
 */
function webDemoTranscript(): string {
  const g = globalThis as { __stoaDictationDemo?: unknown };
  return typeof g.__stoaDictationDemo === 'string' ? g.__stoaDictationDemo : '';
}

/**
 * Diktat-Steuerung für ein Textfeld. `onStart` merkt sich den Feldstand, bevor
 * gesprochen wird; `onText` liefert das (kumulative) Transkript der laufenden
 * Äußerung — der Aufrufer hängt es an den gemerkten Stand. Nativ echt; im Web
 * nur der sichtbare „hört zu"-Zustand ohne echte Erkennung.
 */
export function useDictation(opts: { onStart?: () => void; onText: (transcript: string, final: boolean) => void }) {
  const { onStart, onText } = opts;
  const [listening, setListening] = useState(false);
  // true, sobald die Mikrofon-/Erkennungs-Berechtigung verweigert wurde — der
  // Aufrufer kann dann einen Hinweis zeigen (Zusatzinfo, ändert nichts am Rest).
  const [denied, setDenied] = useState(false);
  const subs = useRef<{ remove: () => void }[]>([]);

  const cleanup = useCallback(() => {
    subs.current.forEach((s) => s.remove());
    subs.current = [];
  }, []);

  // Beim Verlassen des Screens die laufende native Erkennung WIRKLICH beenden —
  // sonst bliebe das Mikrofon heiß und die Audio-Session offen. Nur Listener zu
  // entfernen genügt nicht. Empty-Dep: läuft ausschließlich beim Unmount.
  useEffect(
    () => () => {
      if (native) {
        try {
          mod().ExpoSpeechRecognitionModule.stop();
        } catch {
          /* nicht aktiv */
        }
      }
      subs.current.forEach((s) => s.remove());
      subs.current = [];
    },
    [],
  );

  const stop = useCallback(() => {
    if (native) {
      try {
        mod().ExpoSpeechRecognitionModule.stop();
      } catch {
        /* schon gestoppt */
      }
    }
    cleanup();
    setListening(false);
  }, [cleanup]);

  const start = useCallback(async () => {
    onStart?.();
    if (!native) {
      // Web-Vorschau: nur der visuelle Zustand, keine echte Erkennung.
      setListening(true);
      const demo = webDemoTranscript();
      if (demo) setTimeout(() => onText(demo, false), 150);
      return;
    }
    try {
      const M = mod().ExpoSpeechRecognitionModule;
      const perm = await M.requestPermissionsAsync();
      if (!perm.granted) {
        setDenied(true);
        return;
      }
      setDenied(false);
      cleanup();
      subs.current.push(
        M.addListener('result', (raw) => {
          const e = raw as ResultEvent;
          const transcript = e.results?.[0]?.transcript ?? '';
          onText(transcript, e.isFinal === true);
        }),
      );
      subs.current.push(M.addListener('end', () => setListening(false)));
      subs.current.push(M.addListener('error', () => setListening(false)));
      // de-DE, Zwischenergebnisse live, eine Äußerung (endet nach Sprechpause).
      M.start({ lang: 'de-DE', interimResults: true, continuous: false, requiresOnDeviceRecognition: false });
      setListening(true);
    } catch {
      setListening(false);
    }
  }, [cleanup, onStart, onText]);

  const toggle = useCallback(() => {
    if (listening) stop();
    else void start();
  }, [listening, start, stop]);

  return { available: dictationAvailable, listening, denied, toggle };
}
