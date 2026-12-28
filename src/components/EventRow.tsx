// EventRow.tsx — kompakte Termin-Zeile (Kalender-Tab + Dashboard): Farbbalken
// des Quell-Kalenders, Titel, Zeit-Label, optionaler Foto-Indikator.
// Gesten wie die Aufgaben-Zeile (gleiche Sprache): Tap = bearbeiten,
// Swipe rechts = Fotos anhängen (Rückblick), Swipe links = bearbeiten.
import { ImageIcon, MapPin, NotebookPen, Paperclip, Pencil } from 'lucide-react-native';
import React, { useMemo, useRef } from 'react';
import { View } from 'react-native';
import ReanimatedSwipeable, { SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';

import { PressableScale } from '@/components/PressableScale';
import { SwipeActionSlide } from '@/components/SwipeActionSlide';
import { Type } from '@/components/Type';
import { useDocumentCounts } from '@/data/documentQueries';
import { useNotes } from '@/data/noteQueries';
import { useAddPhotos } from '@/data/photoQueries';
import { eventTimeLabel } from '@/lib/calendarLogic';
import type { DeviceCalendar, DeviceEvent } from '@/lib/deviceCalendar';
import { hapticSelect } from '@/lib/haptics';
import { photosAvailable, pickAndStorePhotos, unlesbarText } from '@/lib/photos';
import { melde } from '@/lib/undo';
import { useColors } from '@/theme/ThemeProvider';
import { useListenTon } from '@/theme/useListenTon';
import { R, Spacing } from '@/theme/theme.tokens';

export function EventRow({
  event,
  calendar,
  day,
  showCalendarName = true,
  photoCount = 0,
  onPress,
}: {
  event: DeviceEvent;
  calendar?: DeviceCalendar;
  /** Angezeigter Tag ('YYYY-MM-DD') — bestimmt das Zeit-Label bei mehrtägigen Terminen. */
  day: string;
  showCalendarName?: boolean;
  /** Anzahl angehängter Rückblick-Fotos (kleiner Teal-Indikator). */
  photoCount?: number;
  onPress: () => void;
}) {
  const colors = useColors();
  const ton = useListenTon();
  const addPhotos = useAddPhotos();
  // Verknüpfte Notizen? Kleiner Indikator neben dem Foto-Zähler.
  const { data: notes } = useNotes();
  const noteCount = useMemo(() => (notes ?? []).filter((n) => n.eventId === event.id && n.deletedAt === null).length, [notes, event.id]);
  const docCount = useDocumentCounts().get(event.id) ?? 0;
  const swipeRef = useRef<SwipeableMethods>(null);

  const onPhotos = async () => {
    try {
      const { uris, unlesbar } = await pickAndStorePhotos();
      if (uris.length) addPhotos.mutate({ eventId: event.id, uris });
      if (unlesbar > 0) melde(unlesbarText(unlesbar));
    } catch {
      melde('Das Foto konnte nicht gespeichert werden.');
    }
  };

  const row = (
    <PressableScale
      accessibilityLabel={`Termin ${event.title} bearbeiten`}
      onPress={onPress}
      pressedScale={0.99}
      style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm + 2, backgroundColor: 'transparent' }}
    >
      <View style={{ width: 4, alignSelf: 'stretch', borderRadius: R.pill, backgroundColor: ton(calendar?.color ?? colors.teal) }} />
      <View style={{ flex: 1, gap: 1 }}>
        <Type variant="body" numberOfLines={2}>{event.title}</Type>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
          <Type variant="caption" tone="text3">{eventTimeLabel(event, day)}</Type>
          {showCalendarName && calendar && (
            <Type variant="caption" tone="text3" numberOfLines={1}>{calendar.title}</Type>
          )}
          {photoCount > 0 && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
              <ImageIcon size={11} color={colors.teal} strokeWidth={2} />
              <Type variant="caption" tone="teal" tabular>{photoCount}</Type>
            </View>
          )}
          {noteCount > 0 && <NotebookPen size={11} color={colors.text3} strokeWidth={2} />}
          {docCount > 0 && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
              <Paperclip size={11} color={colors.text3} strokeWidth={2} />
              {docCount > 1 && <Type variant="caption" tone="text3" tabular>{docCount}</Type>}
            </View>
          )}
        </View>
        {/* Der Ort bekommt eine EIGENE Zeile, keinen Platz in der Indikator-
            Reihe: er ist Inhalt, kein Abzeichen, und „Bahnhofstraße 4" gequetscht
            zwischen Uhrzeit und Kalendername liest niemand. Die Zeile entsteht
            nur, wenn ein Ort da ist — Termine ohne bleiben so hoch wie bisher. */}
        {event.location && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <MapPin size={11} color={colors.text3} strokeWidth={2} />
            <Type variant="caption" tone="text3" numberOfLines={1} style={{ flex: 1 }}>{event.location}</Type>
          </View>
        )}
      </View>
    </PressableScale>
  );

  return (
    <ReanimatedSwipeable
      ref={swipeRef}
      friction={2}
      leftThreshold={56}
      rightThreshold={56}
      overshootLeft={false}
      overshootRight={false}
      // Swipe rechts → Fotos (nur wo der Picker verfügbar ist).
      renderLeftActions={
        photosAvailable
          ? (_progress, translation) => (
              <SwipeActionSlide side="left" width={90} translation={translation} color={colors.fill}>
                <ImageIcon size={18} color={colors.auf} strokeWidth={2.4} />
                <Type variant="label" tone="auf">Fotos</Type>
              </SwipeActionSlide>
            )
          : undefined
      }
      // Swipe links → bearbeiten.
      renderRightActions={(_progress, translation) => (
        <SwipeActionSlide side="right" width={110} translation={translation} color={colors.neutral}>
          <Pencil size={16} color={colors.auf} strokeWidth={2} />
          <Type variant="label" tone="auf">Bearbeiten</Type>
        </SwipeActionSlide>
      )}
      onSwipeableWillOpen={(direction) => {
        swipeRef.current?.close();
        hapticSelect();
        // direction = Bewegungsrichtung der Zeile (ReanimatedSwipeable):
        // 'right' = nach rechts gewischt → LINKE Aktion (Fotos) offen.
        if (direction === 'right') {
          if (photosAvailable) void onPhotos();
        } else {
          onPress();
        }
      }}
    >
      {row}
    </ReanimatedSwipeable>
  );
}
