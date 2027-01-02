// JournalCard.tsx — Abendbetrachtung auf „Heute": die Seneca-Frage als
// Abend-Ritual. Ein Eintrag pro Tag, Autosave beim Tippen (600 ms Ruhe),
// stille Kette („N Abende in Folge") ohne Schuld-Zähler.
import { useRouter } from 'expo-router';
import { ChevronRight, MoonStar } from 'lucide-react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import { DisclosureChevron } from '@/components/DisclosureChevron';
import { GlassPanel } from '@/components/GlassPanel';
import { InsetField } from '@/components/InsetField';
import { KeyboardDoneBar, keyboardDoneProps } from '@/components/KeyboardDone';
import { PressableScale } from '@/components/PressableScale';
import { TextInput } from '@/components/TextInput';
import { Type } from '@/components/Type';
import { Klapp } from '@/components/Zeile';
import { useJournal, useSaveJournal } from '@/data/journalQueries';
import { getJournalRepository } from '@/data/index';
import { beideTexte } from '@/data/web/zusammenfuehren';
import { rettungMerken } from '@/lib/rettung';
import { useBeimVerlassen } from '@/lib/useBeimVerlassen';
import { useFremdeAenderung } from '@/lib/useFremdeAenderung';
import { hapticSelect } from '@/lib/haptics';
import { journalStreak } from '@/lib/journalLogic';
import { webNoOutline } from '@/theme/layout';
import { useColors } from '@/theme/ThemeProvider';
import { useSettings } from '@/theme/settings.store';
import { R, Spacing, T } from '@/theme/theme.tokens';

export const JOURNAL_PROMPT = 'Was lief heute gut? Was habe ich gelernt?';

