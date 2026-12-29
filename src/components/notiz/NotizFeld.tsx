// NotizFeld.tsx — die Schreibfläche in der iPhone-App: Titel, Text und dazwischen
// die Punkte der Checkliste als echte Zeilen zum Abhaken, in ihrer Reihenfolge.
//
// Ein mehrzeiliges Textfeld von iOS kann seine Schrift nicht stückweise ändern.
// Deshalb stehen Überschrift, Fett und Aufzählung hier als kleine Zeichen im Text
// (`# `, `**`, `* `); im Browser zeigt NotizFeld.web.tsx sie geformt. Derselbe Text,
// dieselben Befehle.
import { X } from 'lucide-react-native';
import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { View } from 'react-native';

import { useStrich } from '@/components/DurchStrich';
import { Kaestchen } from '@/components/Kaestchen';
import { keyboardDoneProps } from '@/components/KeyboardDone';
import { PressableScale } from '@/components/PressableScale';
import { TextInput } from '@/components/TextInput';
import { Type } from '@/components/Type';
import { hapticSelect, hapticSuccess } from '@/lib/haptics';
import { alsVerweis, aufgabeVon, stuecke, tagsVon, zielVon } from '@/lib/notizForm';
import { formVon, rohBefehl, type RohBefehl, rohUmbruch } from '@/lib/notizRoh';
import { wahlIn } from '@/lib/notizWahl';
import { Schrift } from '@/theme/schrift';
import { useColors } from '@/theme/ThemeProvider';
import { R, Spacing, T } from '@/theme/theme.tokens';

import type { Befehl, NotizFeldProps } from './feldTyp';

export const KANN_KLAPPEN = false;

const CHECK_RE = /^(\s*- (?:\[[ x]\](?: |$))?)(.*)$/;
const ERLEDIGT_RE = /^\s*- \[x\]/;

/** `ab`: wo der bearbeitbare Text in der Notiz beginnt. */
type Teil = { art: 'titel' | 'text' | 'punkt'; ab: number; text: string; vor?: string };

function teile(body: string): Teil[] {
  const alle = body.split('\n');
  const out: Teil[] = [{ art: 'titel', ab: 0, text: alle[0] }];
  let ab = alle[0].length + 1;
  for (const s of alle.slice(1)) {
    const m = CHECK_RE.exec(s);
    const letzter = out[out.length - 1];
    if (m) out.push({ art: 'punkt', ab: ab + m[1].length, text: m[2], vor: m[1] });
    else if (letzter.art === 'text') letzter.text += `\n${s}`;
    else out.push({ art: 'text', ab, text: s });
    ab += s.length + 1;
  }
  return out;
}

