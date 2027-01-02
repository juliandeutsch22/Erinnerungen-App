// ListEditorSheet.tsx — Liste anlegen/bearbeiten: Name, Icon (kuratiert),
// Farbe. Löschen zweistufig, Standardliste nie.
import { CalendarClock, CalendarX2, CopyPlus, Trash2 } from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';
import React, { useRef, useState } from 'react';
import { View } from 'react-native';

import { BottomSheet } from '@/components/BottomSheet';
import { GlassButton } from '@/components/GlassButton';
import { LIST_COLORS, LIST_ICONS } from '@/components/listMeta';
import { MiniCalendar } from '@/components/MiniCalendar';
import { PressableScale } from '@/components/PressableScale';
import { TextInput } from '@/components/TextInput';
import { Type } from '@/components/Type';
import { Klapp } from '@/components/Zeile';
import { getListRepository, getTaskRepository } from '@/data';
import { DEFAULT_LIST_ID } from '@/data/ListRepository';
import { queryKeys, useCreateList, useDeleteList, useTasks, useUpdateList } from '@/data/queries';
import type { List } from '@/data/types';
import { deadlineLabel } from '@/lib/dates';
import { duplicateListWithTasks } from '@/lib/duplicateList';
import { hapticSelect, hapticSuccess } from '@/lib/haptics';
import { webNoOutline } from '@/theme/layout';
import { useColors } from '@/theme/ThemeProvider';
import { useListenTon } from '@/theme/useListenTon';
import { R, Spacing, T } from '@/theme/theme.tokens';
import { useToday } from '@/lib/useToday';
import { useEntwurf } from '@/lib/verlassen';

