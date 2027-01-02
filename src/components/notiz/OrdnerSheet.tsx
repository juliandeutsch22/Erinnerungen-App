// OrdnerSheet.tsx — einen Ordner anlegen oder ändern. Ein Ordner enthält, was man
// hineinlegt; ein intelligenter sammelt von selbst, was seinen Regeln entspricht.
import { Trash2 } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';

import { BottomSheet } from '@/components/BottomSheet';
import { Chip } from '@/components/Chip';
import { GlassButton } from '@/components/GlassButton';
import { InsetField } from '@/components/InsetField';
import { OrdnerWahl } from '@/components/notiz/OrdnerWahl';
import { PersonWahl } from '@/components/PersonWahl';
import { PressableScale } from '@/components/PressableScale';
import { Schalter } from '@/components/Schalter';
import { Segment } from '@/components/Segment';
import { AktionsZeile, Aktionen, Group, RowDivider } from '@/components/SheetParts';
import { TextInput } from '@/components/TextInput';
import { Type } from '@/components/Type';
import { Klapp } from '@/components/Zeile';
import { useCreateFolder, useDeleteFolder, useFolders, useMitAnhang, useUpdateFolder } from '@/data/folderQueries';
import { useNotes } from '@/data/noteQueries';
import { useLists } from '@/data/queries';
import type { NoteFolder, OrdnerRegeln } from '@/data/types';
import { hapticSelect, hapticSuccess } from '@/lib/haptics';
import { darunter, moeglicheOrte, notizenIn, passtRegeln, regelnLeer } from '@/lib/ordnerLogic';
import { alleTags } from '@/lib/tags';
import { useToday } from '@/lib/useToday';
import { useEntwurf } from '@/lib/verlassen';
import { webNoOutline } from '@/theme/layout';
import { useColors } from '@/theme/ThemeProvider';
import { Spacing, T } from '@/theme/theme.tokens';

const ART = [
  { value: 'normal', label: 'Ordner' },
  { value: 'smart', label: 'Intelligenter Ordner' },
] as const;
const WIE = [
  { value: 'alle', label: 'Alles trifft zu' },
  { value: 'eines', label: 'Eines genügt' },
] as const;
const ZEITRAUM = [
  { tage: null, label: 'Egal wann' },
  { tage: 1, label: 'Heute' },
  { tage: 7, label: '7 Tage' },
  { tage: 30, label: '30 Tage' },
];
const LEER: OrdnerRegeln = { alle: true };
/** So viele Tags und Listen stehen gleich da. */
const KURZ = 12;