export function NotizFeld(props: NotizFeldProps) {
  const { ref, autoFocus, onAendern, onStand, onWahl, onAufgabe, loese, onZiel, onTag } = props;
  const colors = useColors();
  const strich = useStrich();
  const [body, setBody] = useState(props.anfang);
  const [stelle, setStelle] = useState<{ von: number; bis: number } | null>(null);
  const [fokus, setFokus] = useState(false);
  // Nach einem Befehl setzt das Feld den Cursor einmal selbst.
  const [setzt, setSetzt] = useState<{ i: number; von: number; bis: number } | null>(null);
  const [verlauf, setVerlauf] = useState<{ zurueck: string[]; vor: string[] }>({ zurueck: [], vor: [] });
  const gemerkt = useRef(0);
  const felder = useRef<Record<number, TextInput | null>>({});
  const [abgelehnt, setAbgelehnt] = useState<number | null>(null);
  const [treffer, setTreffer] = useState<number[]>([]);
  const suchwort = useRef('');

  const alle = teile(body);

  const schreibe = (neu: string, cursor?: { von: number; bis: number }, schritt = false) => {
    if (neu === body) return;
    if (schritt || Date.now() - gemerkt.current > 800) setVerlauf((v) => ({ zurueck: [...v.zurueck.slice(-60), body], vor: [] }));
    gemerkt.current = Date.now();
    setBody(neu);
    onAendern(neu);
    if (cursor) springe(neu, cursor.von, cursor.bis);
  };
  const springe = (text: string, von: number, bis: number) => {
    const t = teile(text);
    let i = 0;
    t.forEach((x, k) => {
      if (x.ab <= von) i = k;
    });
    const grenze = (p: number) => Math.max(0, Math.min(t[i].text.length, p - t[i].ab));
    setSetzt({ i, von: grenze(von), bis: grenze(bis) });
    setStelle({ von, bis });
    setTimeout(() => felder.current[i]?.focus(), 30);
  };

  const aendere = (t: Teil, text: string) => {
    // Der Cursor steht dort, wo Alt und Neu wieder gleich werden.
    let hinten = 0;
    while (hinten < Math.min(t.text.length, text.length) && t.text[t.text.length - 1 - hinten] === text[text.length - 1 - hinten]) hinten += 1;
    const cursor = t.ab + text.length - hinten;
    const neu = body.slice(0, t.ab) + text + body.slice(t.ab + t.text.length);
    if (t.art === 'text' && text.length === t.text.length + 1 && neu[cursor - 1] === '\n') {
      const u = rohUmbruch(neu.slice(0, cursor - 1) + neu.slice(cursor), cursor - 1);
      if (u) {
        schreibe(u.text, u);
        return;
      }
    }
    // Neue Punkte oder Zeilen ordnen die Felder neu: der Cursor zieht mit.
    if (teile(neu).length !== alle.length) schreibe(neu, { von: cursor, bis: cursor });
    else {
      schreibe(neu);
      setStelle({ von: cursor, bis: cursor });
    }
  };

  const zeileUm = (pos: number) => {
    const a = body.lastIndexOf('\n', pos - 1) + 1;
    const e = body.indexOf('\n', pos);
    return { a, text: body.slice(a, e === -1 ? body.length : e) };
  };
  const hier = zeileUm(stelle?.von ?? 0);
  const roh = stelle && stelle.von === stelle.bis ? wahlIn(body.slice(hier.a, stelle.von)) : null;
  const wahlVon = roh ? stelle!.von - roh.laenge : null;
  const wahl = fokus && wahlVon !== abgelehnt ? roh : null;
  const wahlText = JSON.stringify(wahl);
  useEffect(() => {
    onWahl(JSON.parse(wahlText) as typeof wahl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wahlText]);

  const form = formVon(hier.text);
  const punktText = CHECK_RE.exec(hier.text)?.[2].trim() ?? '';
  const standText = JSON.stringify({
    fokus,
    form,
    stile: [],
    zurueck: verlauf.zurueck.length > 0,
    vor: verlauf.vor.length > 0,
    punkt: form === 'check' && !ERLEDIGT_RE.test(hier.text) && punktText.length > 0 && aufgabeVon(stuecke(punktText)) === null,
    erledigte: body.split('\n').filter((s) => ERLEDIGT_RE.test(s)).length,
    ueberschriften: body.split('\n').slice(1).filter((s) => /^#{1,2} /.test(s)).length,
  });
  useEffect(() => {
    onStand(JSON.parse(standText) as Parameters<typeof onStand>[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [standText]);

  const ansEnde = () => stelle ?? { von: body.length, bis: body.length };
  const zeitreise = (woher: 'zurueck' | 'vor') => {
    const liste = verlauf[woher];
    if (liste.length === 0) return;
    const ziel = liste[liste.length - 1];
    setVerlauf(woher === 'zurueck' ? { zurueck: liste.slice(0, -1), vor: [...verlauf.vor, body] } : { zurueck: [...verlauf.zurueck, body], vor: liste.slice(0, -1) });
    gemerkt.current = 0;
    setBody(ziel);
    onAendern(ziel);
  };

  useImperativeHandle(ref, () => ({
    befehl(b: Befehl) {
      const zeilen = body.split('\n');
      switch (b) {
        case 'zurueck':
        case 'vor':
          return zeitreise(b);
        case 'verknuepfen': {
          const { von } = ansEnde();
          const at = /(^|\s)$/.test(body.slice(0, von)) ? '@' : ' @';
          return schreibe(body.slice(0, von) + at + body.slice(von), { von: von + at.length, bis: von + at.length }, true);
        }
        case 'erledigteWeg':
          return schreibe(zeilen.filter((s) => !ERLEDIGT_RE.test(s)).join('\n'), undefined, true);
        case 'alleOffen':
          return schreibe(zeilen.map((s) => (ERLEDIGT_RE.test(s) ? s.replace('[x]', '[ ]') : s)).join('\n'), undefined, true);
        case 'erledigteNachUnten': {
          const out: string[] = [];
          for (let i = 0; i < zeilen.length; ) {
            const block: string[] = [];
            while (i < zeilen.length && CHECK_RE.test(zeilen[i])) block.push(zeilen[i++]);
            if (block.length === 0) out.push(zeilen[i++]);
            else out.push(...block.filter((s) => !ERLEDIGT_RE.test(s)), ...block.filter((s) => ERLEDIGT_RE.test(s)));
          }
          return schreibe(out.join('\n'), undefined, true);
        }
        case 'zeileDazu':
        case 'spalteDazu':
        case 'zeileWeg':
        case 'spalteWeg':
        case 'tabelleWeg':
        case 'alleZu':
        case 'alleAuf':
          return;
        default: {
          const r = rohBefehl({ text: body, ...ansEnde() }, b as RohBefehl);
          schreibe(r.text, r, true);
        }
      }
    },
    setze: (neu) => setBody(neu),
    fokus: () => felder.current[0]?.focus(),
    blur: () => Object.values(felder.current).forEach((f) => f?.blur()),
    waehle(was) {
      if (!roh || !stelle) return;
      const text = 'tag' in was ? `#${was.tag} ` : `${alsVerweis(zielVon(was.ziel)!, was.titel)} `;
      const wo = stelle.von - roh.laenge + text.length;
      schreibe(body.slice(0, stelle.von - roh.laenge) + text + body.slice(stelle.von), { von: wo, bis: wo }, true);
    },
    wahlZu: () => setAbgelehnt(wahlVon),
    punkt: () => punktText || null,
    punktWird(text, ziel, titel) {
      const zeilen = body.split('\n');
      const i = zeilen.findIndex((s) => CHECK_RE.exec(s)?.[2].trim() === text);
      if (i < 0) return false;
      zeilen[i] = `${/^\s*/.exec(zeilen[i])![0]}- [ ] ${alsVerweis(zielVon(ziel)!, titel)}`;
      schreibe(zeilen.join('\n'), undefined, true);
      return true;
    },
    suche(q) {
      suchwort.current = q.trim();
      const klein = body.toLowerCase();
      const out: number[] = [];
      if (q.trim()) for (let i = klein.indexOf(q.trim().toLowerCase()); i !== -1; i = klein.indexOf(q.trim().toLowerCase(), i + q.trim().length)) out.push(i);
      setTreffer(out);
      return out.length;
    },
    zeige(n) {
      if (treffer[n] !== undefined) springe(body, treffer[n], treffer[n] + suchwort.current.length);
    },
    zuAbschnitt(name) {
      const i = body.indexOf(`# ${name}`);
      if (i >= 0) springe(body, i + 2 + name.length, i + 2 + name.length);
    },
  }));

  const verweise = [...body.matchAll(/\[(?:\\.|[^\]\\])*\]\((stoa:[^)\s]+)\)/g)].flatMap((m) => stuecke(m[0])).flatMap((x) => ('verweis' in x ? [x] : []));
  const einmal = verweise.filter((v, i) => verweise.findIndex((w) => w.verweis === v.verweis) === i);
  const tags = tagsVon(body);

  const gemeinsam = (t: Teil, i: number) => ({
    ref: (f: TextInput | null) => void (felder.current[i] = f),
    value: t.text,
    onChangeText: (text: string) => aendere(t, text),
    onFocus: () => setFokus(true),
    onBlur: () => setFokus(false),
    selection: setzt?.i === i ? { start: setzt.von, end: setzt.bis } : undefined,
    onSelectionChange: (e: { nativeEvent: { selection: { start: number; end: number } } }) => {
      const s = e.nativeEvent.selection;
      if (setzt?.i === i) setSetzt(null);
      setStelle({ von: t.ab + s.start, bis: t.ab + s.end });
    },
    ...keyboardDoneProps,
  });

  return (
    <View style={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, paddingBottom: Spacing.md }}>
      {alle.map((t, i) => {
        if (t.art === 'titel')
          return (
            <TextInput
              key={i}
              {...gemeinsam(t, i)}
              autoFocus={autoFocus}
              placeholder="Titel"
              placeholderTextColor={colors.text3}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => (alle.length > 1 ? springe(body, alle[1].ab, alle[1].ab) : schreibe(`${body}\n`, { von: body.length + 1, bis: body.length + 1 }))}
              accessibilityLabel="Titel der Notiz"
              style={{ fontFamily: Schrift.titel, fontSize: T.xl + 2, lineHeight: 32, color: colors.text, paddingBottom: Spacing.xs }}
            />
          );
        if (t.art === 'text')
          return (
            <TextInput
              key={i}
              {...gemeinsam(t, i)}
              multiline
              placeholder={alle.length === 2 ? 'Notiz' : undefined}
              placeholderTextColor={colors.text3}
              textAlignVertical="top"
              accessibilityLabel="Notiztext"
              scrollEnabled={false}
              // Scroll-Berührungen auf dem Text gehen an die Scroll-Fläche — sonst
              // fokussiert ein Wisch das Feld und öffnet die Tastatur.
              rejectResponderTermination={false}
              style={{ minHeight: i === alle.length - 1 ? 120 : 24, fontSize: T.md + 1, lineHeight: (T.md + 1) * 1.5, color: colors.text }}
            />
          );
        const done = ERLEDIGT_RE.test(t.vor!);
        const tiefe = Math.floor(/^\s*/.exec(t.vor!)![0].replace(/\t/g, '  ').length / 2);
        const inhalt = stuecke(t.text);
        const aufgabe = aufgabeVon(inhalt);
        const ziel = aufgabe ? inhalt.find((x) => 'verweis' in x) : undefined;
        const name = ziel && 'verweis' in ziel ? loese(ziel.verweis, ziel.titel).titel : t.text;
        const zeileAb = t.ab - t.vor!.length;
        return (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xs, marginLeft: tiefe * 24 }}>
            <PressableScale
              accessibilityLabel={`${name || 'Punkt'} ${done ? 'wieder öffnen' : 'abhaken'}`}
              onPress={() => {
                if (done) hapticSelect();
                else hapticSuccess();
                if (aufgabe && onAufgabe(aufgabe)) return;
                const einzug = /^\s*/.exec(t.vor!)![0];
                schreibe(`${body.slice(0, zeileAb)}${einzug}- [${done ? ' ' : 'x'}] ${body.slice(t.ab)}`, undefined, true);
              }}
              style={{ padding: 10, margin: -8 }}
            >
              <Kaestchen an={done} groesse={20} />
            </PressableScale>
            {aufgabe && ziel && 'verweis' in ziel ? (
              <PressableScale accessibilityLabel={`Aufgabe „${name}“ öffnen`} onPress={() => onZiel(ziel.verweis)} style={{ flex: 1 }}>
                <Type variant="body" tone={done ? 'text3' : 'teal'} numberOfLines={2}>{name}</Type>
              </PressableScale>
            ) : (
              <TextInput
                {...gemeinsam(t, i)}
                accessibilityLabel={`Punkt „${t.text}“ bearbeiten`}
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => {
                  const ende = t.ab + t.text.length;
                  // Ein leerer Punkt beendet die Liste, sonst folgt der nächste.
                  if (!t.text.trim()) schreibe(body.slice(0, zeileAb) + body.slice(ende), { von: zeileAb, bis: zeileAb }, true);
                  else {
                    const neu = `\n${/^\s*/.exec(t.vor!)![0]}- [ ] `;
                    schreibe(body.slice(0, ende) + neu + body.slice(ende), { von: ende + neu.length, bis: ende + neu.length }, true);
                  }
                }}
                style={[{ flex: 1, fontSize: T.md, paddingVertical: 2 }, strich(done)]}
              />
            )}
            <PressableScale
              accessibilityLabel={`Punkt „${name}“ entfernen`}
              onPress={() => {
                hapticSelect();
                schreibe(body.slice(0, zeileAb - 1) + body.slice(t.ab + t.text.length), undefined, true);
              }}
              style={{ padding: Spacing.xs }}
            >
              <X size={14} color={colors.text3} strokeWidth={2} />
            </PressableScale>
          </View>
        );
      })}
      {/* Unter einem Punkt am Ende geht es mit Text weiter. */}
      {alle[alle.length - 1].art !== 'text' && (
        <PressableScale
          accessibilityLabel="Weiterschreiben"
          onPress={() => schreibe(`${body}\n`, { von: body.length + 1, bis: body.length + 1 })}
          pressedScale={1}
          style={{ minHeight: 96, paddingTop: Spacing.sm }}
        >
          {alle.length === 1 && <Type variant="body" tone="text3">Notiz</Type>}
        </PressableScale>
      )}
      {/* Im Textfeld lässt sich nichts antippen: was verknüpft ist, steht darunter. */}
      {(einmal.length > 0 || tags.length > 0) && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, paddingTop: Spacing.sm }}>
          {[
            ...einmal.map((v) => ({ key: v.verweis, name: loese(v.verweis, v.titel).titel, tun: () => onZiel(v.verweis) })),
            ...tags.map((t) => ({ key: `#${t}`, name: `#${t}`, tun: () => onTag(t) })),
          ].map((x) => (
            <PressableScale
              key={x.key}
              accessibilityLabel={`„${x.name}“ öffnen`}
              onPress={x.tun}
              style={{ minHeight: 36, justifyContent: 'center', paddingHorizontal: Spacing.sm + 2, borderRadius: R.md, borderWidth: 1, borderColor: colors.border2 }}
            >
              <Type variant="caption" tone="teal" numberOfLines={1} style={{ maxWidth: 200 }}>{x.name}</Type>
            </PressableScale>
          ))}
        </View>
      )}
    </View>
  );
}
