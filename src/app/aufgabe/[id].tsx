// aufgabe/[id].tsx — eine Aufgabe hat eine Adresse: Ziel von Mitteilungen und
// von jeder Verknüpfung, die auf eine Aufgabe zeigt. Öffnet sie im Editor.
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { View } from 'react-native';

import { Backdrop } from '@/components/Backdrop';
import { NichtGefunden, useFehlt } from '@/components/NichtGefunden';
import { TaskEditorSheet } from '@/components/TaskEditorSheet';
import { useTasks } from '@/data/queries';
import { zurueck } from '@/lib/zurueck';

export default function AufgabeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const tasks = useTasks();
  const task = useMemo(() => (tasks.data ?? []).find((t) => t.id === id) ?? null, [tasks.data, id]);
  const fehlt = useFehlt(task !== null, tasks);
  if (fehlt) return <NichtGefunden title="Diese Aufgabe gibt es nicht mehr" body="Vielleicht liegt sie im Papierkorb — er steht ganz unten bei den Listen." />;
  return (
    <View style={{ flex: 1 }}>
      <Backdrop />
      {task && <TaskEditorSheet key={task.id} task={task} onClose={() => zurueck(router)} />}
    </View>
  );
}
