// haushalt.tsx — das Haushaltsbuch: was hereinkam, was hinausging, was übrig ist.
// Eingetragen wird von überall (Zeile, Aufgabe, Person, Liste); hier sieht man es
// zusammen. Bewusst ohne Wertung: kein Rot, keine Mahnung, nur Zahlen.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronLeft, ChevronRight, Download, SlidersHorizontal, Wallet, X } from 'lucide-react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import { MONTHS } from '@/components/calendar/monthMatrix';
import { DisclosureChevron } from '@/components/DisclosureChevron';
import { GlassPanel } from '@/components/GlassPanel';
import { BuchungZeile, KategorieZeichen } from '@/components/haushalt/BuchungZeile';
import { KategorienSheet } from '@/components/haushalt/KategorienSheet';
import { Nachschub } from '@/components/Nachschub';
import { NeuKnopf, ScreenKopf } from '@/components/NeuKnopf';
import { PapierkorbZeile } from '@/components/PapierkorbZeile';
import { PressableScale } from '@/components/PressableScale';
import { ProgressLine } from '@/components/ProgressLine';
import { QuickAdd } from '@/components/QuickAdd';
import { Reveal } from '@/components/Reveal';
import { Screen } from '@/components/Screen';
import { Seam } from '@/components/Seam';
import { Segment } from '@/components/Segment';
import { EmptyState, LoadingState } from '@/components/StateView';
import { Type } from '@/components/Type';
import { Klapp, Zeile } from '@/components/Zeile';
import { useBuchungen, useBuchungenPapierkorb, useHaushaltTun } from '@/data/haushaltQueries';
import { usePeople } from '@/data/personQueries';
import { useLists } from '@/data/queries';
import { tabelleSichern } from '@/lib/backupFile';
import { addDays, addMonths, formatDueDate, rruleLabel, toDateStr } from '@/lib/dates';
import { neueBuchung } from '@/lib/fenster';
import { hapticSelect } from '@/lib/haptics';
import { alleVorkommen, alsCsv, bilanz, euro, jahrVon, jeKategorie, kategorieVon, mitVorzeichen, monatVon, naechstesMal, type Vorkommen } from '@/lib/haushalt';
import { useNachschub } from '@/lib/nachschub';
import { melde } from '@/lib/undo';
import { useToday } from '@/lib/useToday';
import { zurueck } from '@/lib/zurueck';
import { useSettings } from '@/theme/settings.store';
import { useColors } from '@/theme/ThemeProvider';
import { R, Spacing } from '@/theme/theme.tokens';

const monatName = (tag: string) => MONTHS[Number(tag.slice(5, 7)) - 1];

