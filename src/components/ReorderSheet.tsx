// ReorderSheet.tsx — Reihenfolge einer Liste per Drag & Drop festlegen.
// Eigenes Vollbild-Modal (DraggableFlatList als alleiniger Scroller — kein
// Nesting-Konflikt mit der Screen-ScrollView). „Fertig" schreibt die
// Reihenfolge über useReorderTasks fest.
import { CalendarClock, Check, GripVertical } from 'lucide-react-native';
import React, { useState } from 'react';
import { View } from 'react-native';
import DraggableFlatList, { type RenderItemParams, ScaleDecorator } from 'react-native-draggable-flatlist';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Backdrop } from '@/components/Backdrop';
import { GlassButton } from '@/components/GlassButton';
import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { Vollbild } from '@/components/Vollbild';
import { useReorderTasks, useResetOrder } from '@/data/queries';
import type { Task } from '@/data/types';
import { hapticSelect } from '@/lib/haptics';
import { istVonHandSortiert } from '@/lib/taskLogic';
import { useSheetTor } from '@/lib/sheetPresence';
import { useColors } from '@/theme/ThemeProvider';
import { MAX_CONTENT_WIDTH } from '@/theme/layout';
import { R, Spacing } from '@/theme/theme.tokens';

export function ReorderSheet({ tasks, onClose }: { tasks: Task[]; onClose: () => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  // Wird nur gerendert, wenn es offen ist — deshalb fest `true`.
  const darfZeigen = useSheetTor(true);
  const reorder = useReorderTasks();
  const reset = useResetOrder();
  const [data, setData] = useState<Task[]>(tasks);

  const done = () => {
    reorder.mutate(data.map((t) => t.id));
    onClose();
  };

  const renderItem = ({ item, drag, isActive }: RenderItemParams<Task>) => (
    <ScaleDecorator activeScale={1.03}>
      <PressableScale
        accessibilityLabel={`${item.title} verschieben`}
        onLongPress={() => {
          hapticSelect();
          drag();
        }}
        delayLongPress={120}
        pressedScale={1}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: Spacing.md,
          paddingVertical: Spacing.md,
          paddingHorizontal: Spacing.md,
          marginBottom: Spacing.sm,
          borderRadius: R.lg,
          backgroundColor: isActive ? colors.auswahl : colors.bg2,
          borderWidth: 1,
          borderColor: isActive ? colors.auswahlKontur : colors.border,
        }}
      >
        <GripVertical size={18} color={colors.text3} strokeWidth={2} />
        <Type variant="body" numberOfLines={1} style={{ flex: 1 }}>{item.title}</Type>
      </PressableScale>
    </ScaleDecorator>
  );

  if (!darfZeigen) return null;

  return (
    <Vollbild onClose={onClose}>
      <Backdrop />
      <View style={{ flex: 1, paddingTop: insets.top + Spacing.lg, paddingHorizontal: Spacing.lg }}>
        <View style={{ width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: Spacing.md }}>
            <View style={{ gap: 2 }}>
              <Type variant="eyebrow" tone="text3">Reihenfolge</Type>
              <Type variant="heading">Sortieren</Type>
            </View>
              <GlassButton size="sm" accessibilityLabel="Reihenfolge sichern" onPress={done}>
                <Check size={16} color={colors.auf} strokeWidth={2.4} />
                <Type variant="label" tone="auf">Fertig</Type>
              </GlassButton>
          </View>
          <Type variant="caption" tone="text3" style={{ marginBottom: Spacing.md }}>
            Halte eine Aufgabe gedrückt und zieh sie an die neue Stelle.
          </Type>
          {tasks.some(istVonHandSortiert) && (
            <PressableScale
              accessibilityLabel="Wieder nach Datum ordnen"
              onPress={() => {
                hapticSelect();
                reset.mutate(tasks);
                onClose();
              }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, alignSelf: 'flex-start', minHeight: 40, marginBottom: Spacing.sm }}
            >
              <CalendarClock size={16} color={colors.teal} strokeWidth={2} />
              <Type variant="label" tone="teal">Wieder nach Datum ordnen</Type>
            </PressableScale>
          )}
          <DraggableFlatList
            data={data}
            keyExtractor={(t) => t.id}
            renderItem={renderItem}
            onDragEnd={({ data: next }) => setData(next)}
            contentContainerStyle={{ paddingBottom: insets.bottom + Spacing.xxl }}
          />
        </View>
      </View>
    </Vollbild>
  );
}