export function JournalCard({ today, onFocusInput }: { today: string; onFocusInput?: () => void }) {
  const colors = useColors();
  const router = useRouter();
  const { data: entries } = useJournal();
  const save = useSaveJournal();
  // Die Ausrichtung des Morgens — der Abend weiß davon (der Bogen).
  const intention = useSettings((st) => st.dayIntentions[today]);
  const toggleIntentionDone = useSettings((st) => st.toggleDayIntentionDone);

  const todayEntry = useMemo(() => (entries ?? []).find((e) => e.date === today), [entries, today]);
  // null = Bestand noch nicht geladen — erst dann das Feld füllen, damit
  // ein später eintreffender Eintrag nichts Getipptes überschreibt.
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    if (entries !== undefined) setText((cur) => (cur === null ? (todayEntry?.text ?? '') : cur));
  }, [entries, todayEntry]);

  const gesichert = useRef<string | null>(null);
  /** Wann hier zuletzt gesichert wurde — ein älterer Stand aus dem Bestand gilt dann nicht mehr. */
  const gesichertAt = useRef('');
  const sichereText = (t: string) => {
    gesichert.current = t;
    gesichertAt.current = new Date().toISOString();
    save.mutate({ date: today, text: t });
  };
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onChange = (t: string) => {
    setText(t);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      // Nicht `t`: inzwischen kann Text vom anderen Gerät dazugekommen sein.
      sichereText(latest.current.text ?? t);
    }, 600);
  };
  // Beim Verlassen sofort sichern, statt den letzten Gedanken zu verlieren.
  const latest = useRef({ text, save, today });
  latest.current = { text, save, today };
  const sichern = () => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = null;
    const { text: t, save: s, today: d } = latest.current;
    if (t === null) return;
    rettungMerken('abend', d, t);
    gesichert.current = t;
    gesichertAt.current = new Date().toISOString();
    s.mutate({ date: d, text: t });
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => sichern(), []);
  useBeimVerlassen(sichern);
  // Woanders weitergeschrieben. Liegt hier Ungesichertes, bleibt beides.
  useFremdeAenderung(() => {
    void getJournalRepository()
      .getAll()
      .then((alle) => {
        const e = alle.find((x) => x.date === today && !x.deletedAt);
        const basis = gesichert.current ?? todayEntry?.text;
        if (!e || e.text === basis) return;
        gesichert.current = e.text;
        setText((da) => (timer.current && da ? beideTexte(da, e.text, basis) : e.text));
      });
  });

  // Auf der Seite „Alle Betrachtungen“ geändert, gelöscht oder zurückgeholt: diese
  // Karte liegt darunter und schriebe beim nächsten Tippen den alten Text darüber.
  const [warEintrag, setWarEintrag] = useState(false);
  useEffect(() => {
    if (entries === undefined || timer.current) return;
    if (todayEntry) {
      setWarEintrag(true);
      if (todayEntry.updatedAt < gesichertAt.current || todayEntry.text === gesichert.current) return;
      gesichert.current = todayEntry.text;
      setText(todayEntry.text);
    } else if (warEintrag) {
      setWarEintrag(false);
      gesichert.current = '';
      setText('');
    }
  }, [entries, todayEntry, warEintrag]);

  // Nur bei aktivem Feld nachscrollen — sonst würde schon der Seitenaufbau
  // (initiale Größenmessung) die Heute-Seite ans Ende ziehen.
  const [focused, setFocused] = useState(false);

  const streak = useMemo(() => journalStreak(entries ?? [], today), [entries, today]);
  const hasHistory = (entries ?? []).some((e) => e.text.trim().length > 0);

  const offen = useSettings((st) => st.journalCardOpen);
  const setOffen = useSettings((st) => st.setJournalCardOpen);

  return (
    <GlassPanel>
      {/* Die Kopfzeile klappt die Karte auf und zu. Das Geschriebene ist der
          persönlichste Inhalt der App und stand bisher offen auf dem
          Startbildschirm — jedem sichtbar, der einem über die Schulter sieht.
          Zugeklappt wird der Text NICHT gerendert (nicht nur ausgeblendet), er
          steht also auch in keinem Vorlesemodus. Die Wahl merkt sich die App. */}
      <PressableScale
        accessibilityLabel={offen ? 'Abendbetrachtung zuklappen' : 'Abendbetrachtung aufklappen'}
        accessibilityState={{ expanded: offen }}
        onPress={() => {
          hapticSelect();
          setOffen(!offen);
        }}
        pressedScale={0.995}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 2 }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
          <MoonStar size={14} color={colors.teal} strokeWidth={2} />
          <Type variant="eyebrow" tone="text3">Abendbetrachtung</Type>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
          {streak >= 2 && (
            <Type variant="caption" tone="teal" tabular>{streak} Abende in Folge</Type>
          )}
          {/* Zugeklappt braucht es ein Lebenszeichen — sonst weiß man nicht,
              ob der Abend schon geschrieben ist. „Geschrieben" verrät nichts. */}
          {!offen && (text ?? '').trim().length > 0 && (
            <Type variant="caption" tone="text3">geschrieben</Type>
          )}
          <DisclosureChevron open={offen} color={colors.text3} size={14} />
        </View>
      </PressableScale>

      <Klapp offen={offen}><>

      {/* Der Bogen — Abendseite: die EINE Zeile, die den Morgen erinnert.
          Tippen quittiert sie still („— erledigt."); wir behaupten das nie von
          selbst, weil ein freier Satz sich nicht automatisch prüfen lässt. */}
      {intention && (
        <PressableScale
          accessibilityLabel={
            intention.done ? 'Ausrichtung wieder offen lassen' : 'Ausrichtung als erledigt quittieren'
          }
          onPress={() => {
            hapticSelect();
            toggleIntentionDone(today);
          }}
          pressedScale={0.99}
          style={{ marginTop: Spacing.sm }}
        >
          <Type variant="caption" tone={intention.done ? 'teal' : 'text2'} style={{ fontStyle: 'italic' }}>
            Du wolltest: {intention.text}{intention.done ? ' — erledigt.' : ''}
          </Type>
        </PressableScale>
      )}
      <Type variant="caption" tone="text3" style={{ marginTop: Spacing.xs }}>{JOURNAL_PROMPT}</Type>
      {/* Der Zeilenabstand ist bewusst großzügig: hier entsteht eine Seite,
          kein Formularfeld. */}
      <InsetField radius={R.lg} style={{ marginTop: Spacing.sm }}>
        <TextInput
          accessibilityLabel="Abendbetrachtung schreiben"
          value={text ?? ''}
          onChangeText={onChange}
          onFocus={() => {
            setFocused(true);
            onFocusInput?.();
          }}
          onBlur={() => setFocused(false)}
          // Neue Zeile → Feld wächst nach unten → Karte über der Tastatur halten.
          onContentSizeChange={() => {
            if (focused) onFocusInput?.();
          }}
          multiline
          scrollEnabled={false}
          placeholder="Ein paar ehrliche Zeilen genügen …"
          placeholderTextColor={colors.text3}
          {...keyboardDoneProps}
          style={[
            {
              minHeight: 96,
              textAlignVertical: 'top',
              color: colors.text,
              fontSize: T.md,
              lineHeight: 26,
              paddingHorizontal: Spacing.md,
              paddingVertical: Spacing.md,
            },
            webNoOutline,
          ]}
        />
      </InsetField>
      <KeyboardDoneBar />
      {hasHistory && (
        <PressableScale
          accessibilityLabel="Alle Betrachtungen öffnen"
          onPress={() => router.push('/journal')}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: Spacing.sm, paddingVertical: Spacing.xs }}
        >
          <Type variant="caption" tone="text3">Alle Betrachtungen</Type>
          <ChevronRight size={14} color={colors.text3} strokeWidth={2} />
        </PressableScale>
      )}
      </></Klapp>
    </GlassPanel>
  );
}
