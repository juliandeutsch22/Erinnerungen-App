// listMeta.ts — kuratierte Icon- und Farbauswahl für Listen. Gespeichert wird
// eine Kennung aus sechs, gezeigt wird ihr Ton im aktuellen Farbsatz.
import {
  Book,
  Briefcase,
  Dumbbell,
  Gift,
  Heart,
  House,
  Inbox,
  type LucideIcon,
  PawPrint,
  Plane,
  ShoppingCart,
  Star,
  Utensils,
} from 'lucide-react-native';

export const LIST_ICONS: Record<string, LucideIcon> = {
  inbox: Inbox,
  'shopping-cart': ShoppingCart,
  briefcase: Briefcase,
  house: House,
  heart: Heart,
  star: Star,
  book: Book,
  gift: Gift,
  plane: Plane,
  dumbbell: Dumbbell,
  utensils: Utensils,
  'paw-print': PawPrint,
};

export function listIcon(name: string): LucideIcon {
  return LIST_ICONS[name] ?? Inbox;
}

/** Die gespeicherten Kennungen. Sie sehen aus wie Farben, weil sie bis v1.81 auch
 *  so gezeigt wurden; sie bleiben, damit weder der Bestand noch ein altes Backup
 *  umgeschrieben werden muss. */
export const LIST_COLORS = ['#2B5FA6', '#1F4467', '#4E8296', '#7E8C5C', '#5C6B42', '#B08A3C'] as const;

/** Kennung → [hell, dunkel]. Jeder Ton trägt mindestens 3 : 1 auf dem Blatt. */
export const LISTEN_TON: Record<string, readonly [string, string]> = {
  '#2B5FA6': ['#0F4552', '#7CC4D2'], // Petrol
  '#1F4467': ['#34507A', '#9DB4DE'], // Tinte
  '#4E8296': ['#2F8799', '#4FA9BA'], // Wasser
  '#7E8C5C': ['#6E8A7A', '#A3BFAF'], // Salbei
  '#5C6B42': ['#5A6D72', '#9FB5BA'], // Schiefer
  '#B08A3C': ['#94570A', '#E2A54A'], // Messing
};
