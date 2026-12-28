// termin/[id].tsx — ein Termin hat eine Adresse. Notiz, Person, Aufgabe, Chat,
// Suche und Rückblick zeigen auf Termine; hierhin führt ihr Weg. `?tag=` wählt
// bei einer Serie das Vorkommen, sonst zählt das nächste.
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Backdrop } from '@/components/Backdrop';
import { EventEditorSheet } from '@/components/EventEditorSheet';
import { NichtGefunden, useFehlt } from '@/components/NichtGefunden';
import { useDeviceCalendars, useTermin } from '@/data/calendarQueries';
import { useToday } from '@/lib/useToday';
import { zurueck } from '@/lib/zurueck';

export default function TerminScreen() {
  const { id, tag } = useLocalSearchParams<{ id: string; tag?: string }>();
  const router = useRouter();
  const today = useToday();
  const termin = useTermin(id, tag);
  const { data: calendars } = useDeviceCalendars(!!termin.data);
  // Der Editor führt seinen eigenen Stand — ein Auffrischen im Hintergrund (nach
  // dem Verschieben fände `tag` ein anderes Vorkommen) darf ihn nicht austauschen.
  const [offen, setOffen] = useState(termin.data ?? null);
  if (!offen && termin.data) setOffen(termin.data);
  const fehlt = useFehlt(!!offen, termin);
  if (fehlt) {
    return <NichtGefunden title="Diesen Termin gibt es nicht mehr" body="Vielleicht wurde er gelöscht — oder Stoa darf den Kalender gerade nicht lesen." />;
  }
  return (
    <View style={{ flex: 1 }}>
      <Backdrop />
      {offen && calendars && (
        <EventEditorSheet event={offen} defaultDate={today} calendars={calendars} onClose={() => zurueck(router)} />
      )}
    </View>
  );
}