export function ListEditorSheet({ list, onClose }: { list: List | null; onClose: () => void }) {
  const colors = useColors();
  const ton = useListenTon();
  const createList = useCreateList();
  const updateList = useUpdateList();
  const deleteList = useDeleteList();

  const [name, setName] = useState(list?.name ?? '');
  const [icon, setIcon] = useState(list?.icon ?? 'inbox');
  const [color, setColor] = useState(list?.color ?? LIST_COLORS[0]);
  const [goal, setGoal] = useState(list?.goal ?? '');
  const [deadline, setDeadline] = useState<string | null>(list?.deadline ?? null);
  const [showCalendar, setShowCalendar] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const dupliziert = useRef(false);
  const qc = useQueryClient();
  const { data: allTasks } = useTasks();

  // Vorlagen-Duplikat: Kopie + frische Aufgaben in einem Rutsch anlegen.
  const duplicate = async () => {
    if (!list || dupliziert.current) return; // ein zweiter Tipp legte sie zweimal an
    dupliziert.current = true;
    // Was hier schon geändert wurde, gilt für beide.
    const stand = canSave ? { ...list, ...werte } : list;
    if (canSave && entwurf.geaendert) sichern();
    const { list: copy, tasks: copiedTasks } = duplicateListWithTasks(stand, allTasks ?? []);
    await getListRepository().create(copy);
    for (const t of copiedTasks) await getTaskRepository().create(t);
    await qc.invalidateQueries({ queryKey: queryKeys.lists });
    await qc.invalidateQueries({ queryKey: queryKeys.tasks });
    hapticSuccess();
    onClose();
  };

  const today = useToday();
  const isEdit = list !== null;
  const canDelete = isEdit && list.id !== DEFAULT_LIST_ID;
  const canSave = name.trim().length > 0;

  const werte = { name: name.trim(), icon, color, goal: goal.trim() || null, deadline };
  const entwurf = useEntwurf(werte);
  const sichern = () => {
    if (isEdit) updateList.mutate({ id: list.id, patch: werte });
    else createList.mutate(werte);
  };
  const save = () => {
    if (!canSave) return;
    sichern();
    onClose();
  };
  const schliessen = () => {
    if (canSave) entwurf.verworfen(isEdit ? 'Änderungen verworfen' : 'Neue Liste verworfen', sichern);
    onClose();
  };

  return (
    <BottomSheet visible title={isEdit ? 'Liste bearbeiten' : 'Neue Liste'} onClose={schliessen}>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="Name der Liste"
        placeholderTextColor={colors.text3}
        autoFocus={!isEdit}
        returnKeyType="done"
        onSubmitEditing={save}
        accessibilityLabel="Name der Liste"
        style={[
          { fontSize: T.xl, fontWeight: '500', color: colors.text, paddingVertical: Spacing.sm, marginBottom: Spacing.md },
          webNoOutline,
        ]}
      />

      <Type variant="label" tone="text2" style={{ marginBottom: Spacing.sm }}>Icon</Type>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.lg }}>
        {Object.entries(LIST_ICONS).map(([key, Icon]) => {
          const on = icon === key;
          return (
            <PressableScale
              key={key}
              accessibilityLabel={`Icon ${key}`}
              accessibilityState={{ selected: on }}
              onPress={() => {
                hapticSelect();
                setIcon(key);
              }}
              style={{
                width: 44,
                height: 44,
                borderRadius: R.md,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: on ? colors.auswahl : colors.bg2,
                borderWidth: 1,
                borderColor: on ? colors.auswahlKontur : colors.border2,
              }}
            >
              <Icon size={20} color={on ? ton(color) : colors.text3} strokeWidth={2} />
            </PressableScale>
          );
        })}
      </View>

      <Type variant="label" tone="text2" style={{ marginBottom: Spacing.sm }}>Farbe</Type>
      <View style={{ flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.xl }}>
        {LIST_COLORS.map((c) => {
          const on = color === c;
          return (
            <PressableScale
              key={c}
              accessibilityLabel={`Farbe ${c}`}
              accessibilityState={{ selected: on }}
              onPress={() => {
                hapticSelect();
                setColor(c);
              }}
              style={{
                width: 32,
                height: 32,
                borderRadius: R.pill,
                backgroundColor: ton(c),
                borderWidth: 2.5,
                borderColor: on ? colors.text : 'transparent',
              }}
            />
          );
        })}
      </View>

      {/* Projekt: optionales Ziel + Deadline machen die Liste zum Projekt. */}
      <Type variant="label" tone="text2" style={{ marginBottom: Spacing.sm }}>Ziel (optional)</Type>
      <TextInput
        value={goal}
        onChangeText={setGoal}
        placeholder="Worauf arbeitet diese Liste hin?"
        placeholderTextColor={colors.text3}
        accessibilityLabel="Ziel der Liste"
        style={[
          { fontSize: T.md, color: colors.text, paddingVertical: Spacing.sm, borderBottomWidth: 1, borderColor: colors.border2, marginBottom: Spacing.lg },
          webNoOutline,
        ]}
      />

      <Type variant="label" tone="text2" style={{ marginBottom: Spacing.sm }}>Deadline (optional)</Type>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.md }}>
        <PressableScale
          accessibilityLabel="Deadline wählen"
          onPress={() => {
            hapticSelect();
            setShowCalendar((v) => !v);
          }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md, minHeight: 44, borderRadius: R.md, backgroundColor: deadline ? colors.auswahl : colors.bg2, borderWidth: 1, borderColor: deadline ? colors.auswahlKontur : colors.border2 }}
        >
          <CalendarClock size={15} color={deadline ? colors.teal : colors.text3} strokeWidth={2} />
          <Type variant="label" tone={deadline ? 'text' : 'text3'}>
            {deadline ? deadlineLabel(deadline, today) : 'Keine Deadline'}
          </Type>
        </PressableScale>
        {deadline && (
          <PressableScale
            accessibilityLabel="Deadline entfernen"
            onPress={() => {
              hapticSelect();
              setDeadline(null);
              setShowCalendar(false);
            }}
            style={{ padding: Spacing.sm }}
          >
            <CalendarX2 size={16} color={colors.text3} strokeWidth={2} />
          </PressableScale>
        )}
      </View>
      <Klapp offen={showCalendar}>
        <View style={{ marginBottom: Spacing.sm }}>
          <MiniCalendar
            selected={deadline}
            minDate={today}
            onSelect={(d) => {
              setDeadline(d);
              setShowCalendar(false);
            }}
          />
        </View>
      </Klapp>

      <View style={{ height: Spacing.sm }} />
      <GlassButton accessibilityLabel={isEdit ? 'Änderungen sichern' : 'Liste anlegen'} onPress={save} disabled={!canSave}>
        <Type variant="label" tone="auf">{isEdit ? 'Sichern' : 'Anlegen'}</Type>
      </GlassButton>

      {/* Vorlagen: Liste samt Aufgaben frisch duplizieren („Packliste Reise"). */}
      {isEdit && list && (
        <PressableScale
          accessibilityLabel="Liste duplizieren"
          onPress={() => void duplicate()}
          style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, padding: Spacing.md, marginTop: Spacing.sm }}
        >
          <CopyPlus size={15} color={colors.teal} strokeWidth={2} />
          <Type variant="label" tone="teal">Duplizieren — als frische Vorlage</Type>
        </PressableScale>
      )}

      {canDelete && (
        <PressableScale
          accessibilityLabel={confirmDelete ? 'Löschen bestätigen' : 'Liste löschen'}
          onPress={() => {
            if (!confirmDelete) {
              setConfirmDelete(true);
              return;
            }
            deleteList.mutate(list.id);
            onClose();
          }}
          style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, padding: Spacing.md, marginTop: Spacing.sm }}
        >
          <Trash2 size={15} color={confirmDelete ? colors.danger : colors.text3} strokeWidth={2} />
          <Type variant="label" tone={confirmDelete ? 'danger' : 'text3'}>
            {confirmDelete ? 'Samt Aufgaben in den Papierkorb? Tippe erneut.' : 'Löschen'}
          </Type>
        </PressableScale>
      )}
    </BottomSheet>
  );
}
