// Fenster.tsx — zeigt, was über lib/fenster.ts aufgemacht wurde. Steht einmal in der
// Wurzel der App, über allen Bildschirmen.
import React, { useEffect, useState } from 'react';

import { EventEditorSheet } from '@/components/EventEditorSheet';
import { BuchungSheet } from '@/components/haushalt/BuchungSheet';
import { useDeviceCalendars } from '@/data/calendarQueries';
import type { Task } from '@/data/types';
import { ensureCalendarPermission, kalenderOhneFrage } from '@/lib/deviceCalendar';
import { fensterZu, useFenster } from '@/lib/fenster';
import { melde } from '@/lib/undo';
import { useToday } from '@/lib/useToday';

export function Fenster() {
  const { offen, n } = useFenster();
  if (!offen) return null;
  if (offen.art === 'termin') return <AlsTermin key={n} task={offen.task} />;
  return (
    <BuchungSheet
      key={n}
      buchung={offen.art === 'buchung' ? offen.buchung : null}
      mal={offen.art === 'buchung' ? offen.mal : undefined}
      umfang={offen.art === 'buchung' ? offen.umfang : undefined}
      vorgabe={offen.art === 'neu' ? offen.vorgabe : undefined}
      onAngelegt={offen.art === 'neu' ? offen.onAngelegt : undefined}
      onClose={fensterZu}
    />
  );
}

/** Eine Aufgabe bekommt ihren Platz im Kalender und bleibt dabei Aufgabe. */
function AlsTermin({ task }: { task: Task }) {
  const today = useToday();
  const [darf, setDarf] = useState(kalenderOhneFrage);
  useEffect(() => {
    if (darf) return;
    void ensureCalendarPermission().then((ja) => {
      if (ja) setDarf(true);
      else {
        melde('Ohne Zugriff auf den Kalender geht das nicht.');
        fensterZu();
      }
    });
  }, [darf]);
  const { data: calendars, isError } = useDeviceCalendars(darf);
  const beschreibbar = (calendars ?? []).some((c) => c.allowsModifications);
  const geht = isError || (calendars !== undefined && !beschreibbar);
  useEffect(() => {
    if (!geht) return;
    melde('Es gibt keinen Kalender, in den Stoa schreiben darf.');
    fensterZu();
  }, [geht]);
  if (!calendars || !beschreibbar) return null;
  return (
    <EventEditorSheet
      event={null}
      defaultTitle={task.title}
      defaultDate={task.dueDate && task.dueDate >= today ? task.dueDate : today}
      defaultTime={task.dueTime ?? undefined}
      defaultPersonIds={task.personId ? [task.personId] : undefined}
      taskId={task.id}
      calendars={calendars}
      onClose={fensterZu}
    />
  );
}
