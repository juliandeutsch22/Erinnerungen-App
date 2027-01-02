// PhotoViewer.tsx — Vollbild-Ansicht eines Fotos mit horizontalem Blättern
// durch die Momente eines Termins. Tippen schließt; Löschen zweistufig.
// Im Browser: PhotoViewer.web.tsx.
import { CalendarDays, Trash2, X } from 'lucide-react-native';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PressableScale } from '@/components/PressableScale';
import { useStoredUri } from '@/components/StoredImage';
import { Type } from '@/components/Type';
import type { EventPhoto } from '@/data/PhotoRepository';
import { hapticSelect } from '@/lib/haptics';
import { useSheetTor } from '@/lib/sheetPresence';
import { darkColors, R, Spacing } from '@/theme/theme.tokens';

export type PhotoViewerProps = {
  photos: EventPhoto[];
  index: number;
  onClose: () => void;
  onDelete?: (photo: EventPhoto) => void;
  /** Der Weg zum Termin — nur dort, wo man nicht schon in ihm steht. */
  onTermin?: (photo: EventPhoto) => void;
};

export function PhotoViewer({ photos, index, onClose, onDelete, onTermin }: PhotoViewerProps) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // Der Viewer wird nur gerendert, wenn er offen ist — deshalb fest `true`.
  // Das Tor sorgt dafür, dass er nicht aufgeht, während ein anderes Sheet noch
  // entlassen wird (sheetPresence.ts).
  const darfZeigen = useSheetTor(true);
  const [current, setCurrent] = useState(index);
  // Gemerkt wird, WELCHES Foto gemeint ist: beim Weiterblättern gilt die Frage nicht mehr.
  const [fragt, setFragt] = useState<string | null>(null);

  const stelle = Math.max(0, Math.min(current, photos.length - 1));
  const photo = photos[stelle];
  const confirm = photo !== undefined && fragt === photo.id;

  // Nach unten wischen schließt (nur klar vertikal → bricht das horizontale
  // Blättern nicht). Backdrop dimmt mit der Distanz.
  const dragY = useSharedValue(0);
  const swipeDown = Gesture.Pan()
    .activeOffsetY(24)
    .failOffsetX([-24, 24])
    // Nur Ein-Finger — damit das Zwei-Finger-Zoomen nicht das Schließen auslöst.
    .maxPointers(1)
    .onChange((e) => {
      dragY.value = Math.max(0, dragY.value + e.changeY);
    })
    .onEnd((e) => {
      if (dragY.value > 140 || e.velocityY > 800) {
        // Erst hinaus, dann zu: sonst wäre die Fahrt nie zu sehen.
        dragY.value = withTiming(height, { duration: 180 }, (fertig) => {
          if (fertig) runOnJS(onClose)();
        });
      } else {
        dragY.value = withSpring(0, { damping: 36, stiffness: 320 });
      }
    });

  const contentStyle = useAnimatedStyle(() => ({ transform: [{ translateY: dragY.value }] }));
  const bgStyle = useAnimatedStyle(() => ({ opacity: Math.max(0.3, 1 - dragY.value / 500) }));

  if (!photo || !darfZeigen) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
      <Animated.View style={[{ flex: 1, backgroundColor: '#000' }, bgStyle]}>
        <GestureDetector gesture={swipeDown}>
          <Animated.View style={[{ flex: 1 }, contentStyle]}>
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          contentOffset={{ x: index * width, y: 0 }}
          onMomentumScrollEnd={(e) => {
            const neu = Math.round(e.nativeEvent.contentOffset.x / width);
            if (neu !== current) setFragt(null);
            setCurrent(neu);
          }}
        >
          {photos.map((p) => (
            <ZoomableImage key={p.id} uri={p.uri} width={width} height={height} onPress={onClose} />
          ))}
        </ScrollView>
          </Animated.View>
        </GestureDetector>

        {onTermin && (
          <PressableScale
            accessibilityLabel="Termin zu diesem Foto öffnen"
            onPress={() => onTermin(photo)}
            style={{ position: 'absolute', top: insets.top + Spacing.sm, left: Spacing.lg, padding: Spacing.sm }}
          >
            <CalendarDays size={24} color="#FFFFFF" strokeWidth={2} />
          </PressableScale>
        )}

        {/* Schließen */}
        <PressableScale
          accessibilityLabel="Schließen"
          onPress={onClose}
          style={{ position: 'absolute', top: insets.top + Spacing.sm, right: Spacing.lg, padding: Spacing.sm }}
        >
          <X size={26} color="#FFFFFF" strokeWidth={2} />
        </PressableScale>

        {/* Seiten-Zähler */}
        {photos.length > 1 && (
          <View style={{ position: 'absolute', top: insets.top + Spacing.sm, left: 0, right: 0, alignItems: 'center' }}>
            <Type variant="label" style={{ color: 'rgba(255,255,255,0.85)' }} tabular>
              {stelle + 1} / {photos.length}
            </Type>
          </View>
        )}

        {/* Löschen */}
        {onDelete && (
          <PressableScale
            accessibilityLabel={confirm ? 'Endgültig löschen' : 'Foto löschen'}
            onPress={() => {
              if (!confirm) {
                hapticSelect();
                setFragt(photo.id);
                return;
              }
              setFragt(null);
              onDelete(photo);
              if (photos.length <= 1) onClose();
            }}
            style={{
              position: 'absolute',
              bottom: insets.bottom + Spacing.lg,
              alignSelf: 'center',
              flexDirection: 'row',
              alignItems: 'center',
              gap: Spacing.xs,
              paddingVertical: Spacing.sm,
              paddingHorizontal: Spacing.lg,
              borderRadius: R.md,
              backgroundColor: confirm ? darkColors.fill : 'rgba(255,255,255,0.14)',
            }}
          >
            <Trash2 size={16} color="#FFFFFF" strokeWidth={2} />
            <Type variant="label" style={{ color: '#FFFFFF' }}>{confirm ? 'Wirklich löschen?' : 'Löschen'}</Type>
          </PressableScale>
        )}
      </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

/** Ein Foto mit „Pinch-to-Peek": mit zwei Fingern zoomen, beim Loslassen sanft
 *  zurückfedern. Bewusst ohne Pan/Scroll-Kopplung — nur die Pinch-Geste. */
function ZoomableImage({ uri, width, height, onPress }: { uri: string; width: number; height: number; onPress: () => void }) {
  const url = useStoredUri(uri);
  const scale = useSharedValue(1);
  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      scale.value = Math.min(Math.max(e.scale, 1), 4);
    })
    .onEnd(() => {
      scale.value = withSpring(1, { damping: 30, stiffness: 220 });
    });
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <GestureDetector gesture={pinch}>
      <Pressable onPress={onPress} style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.Image source={url ? { uri: url } : undefined} style={[{ width, height: height * 0.8 }, style]} resizeMode="contain" />
      </Pressable>
    </GestureDetector>
  );
}
