// schrift.ts — DM Sans für Bedienung und Text, Source Serif 4 nur für Seiten-,
// Blatt- und Fenstertitel.
//
// Jede Stärke ist auf dem iPhone eine eigene Schrift: `fontWeight` neben einer
// geladenen Familie wirkt dort nicht oder fällt auf die Systemschrift zurück.
// Deshalb übersetzt `schnitt` das Gewicht in die passende Datei.
import { Platform } from 'react-native';

// Im Browser mit Ersatz, damit vor dem Laden nichts in Times erscheint.
const mit = (name: string, ersatz: string) => (Platform.OS === 'web' ? `${name}, ${ersatz}` : name);
const SANS = 'ui-sans-serif, system-ui, -apple-system, sans-serif';

export const Schrift = {
  text: mit('DMSans_400Regular', SANS),
  mittel: mit('DMSans_500Medium', SANS),
  kursiv: mit('DMSans_400Regular_Italic', SANS),
  fett: mit('DMSans_600SemiBold', SANS),
  titel: mit('SourceSerif4_400Regular', 'Georgia, serif'),
} as const;

export function schnitt(gewicht: string | number | undefined): string {
  const g = gewicht === 'bold' ? 700 : Number(gewicht ?? 400) || 400;
  return g >= 600 ? Schrift.fett : g >= 500 ? Schrift.mittel : Schrift.text;
}