export default function HaushaltScreen() {
  const colors = useColors();
  const router = useRouter();
  const today = useToday();
  const { monat } = useLocalSearchParams<{ monat?: string }>();
  const { data: buchungen } = useBuchungen();
  const { data: people } = usePeople();
  const { data: lists } = useLists();
  const kategorien = useSettings((s) => s.haushaltKategorien);

  const [sicht, setSicht] = useState<'monat' | 'jahr'>('monat');
  /** Der erste Tag des gezeigten Monats. */
  const [anker, setAnker] = useState(() => (monat && /^\d{4}-\d\d$/.test(monat) ? `${monat}-01` : monatVon(today).von));
  // Über Mitternacht am Monatsletzten: wer den laufenden Monat ansah, will den neuen.
  const [letzterTag, setLetzterTag] = useState(today);
  if (letzterTag !== today) {
    setLetzterTag(today);
    if (anker === monatVon(letzterTag).von) setAnker(monatVon(today).von);
  }
  const [gewaehlt, setFilter] = useState<string | null>(null);
  // Gibt es die Kategorie nicht mehr, gibt es auch keinen Filter: sonst bliebe die Liste leer.
  const filter = kategorien.some((k) => k.id === gewaehlt) ? gewaehlt : null;
  const [regelOffen, setRegelOffen] = useState(false);
  const [sheet, setSheet] = useState(false);

  const imMonat = sicht === 'monat';
  const { von, bis } = imMonat ? monatVon(anker) : jahrVon(anker);
  const alle = useMemo(() => alleVorkommen(buchungen ?? [], von, bis), [buchungen, von, bis]);
  const { ein, aus, rest } = useMemo(() => bilanz(alle), [alle]);
  const kommtNoch = useMemo(() => (today >= von && today < bis ? bilanz(alle.filter((v) => v.tag > today)) : null), [alle, today, von, bis]);
  const davor = useMemo(() => {
    const t = addMonths(anker, imMonat ? -1 : -12);
    const z = imMonat ? monatVon(t) : jahrVon(t);
    const b = bilanz(alleVorkommen(buchungen ?? [], z.von, z.bis));
    return b.aus > 0 ? { name: imMonat ? monatName(t) : t.slice(0, 4), aus: b.aus } : null;
  }, [buchungen, anker, imMonat]);

  const ausgaben = useMemo(() => jeKategorie(alle, kategorien, 'aus', imMonat), [alle, kategorien, imMonat]);
  const einnahmen = useMemo(() => jeKategorie(alle, kategorien, 'ein'), [alle, kategorien]);
  const gefiltert = useMemo(() => (filter ? alle.filter((v) => kategorieVon(kategorien, v.buchung).id === filter) : alle), [alle, filter, kategorien]);
  const filterName = filter ? kategorien.find((k) => k.id === filter)?.name : undefined;

  const { zahl, mehr } = useNachschub(gefiltert.length, `${von}${sicht}${filter}`);
  const tage = useMemo(() => {
    const out: { tag: string; eintraege: Vorkommen[] }[] = [];
    for (const v of gefiltert.slice(0, zahl)) {
      if (out.at(-1)?.tag === v.tag) out.at(-1)!.eintraege.push(v);
      else out.push({ tag: v.tag, eintraege: [v] });
    }
    return out;
  }, [gefiltert, zahl]);
  const monate = useMemo(() => {
    if (imMonat) return [];
    return Array.from({ length: 12 }, (_, i) => `${anker.slice(0, 4)}-${String(12 - i).padStart(2, '0')}-01`)
      .map((t) => ({ tag: t, ...bilanz(gefiltert.filter((v) => v.tag.slice(0, 7) === t.slice(0, 7))) }))
      .filter((m) => m.ein > 0 || m.aus > 0);
  }, [gefiltert, imMonat, anker]);

  const regel = useMemo(
    () =>
      (buchungen ?? [])
        .filter((b) => b.rrule)
        .map((b) => naechstesMal(b, today))
        .filter((v): v is Vorkommen => v !== null)
        .sort((a, b) => (a.tag < b.tag ? -1 : 1)),
    [buchungen, today],
  );

  const blaettern = (n: number) => {
    hapticSelect();
    setAnker(addMonths(anker, imMonat ? n : n * 12));
  };
  const heute = imMonat ? anker === monatVon(today).von : anker.slice(0, 4) === today.slice(0, 4);
  const waehle = (id: string) => {
    hapticSelect();
    setFilter((f) => (f === id ? null : id));
  };
  const exportieren = async () => {
    hapticSelect();
    const csv = alsCsv([...gefiltert].reverse(), {
      kategorie: (b) => kategorieVon(kategorien, b).name,
      person: (id) => (people ?? []).find((p) => p.id === id)?.name,
      liste: (id) => (lists ?? []).find((l) => l.id === id)?.name,
    });
    try {
      await tabelleSichern(csv, `haushaltsbuch-${imMonat ? anker.slice(0, 7) : anker.slice(0, 4)}.csv`);
    } catch {
      melde('Die Tabelle ließ sich nicht sichern.');
    }
  };

  const zeitraum = imMonat ? `${monatName(anker)} ${anker.slice(0, 4)}` : anker.slice(0, 4);
  const pfeil = { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' } as const;

  return (
    <View style={{ flex: 1 }}>
    <Screen mitZeile withTabBar={false}>
      <Reveal>
        <PressableScale accessibilityLabel="Zurück" onPress={() => zurueck(router)} style={{ padding: Spacing.sm, marginLeft: -Spacing.sm, alignSelf: 'flex-start' }}>
          <ChevronLeft size={24} color={colors.text2} strokeWidth={2} />
        </PressableScale>
        <ScreenKopf
          titel={<Type variant="title">Haushaltsbuch</Type>}
          aktionen={
            <>
              {alle.length > 0 && (
                <PressableScale accessibilityLabel="Als Tabelle sichern" onPress={() => void exportieren()} style={{ padding: Spacing.sm }}>
                  <Download size={20} color={colors.text3} strokeWidth={2} />
                </PressableScale>
              )}
              <PressableScale
                accessibilityLabel="Kategorien und Budgets"
                onPress={() => {
                  hapticSelect();
                  setSheet(true);
                }}
                style={{ padding: Spacing.sm }}
              >
                <SlidersHorizontal size={20} color={colors.text3} strokeWidth={2} />
              </PressableScale>
              <NeuKnopf label="Neuer Eintrag" onPress={() => neueBuchung({ datum: heute || !imMonat ? today : anker })} />
            </>
          }
        />
      </Reveal>

      <Reveal delay={60}>
        <GlassPanel>
          <Segment
            werte={[
              { value: 'monat', label: 'Monat' },
              { value: 'jahr', label: 'Jahr' },
            ]}
            wert={sicht}
            onWahl={setSicht}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: Spacing.sm }}>
            <PressableScale accessibilityLabel={imMonat ? 'Vorheriger Monat' : 'Vorheriges Jahr'} onPress={() => blaettern(-1)} style={pfeil}>
              <ChevronLeft size={20} color={colors.text2} strokeWidth={2} />
            </PressableScale>
            <PressableScale accessibilityLabel={heute ? zeitraum : `${zeitraum}, zurück zu heute`} onPress={heute ? undefined : () => setAnker(monatVon(today).von)} style={{ paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md }}>
              <Type variant="heading" tone={heute ? 'teal' : 'text'}>{zeitraum}</Type>
            </PressableScale>
            <PressableScale accessibilityLabel={imMonat ? 'Nächster Monat' : 'Nächstes Jahr'} onPress={() => blaettern(1)} style={pfeil}>
              <ChevronRight size={20} color={colors.text2} strokeWidth={2} />
            </PressableScale>
          </View>
          <View style={{ gap: Spacing.sm, marginTop: Spacing.sm }}>
            <Zahl name="Einnahmen" wert={euro(ein)} />
            <Zahl name="Ausgaben" wert={euro(aus)} />
            <Zahl name={rest < 0 ? 'Mehr ausgegeben' : 'Übrig'} wert={euro(Math.abs(rest))} kraeftig />
          </View>
          {((kommtNoch && (kommtNoch.aus > 0 || kommtNoch.ein > 0)) || davor) && (
            <View style={{ marginTop: Spacing.md, gap: 2 }}>
              {kommtNoch && (kommtNoch.aus > 0 || kommtNoch.ein > 0) && (
                <Type variant="caption" tone="text3" tabular>
                  {`Davon ${imMonat ? 'bis Monatsende' : 'bis Jahresende'} noch vor dir: ${[kommtNoch.aus > 0 ? `${euro(kommtNoch.aus, true)} Ausgaben` : null, kommtNoch.ein > 0 ? `${euro(kommtNoch.ein, true)} Einnahmen` : null].filter(Boolean).join(', ')}`}
                </Type>
              )}
              {davor && <Type variant="caption" tone="text3" tabular>{`${davor.name}: ${euro(davor.aus, true)} ausgegeben`}</Type>}
            </View>
          )}
        </GlassPanel>
      </Reveal>

      {(ausgaben.length > 0 || einnahmen.length > 0) && (
        <Reveal delay={90}>
          <GlassPanel>
            {(
              [
                ['Ausgaben nach Kategorie', ausgaben],
                ['Einnahmen nach Kategorie', einnahmen],
              ] as const
            ).map(([titel, zeilen], i) =>
              zeilen.length === 0 ? null : (
                <View key={titel}>
                  {i > 0 && ausgaben.length > 0 && <Seam marginVertical={Spacing.md} />}
                  <Type variant="eyebrow" tone="text3" style={{ marginBottom: Spacing.xs }}>{titel}</Type>
                  {zeilen.map(({ kategorie: k, summe }) => {
                    const budget = imMonat && k.art === 'aus' ? k.budget : null;
                    const an = filter === k.id;
                    return (
                      <Zeile key={k.id}>
                        <PressableScale
                          accessibilityLabel={`${k.name}, ${euro(summe)}${budget ? ` von ${euro(budget, true)}` : ''}${an ? ', gewählt' : ''}`}
                          accessibilityState={{ selected: an }}
                          onPress={() => waehle(k.id)}
                          pressedScale={0.99}
                          style={{ paddingVertical: Spacing.sm + 2, paddingHorizontal: Spacing.sm, marginHorizontal: -Spacing.sm, gap: Spacing.xs, borderRadius: R.sm, borderWidth: 1, borderColor: an ? colors.border2 : 'transparent', backgroundColor: an ? colors.auswahl : undefined }}
                        >
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md }}>
                            <View style={{ width: 24, alignItems: 'center' }}>
                              <KategorieZeichen icon={k.icon} color={colors.teal} />
                            </View>
                            <Type variant="body" numberOfLines={1} style={{ flex: 1 }}>{k.name}</Type>
                            <Type variant="body" tabular>{euro(summe)}</Type>
                          </View>
                          {budget !== null && (
                            <View style={{ marginLeft: 24 + Spacing.md, gap: 4 }}>
                              <ProgressLine ratio={summe / budget} />
                              <Type variant="caption" tone="text3" tabular>
                                {summe > budget ? `${euro(summe - budget, true)} über dem Budget von ${euro(budget, true)}` : `noch ${euro(budget - summe, true)} von ${euro(budget, true)}`}
                              </Type>
                            </View>
                          )}
                        </PressableScale>
                      </Zeile>
                    );
                  })}
                </View>
              ),
            )}
          </GlassPanel>
        </Reveal>
      )}

      <Reveal delay={120}>
        <GlassPanel>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 24 }}>
            <Type variant="eyebrow" tone="text3">{imMonat ? 'Einträge' : 'Monate'}{imMonat && gefiltert.length > 0 ? ` · ${gefiltert.length}` : ''}</Type>
            {filterName && (
              <PressableScale accessibilityLabel={`Filter ${filterName} aufheben`} onPress={() => waehle(filter!)} style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
                <Type variant="label" tone="teal">{filterName}</Type>
                <X size={14} color={colors.teal} strokeWidth={2.2} />
              </PressableScale>
            )}
          </View>
          {buchungen === undefined ? (
            <LoadingState />
          ) : gefiltert.length === 0 ? (
            <EmptyState
              icon={<Wallet size={20} color={colors.teal} strokeWidth={2} />}
              title={buchungen.length === 0 ? 'Noch nichts eingetragen' : undefined}
              body={buchungen.length === 0 ? 'Tippe unten zum Beispiel „12,50 € Billa“ oder „800 € Miete jeden Monat“.' : filterName ? `Nichts bei „${filterName}“ in diesem Zeitraum.` : 'In diesem Zeitraum ist nichts eingetragen.'}
            />
          ) : imMonat ? (
            <>
              {tage.map(({ tag, eintraege }) => (
                <View key={tag} style={{ marginTop: Spacing.sm }}>
                  <Type variant="caption" tone={tag === today ? 'teal' : 'text3'} tabular>
                    {formatDueDate(tag, today)}{tag > today ? ' · kommt noch' : ''}
                  </Type>
                  {eintraege.map((v) => (
                    <Zeile key={`${v.buchung.id}-${v.tag}`}>
                      <BuchungZeile v={v} today={today} />
                    </Zeile>
                  ))}
                </View>
              ))}
              <Nachschub mehr={mehr} />
            </>
          ) : (
            monate.map((m) => (
              <PressableScale
                key={m.tag}
                accessibilityLabel={`${monatName(m.tag)} öffnen`}
                onPress={() => {
                  hapticSelect();
                  setAnker(m.tag);
                  setSicht('monat');
                }}
                pressedScale={0.99}
                style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 48 }}
              >
                <Type variant="body" style={{ flex: 1 }}>{monatName(m.tag)}</Type>
                <View style={{ alignItems: 'flex-end' }}>
                  <Type variant="body" tabular>{euro(m.aus)}</Type>
                  {m.ein > 0 && <Type variant="caption" tone="teal" tabular>+{euro(m.ein)}</Type>}
                </View>
                <ChevronRight size={15} color={colors.text3} strokeWidth={2} />
              </PressableScale>
            ))
          )}
        </GlassPanel>
      </Reveal>

      {regel.length > 0 && (
        <Reveal delay={150}>
          <GlassPanel>
            <PressableScale
              accessibilityLabel={regelOffen ? 'Regelmäßiges ausblenden' : 'Regelmäßiges anzeigen'}
              accessibilityState={{ expanded: regelOffen }}
              onPress={() => {
                hapticSelect();
                setRegelOffen((v) => !v);
              }}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
            >
              <Type variant="eyebrow" tone="text3">Regelmäßig · {regel.length}</Type>
              <DisclosureChevron open={regelOffen} color={colors.text3} />
            </PressableScale>
            <Klapp offen={regelOffen}>
              <View style={{ marginTop: Spacing.xs }}>
                {regel.map((v) => (
                  <Zeile key={v.buchung.id}>
                    <BuchungZeile v={v} today={today} mitDatum zusatz={rruleLabel(v.buchung.rrule!)} umfang="ab" />
                  </Zeile>
                ))}
              </View>
            </Klapp>
          </GlassPanel>
        </Reveal>
      )}

      <Papierkorb />
      {sheet && <KategorienSheet onClose={() => setSheet(false)} />}
    </Screen>
    <QuickAdd ueberTabBar={false} imHaushalt />
    </View>
  );
}