export function OrdnerSheet({
  ordner,
  parentId = null,
  onClose,
  onGeloescht,
}: {
  /** null: ein neuer. */
  ordner: NoteFolder | null;
  parentId?: string | null;
  onClose: () => void;
  onGeloescht?: () => void;
}) {
  const colors = useColors();
  const today = useToday();
  const { data: folders } = useFolders();
  const { data: notes } = useNotes();
  const { data: lists } = useLists();
  const mitAnhang = useMitAnhang();
  const create = useCreateFolder();
  const update = useUpdateFolder();
  const loeschen = useDeleteFolder();

  const [name, setName] = useState(ordner?.name ?? '');
  const [smart, setSmart] = useState(!!ordner?.smart);
  const [regeln, setRegeln] = useState<OrdnerRegeln>(ordner?.smart ?? LEER);
  const [ort, setOrt] = useState<string | null>(ordner ? ordner.parentId : parentId);
  const [offen, setOffen] = useState<'person' | null>(regeln.personId ? 'person' : null);
  const [weg, setWeg] = useState(false);
  const [alleTagsDa, setAlleTagsDa] = useState(false);

  const setze = (patch: Partial<OrdnerRegeln>) => {
    hapticSelect();
    setRegeln((r) => ({ ...r, ...patch }));
  };
  const tags = useMemo(() => {
    const da = alleTags(notes ?? []).map((t) => t.tag);
    // Ein Tag in der Regel, den gerade keine Notiz trägt, bleibt abwählbar.
    return [...new Set([...(ordner?.smart?.tags ?? []), ...da])];
  }, [notes, ordner]);
  const passend = useMemo(
    () => (smart ? (notes ?? []).filter((n) => n.deletedAt === null && passtRegeln(n, regeln, { today, mitAnhang })).length : 0),
    [smart, notes, regeln, today, mitAnhang],
  );

  const kann = name.trim().length > 0 && (!smart || !regelnLeer(regeln)) && !create.isPending;
  const sichern = () => {
    if (!kann) return;
    hapticSuccess();
    lege();
    onClose();
  };
  const werte = { name: name.trim(), parentId: ort, smart: smart ? regeln : null };
  const entwurf = useEntwurf(werte);
  const lege = () => {
    if (ordner) update.mutate({ id: ordner.id, patch: werte });
    else create.mutate(werte);
  };
  const schliessen = () => {
    if (kann) entwurf.verworfen(ordner ? 'Änderungen verworfen' : 'Neuer Ordner verworfen', lege);
    onClose();
  };

  const drunter = ordner ? darunter(folders ?? [], ordner.id) : [];
  const inhalt = ordner && !ordner.smart ? new Set([ordner, ...drunter].filter((f) => !f.smart).flatMap((f) => notizenIn(f, notes ?? [], { today, mitAnhang }).map((n) => n.id))).size : 0;
  const entferne = (mitInhalt: boolean) => {
    if (!ordner) return;
    loeschen.mutate({ folder: ordner, mitInhalt });
    onClose();
    onGeloescht?.();
  };
  const orte = moeglicheOrte(folders ?? [], ordner?.id ?? null);
  const abstand = { marginTop: Spacing.lg, marginBottom: Spacing.sm };
  const schalter = (feld: 'offen' | 'angeheftet' | 'anhang', label: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, paddingHorizontal: Spacing.md }}>
      <Type variant="body">{label}</Type>
      <Schalter an={!!regeln[feld]} accessibilityLabel={label} onWechsel={() => setze({ [feld]: !regeln[feld] })} />
    </View>
  );

  return (
    <BottomSheet
      visible
      title={ordner ? 'Ordner bearbeiten' : 'Neuer Ordner'}
      onClose={schliessen}
      footer={
        <GlassButton accessibilityLabel={ordner ? 'Ordner sichern' : 'Ordner anlegen'} onPress={sichern} disabled={!kann}>
          <Type variant="label" tone="auf">{ordner ? 'Sichern' : 'Anlegen'}</Type>
        </GlassButton>
      }
    >
      <InsetField>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Name des Ordners"
          placeholderTextColor={colors.text3}
          autoFocus={!ordner}
          returnKeyType="done"
          onSubmitEditing={() => !smart && sichern()}
          accessibilityLabel="Name des Ordners"
          style={[{ minHeight: 46, paddingHorizontal: Spacing.md, fontSize: T.md, color: colors.text }, webNoOutline]}
        />
      </InsetField>

      {/* Die Art steht mit dem Anlegen fest: ein Ordner, der plötzlich sammelt,
          verlöre, was darin liegt. */}
      {!ordner && (
        <View style={{ marginTop: Spacing.md }}>
          <Segment werte={ART} wert={smart ? 'smart' : 'normal'} onWahl={(w) => setSmart(w === 'smart')} />
        </View>
      )}

      <Klapp offen={smart}>
        <View>
          <Type variant="caption" tone="text3" style={{ marginTop: Spacing.sm }}>
            Sammelt von selbst alle Notizen, auf die das zutrifft. Verschoben wird dabei nichts.
          </Type>
          <View style={{ marginTop: Spacing.md }}>
            <Segment werte={WIE} wert={regeln.alle ? 'alle' : 'eines'} onWahl={(w) => setze({ alle: w === 'alle' })} />
          </View>

          <Type variant="eyebrow" tone="text3" style={abstand}>Tags</Type>
          {tags.length === 0 ? (
            <Type variant="caption" tone="text3">Noch keine. Schreib in einer Notiz zum Beispiel #garten.</Type>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
              {(alleTagsDa ? tags : tags.slice(0, KURZ)).map((t) => {
                const an = !!regeln.tags?.includes(t);
                return <Chip key={t} label={`#${t}`} active={an} onPress={() => setze({ tags: an ? regeln.tags!.filter((x) => x !== t) : [...(regeln.tags ?? []), t] })} />;
              })}
              {!alleTagsDa && tags.length > KURZ && <Chip label={`${tags.length - KURZ} weitere`} onPress={() => setAlleTagsDa(true)} />}
            </View>
          )}

          <Type variant="eyebrow" tone="text3" style={abstand}>Merkmale</Type>
          <Group>
            {schalter('offen', 'Offene Punkte')}
            <RowDivider />
            {schalter('angeheftet', 'Angeheftet')}
            <RowDivider />
            {schalter('anhang', 'Mit Foto oder Dokument')}
          </Group>

          <Type variant="eyebrow" tone="text3" style={abstand}>Zuletzt bearbeitet</Type>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
            {ZEITRAUM.map((z) => (
              <Chip key={z.label} label={z.label} active={(regeln.tage ?? null) === z.tage} onPress={() => setze({ tage: z.tage })} />
            ))}
          </View>

          {(lists ?? []).length > 0 && (
            <>
              <Type variant="eyebrow" tone="text3" style={abstand}>Liste</Type>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
                {(lists ?? []).map((l) => (
                  <Chip key={l.id} label={l.name} active={regeln.listId === l.id} onPress={() => setze({ listId: regeln.listId === l.id ? null : l.id })} />
                ))}
              </View>
            </>
          )}

          <Type variant="eyebrow" tone="text3" style={abstand}>Person</Type>
          <Klapp offen={offen !== 'person'}>
            <Chip label="Person wählen" onPress={() => setOffen('person')} style={{ alignSelf: 'flex-start' }} />
          </Klapp>
          <Klapp offen={offen === 'person'}>
            <PersonWahl selected={regeln.personId ?? null} onSelect={(personId) => setze({ personId })} />
          </Klapp>

          <Type variant="caption" tone="text2" tabular style={{ marginTop: Spacing.md }}>
            {regelnLeer(regeln) ? 'Wähle mindestens eine Regel.' : passend === 1 ? 'Gerade passt 1 Notiz.' : `Gerade passen ${passend} Notizen.`}
          </Type>
        </View>
      </Klapp>

      {orte.length > 0 && (
        <>
          <Type variant="eyebrow" tone="text3" style={abstand}>Liegt in</Type>
          <OrdnerWahl gewaehlt={ort} onWahl={(id) => { hapticSelect(); setOrt(id); }} ohne="Ganz oben" fuer={ordner?.id ?? null} anlegbar={false} />
        </>
      )}

      {ordner && (
        <View style={{ marginTop: Spacing.lg }}>
          <Klapp offen={weg}>
            <Aktionen>
              <AktionsZeile
                Icon={Trash2}
                label={inhalt > 0 || drunter.length > 0 ? 'Nur den Ordner — der Inhalt bleibt' : 'Ordner löschen'}
                gefahr
                onPress={() => entferne(false)}
              />
              {(inhalt > 0 || drunter.length > 0) && (
                <AktionsZeile
                  Icon={Trash2}
                  label={inhalt === 0 ? 'Samt Unterordnern' : `Samt ${inhalt === 1 ? '1 Notiz' : `${inhalt} Notizen`}${drunter.length > 0 ? ' und Unterordnern' : ''}`}
                  gefahr
                  onPress={() => entferne(true)}
                />
              )}
            </Aktionen>
          </Klapp>
          <Klapp offen={!weg}>
            <PressableScale
              accessibilityLabel="Ordner löschen"
              onPress={() => {
                hapticSelect();
                // Nichts darin: dann gibt es auch nichts zu entscheiden.
                if (inhalt === 0 && drunter.length === 0) entferne(false);
                else setWeg(true);
              }}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, minHeight: 44 }}
            >
              <Trash2 size={16} color={colors.danger} strokeWidth={2} />
              <Type variant="label" tone="danger">Ordner löschen</Type>
            </PressableScale>
          </Klapp>
        </View>
      )}
    </BottomSheet>
  );
}
