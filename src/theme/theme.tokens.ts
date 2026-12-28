// theme.tokens.ts — die Grundwerte. Eine Quelle für Farben, Schriftgrößen,
// Abstände, Radien und Schatten; im Komponenten-Code steht nie ein Hexwert.
//
// Seit v1.82 ist das die Designlinie von Senklot („Der Plan mit dem Lot", V11):
// Petrol auf Weiß, ein leises Raster, dünne Linien. Die Werte sind dieselben wie
// in dessen `src/index.css`. Die Regeln dazu stehen in AGENTS.md.

// Schriftgrößen nach Rolle: klein (Zähler, Einheit) · Begleittext · Inhalt ·
// Teil · Blatt · Seite. Unter 12 px steht nichts.
export const T = { xs: 12, sm: 13, md: 15, lg: 17, xl: 22, xxl: 28, hero: 30 } as const;

export const Spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 } as const;

// Radien nach Rolle: Kästchen 4 · Zeile und Marke 8 · Feld und Knopf 12 ·
// Blatt 16 · Insel und Fenster 24. `pill` nur für echte Kreise.
export const R = { xs: 4, sm: 8, md: 12, lg: 16, xl: 16, xxl: 24, pill: 999 } as const;

export const lightColors = {
  /** Petrol als Text, Symbol, Linie. */
  teal: '#0F4552',
  /** Petrol als FLÄCHE, darauf immer `auf`. Im Dunkeln sind das zwei Töne. */
  fill: '#0F4552',
  auf: '#FFFFFF',
  /** Fläche für Endgültiges beim Wischen. Rot färbt nie eine Fläche. */
  neutral: '#5A6D72',
  /** Nur Text und Symbol. */
  danger: '#B42318',
  warning: '#94570A',
  bg: '#FFFFFF',
  /** Blatt. */
  bg2: '#FFFFFF',
  /** Stiller Grund: Inseln, eingelassene Flächen. */
  bg3: '#F3F6F6',
  bg4: '#E9EEEF',
  chip: '#F3F6F6',
  chipBorder: '#DFE7E9',
  /** Auswahl trägt Ton UND Kontur. */
  auswahl: '#E4EEF0',
  auswahlKontur: '#A9C8CE',
  /** Eingabefeld. */
  sunk: '#FFFFFF',
  border: '#DFE7E9',
  border2: '#C2D2D5',
  border3: '#8FA5AA',
  text: '#13262C',
  text2: '#5A6D72',
  text3: '#5B6D72',
  /** Dunkle Fläche: Leiste und Meldung. */
  dunkel: '#0F3C47',
  dunkelWahl: '#1E4C57',
  dunkelText: '#C6DCE0',
  dunkelAkzent: '#7CC4D2',
  rasterNeben: '#E9F2F4',
  rasterHaupt: '#D1E3E8',
  schleier: 'rgba(12,28,32,0.42)',
};

export const darkColors: typeof lightColors = {
  teal: '#7CC4D2',
  fill: '#236C7B',
  auf: '#FFFFFF',
  neutral: '#4A6167',
  danger: '#F07A6E',
  warning: '#E2A54A',
  bg: '#0C1C20',
  bg2: '#12262B',
  bg3: '#0F2226',
  bg4: '#1A3036',
  chip: '#0F2226',
  chipBorder: '#22393F',
  auswahl: '#17343B',
  auswahlKontur: '#2F5A64',
  sunk: '#0F2226',
  border: '#22393F',
  border2: '#33515A',
  border3: '#5B7880',
  text: '#E5EFF0',
  text2: '#9FB5BA',
  text3: '#879CA1',
  dunkel: '#0A2F38',
  dunkelWahl: '#1B4550',
  dunkelText: '#9FB9BE',
  dunkelAkzent: '#7CC4D2',
  rasterNeben: '#0F2226',
  rasterHaupt: '#152C31',
  schleier: 'rgba(0,0,0,0.55)',
};

export type Colors = typeof lightColors;
export type ColorToken = keyof Colors;

// Schatten wirft nur, was wirklich über der Seite schwebt: Inseln, Fenster,
// Meldungen. Blätter, Felder und Zeilen haben keinen.
export const Shadow = {
  insel: { shadowColor: '#0F4552', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.14, shadowRadius: 12, elevation: 3 },
  fenster: { shadowColor: '#0F4552', shadowOffset: { width: 0, height: 7 }, shadowOpacity: 0.18, shadowRadius: 20, elevation: 6 },
} as const;
