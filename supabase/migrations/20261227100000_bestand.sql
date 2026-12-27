-- Der Bestand der Web-App.
--
-- EINE Tabelle für alles, nicht zwölf: die Formen (Aufgabe, Notiz, Termin …)
-- gehören der App (src/data/types.ts) und wachsen dort laufend. Eine zweite,
-- typisierte Fassung hier müsste jedes neue Feld als Migration nachziehen und
-- verlöre es, solange sie fehlt. Abgefragt wird ohnehin nur „was ist seit
-- Stand X neu" — gefiltert und sortiert wird auf dem Gerät, auch ohne Netz.

create table public.staende (
  user_id uuid primary key references auth.users (id) on delete cascade,
  stand   bigint not null default 0
);
comment on table public.staende is
  'Fortlaufender Stand je Konto. Die Zeile wird bei jeder Änderung gesperrt: ein Gerät sieht Stand n nie vor n-1.';

create table public.zeilen (
  user_id   uuid not null references auth.users (id) on delete cascade,
  ablage    text not null check (ablage in (
    'lists','tasks','notes','chats','chatMessages','documents','journal',
    'people','eventPeople','photos','events','einstellungen','schlummer')),
  id        text not null check (length(id) between 1 and 300),
  daten     jsonb not null default '{}'::jsonb check (jsonb_typeof(daten) = 'object'),
  -- Gelöschtes bleibt als leere Zeile stehen, sonst brächte ein Gerät, das
  -- lange offline war, es wieder zurück.
  geloescht boolean not null default false,
  stand     bigint not null,
  primary key (user_id, ablage, id)
);
create unique index zeilen_stand on public.zeilen (user_id, stand);

alter table public.staende enable row level security;
alter table public.zeilen  enable row level security;

revoke all on public.staende, public.zeilen from public, anon, authenticated;
grant select on public.staende, public.zeilen to authenticated;

create policy "eigener Stand" on public.staende for select to authenticated
  using (user_id = (select auth.uid()));
create policy "eigene Zeilen" on public.zeilen for select to authenticated
  using (user_id = (select auth.uid()));

-- Andere Geräte hören auf den Stand, nicht auf die Inhalte: eine kleine
-- Nachricht je Übertragung statt einer je Zeile.
alter publication supabase_realtime add table public.staende;

/**
 * Der einzige Weg, zu schreiben. Je Eintrag:
 *   { ablage, id, felder: {…geänderte Felder…}, weg: ["entfallenes Feld"],
 *     neu: true, geloescht: true }
 * Zusammengeführt wird FELDWEISE: Titel am Rechner und Datum am Telefon
 * geändert — beides bleibt.
 */
create function public.aendern(p_aenderungen jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_ich    uuid := auth.uid();
  v_stand  bigint;
  a        jsonb;
  v_felder jsonb;
  v_weg    text[];
begin
  if v_ich is null then
    raise exception 'nicht angemeldet' using errcode = '28000';
  end if;

  insert into public.staende (user_id) values (v_ich) on conflict do nothing;
  select stand into v_stand from public.staende where user_id = v_ich for update;

  for a in select * from jsonb_array_elements(p_aenderungen) loop
    v_felder := coalesce(a -> 'felder', '{}'::jsonb);
    v_weg := array(select jsonb_array_elements_text(coalesce(a -> 'weg', '[]'::jsonb)));
    v_stand := v_stand + 1;

    if coalesce((a ->> 'geloescht')::boolean, false) then
      insert into public.zeilen (user_id, ablage, id, geloescht, stand)
      values (v_ich, a ->> 'ablage', a ->> 'id', true, v_stand)
      on conflict (user_id, ablage, id)
        do update set daten = '{}'::jsonb, geloescht = true, stand = excluded.stand;
    elsif coalesce((a ->> 'neu')::boolean, false) then
      insert into public.zeilen as z (user_id, ablage, id, daten, stand)
      values (v_ich, a ->> 'ablage', a ->> 'id', v_felder, v_stand)
      on conflict (user_id, ablage, id) do update
        set daten = case when z.geloescht then excluded.daten else (z.daten - v_weg) || excluded.daten end,
            geloescht = false, stand = excluded.stand;
    else
      -- Endgültig Gelöschtes lebt durch eine späte Änderung nicht wieder auf.
      update public.zeilen set daten = (daten - v_weg) || v_felder, stand = v_stand
       where user_id = v_ich and ablage = a ->> 'ablage' and id = a ->> 'id' and not geloescht;
    end if;
  end loop;

  update public.staende set stand = v_stand where user_id = v_ich;
  return v_stand;
end $$;
revoke all on function public.aendern(jsonb) from public, anon;
grant execute on function public.aendern(jsonb) to authenticated;

-- Fotos, Dokumente und Sicherungen: <Konto>/<Name>, nur für das eigene Konto.
insert into storage.buckets (id, name, public, file_size_limit)
values ('dateien', 'dateien', false, 52428800)
on conflict (id) do nothing;

create policy "stoa: eigene Dateien" on storage.objects for all to authenticated
  using (bucket_id = 'dateien' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'dateien' and (storage.foldername(name))[1] = (select auth.uid())::text);