/** Zeile für Zeile statt nebeneinander: am Handy passten vierstellige Beträge
 *  nicht in ein Drittel der Breite. */
function Zahl({ name, wert, kraeftig = false }: { name: string; wert: string; kraeftig?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: Spacing.md }}>
      <Type variant="body" tone={kraeftig ? 'teal' : 'text2'}>{name}</Type>
      <Type variant={kraeftig ? 'heading' : 'body'} tone={kraeftig ? 'teal' : 'text'} tabular>{wert}</Type>
    </View>
  );
}

/** Zuletzt gelöscht — 30 Tage, wie bei Listen und Notizen. */
function Papierkorb() {
  const colors = useColors();
  const today = useToday();
  const { data } = useBuchungenPapierkorb();
  const tun = useHaushaltTun();
  const [offen, setOffen] = useState(false);

  const cutoff = addDays(today, -30);
  const geleert = useRef(false);
  useEffect(() => {
    if (geleert.current || !data) return;
    const alt = data.filter((b) => b.deletedAt && toDateStr(new Date(b.deletedAt)) < cutoff);
    if (alt.length === 0) return;
    geleert.current = true;
    void tun.endgueltig(alt.map((b) => b.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, cutoff]);

  if (!data?.length) return null;
  return (
    <Reveal delay={180}>
      <GlassPanel>
        <PressableScale
          accessibilityLabel={offen ? 'Zuletzt gelöschte ausblenden' : 'Zuletzt gelöschte anzeigen'}
          onPress={() => {
            hapticSelect();
            setOffen((v) => !v);
          }}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <Type variant="eyebrow" tone="text3">Zuletzt gelöscht · {data.length}</Type>
          <DisclosureChevron open={offen} color={colors.text3} />
        </PressableScale>
        <Klapp offen={offen}>
          <View style={{ marginTop: Spacing.xs }}>
            <Type variant="caption" tone="text3" style={{ marginBottom: Spacing.xs }}>Tippen stellt wieder her · nach 30 Tagen endgültig gelöscht.</Type>
            {data.map((b) => (
              <Zeile key={b.id}>
                <PapierkorbZeile
                  title={b.titel}
                  sub={`${mitVorzeichen(b.betrag, b.art)}${b.rrule ? ` · ${rruleLabel(b.rrule)}` : ''} · Gelöscht: ${formatDueDate(toDateStr(new Date(b.deletedAt!)), today)}`}
                  onRestore={() => void tun.zurueckholen(b)}
                  onDeleteForever={() => void tun.endgueltig([b.id])}
                />
              </Zeile>
            ))}
          </View>
        </Klapp>
      </GlassPanel>
    </Reveal>
  );
}
