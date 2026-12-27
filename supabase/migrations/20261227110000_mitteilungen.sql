-- Mitteilungen auch bei geschlossener App.
--
-- Was wann zu melden ist, weiß die App (Zeitzone, Wiederholung, Wartendes,
-- Verfallenes) und legt es als Plan ab. Hier wird nur zur rechten Zeit
-- verschickt: jede Minute sieht `pg_cron` nach und weckt, falls etwas fällig
-- ist, die Edge Function `mitteilungen`.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Nicht über die Schnittstelle erreichbar — nur über die Funktionen unten.
create schema if not exists app;
revoke all on schema app from public, anon, authenticated;

create table app.push_geraete (
  endpunkt text primary key check (endpunkt ~ '^https?://' and length(endpunkt) < 2000),
  user_id  uuid not null references auth.users (id) on delete cascade,
  p256dh   text not null,
  auth     text not null,
  seit     timestamptz not null default now()
);
create index on app.push_geraete (user_id);

create table app.mitteilungen (
  user_id     uuid not null references auth.users (id) on delete cascade,
  tag         text not null,
  faellig     timestamptz not null,
  inhalt      jsonb not null,
  gesendet_am timestamptz,
  versuche    int not null default 0,
  primary key (user_id, tag)
);
create index mitteilungen_offen on app.mitteilungen (faellig) where gesendet_am is null;

-- Schlüsselpaar und Adresse des Versands. Die Funktion legt beides beim ersten
-- Gebrauch selbst an: nichts davon muss jemand von Hand erzeugen oder eintragen.
create table app.versand (
  einzig      boolean primary key default true check (einzig),
  url         text not null,
  geheimnis   text not null default gen_random_uuid()::text || gen_random_uuid()::text,
  oeffentlich text not null,
  privat      jsonb not null
);

alter table app.push_geraete enable row level security;
alter table app.mitteilungen enable row level security;
alter table app.versand enable row level security;

-- ─── Für die App ────────────────────────────────────────────────────────────

create function public.push_anmelden(p_endpunkt text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'nicht angemeldet' using errcode = '28000'; end if;
  if p_endpunkt !~ '^https://' then raise exception 'unzulässige Adresse' using errcode = '22023'; end if;
  -- Dasselbe Gerät kann das Konto wechseln: dann gehört es ab jetzt dem neuen.
  insert into app.push_geraete (endpunkt, user_id, p256dh, auth)
  values (p_endpunkt, auth.uid(), p_p256dh, p_auth)
  on conflict (endpunkt) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;

create function public.push_abmelden(p_endpunkt text) returns void
language sql security definer set search_path = '' as $$
  delete from app.push_geraete where endpunkt = p_endpunkt and user_id = auth.uid();
$$;

/** Ersetzt den Plan ab jetzt: [{ tag, faellig, inhalt: { title, body, url, taskId } }] */
create function public.plan_setzen(p_plan jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'nicht angemeldet' using errcode = '28000'; end if;
  if jsonb_array_length(p_plan) > 1000 then raise exception 'Plan zu lang' using errcode = '22023'; end if;
  -- Zwei Geräte zugleich: nacheinander, nicht ineinander.
  perform pg_advisory_xact_lock(hashtextextended('stoa-plan-' || auth.uid()::text, 0));
  -- Was in diesem Augenblick fällig ist, bleibt: es wird gleich verschickt.
  delete from app.mitteilungen
   where user_id = auth.uid()
     and ((gesendet_am is null and faellig > now()) or faellig < now() - interval '2 days');
  insert into app.mitteilungen (user_id, tag, faellig, inhalt)
  select auth.uid(), x ->> 'tag', (x ->> 'faellig')::timestamptz, x -> 'inhalt'
    from jsonb_array_elements(p_plan) x
   where (x ->> 'faellig')::timestamptz > now()
  on conflict (user_id, tag) do nothing;
end $$;

revoke all on function public.push_anmelden(text, text, text), public.push_abmelden(text), public.plan_setzen(jsonb) from public, anon;
grant execute on function public.push_anmelden(text, text, text), public.push_abmelden(text), public.plan_setzen(jsonb) to authenticated;

-- ─── Für die Edge Function (Dienstschlüssel) ────────────────────────────────

create function public.versand_einrichten(p_url text, p_oeffentlich text, p_privat jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  insert into app.versand (url, oeffentlich, privat) values (p_url, p_oeffentlich, p_privat)
  on conflict (einzig) do update set url = excluded.url
  returning oeffentlich into v;
  return v;
end $$;

/** Nimmt alles Fällige an sich, damit zwei Läufe nichts doppelt schicken. */
create function public.mitteilungen_abholen(p_geheimnis text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v app.versand; r jsonb;
begin
  select * into v from app.versand;
  if v.geheimnis is distinct from p_geheimnis or p_geheimnis is null then return null; end if;
  with genommen as (
    update app.mitteilungen m set gesendet_am = now(), versuche = versuche + 1
     where m.gesendet_am is null and m.faellig <= now()
    returning m.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'user_id', g.user_id, 'tag', g.tag, 'inhalt', g.inhalt,
      'geraete', (select coalesce(jsonb_agg(jsonb_build_object('endpunkt', p.endpunkt, 'p256dh', p.p256dh, 'auth', p.auth)), '[]'::jsonb)
                    from app.push_geraete p where p.user_id = g.user_id))), '[]'::jsonb)
    into r
    from genommen g
   -- Was über eine Stunde liegt, ist keine Erinnerung mehr, sondern Lärm.
   where g.faellig > now() - interval '1 hour';
  return jsonb_build_object('oeffentlich', v.oeffentlich, 'privat', v.privat, 'faellig', r);
end $$;

/** Kein Gerät war erreichbar: in der nächsten Minute noch einmal, höchstens fünfmal. */
create function public.mitteilung_zurueck(p_user uuid, p_tag text) returns void
language sql security definer set search_path = '' as $$
  update app.mitteilungen set gesendet_am = null where user_id = p_user and tag = p_tag and versuche < 5;
$$;

create function public.geraet_vergessen(p_endpunkt text) returns void
language sql security definer set search_path = '' as $$
  delete from app.push_geraete where endpunkt = p_endpunkt;
$$;

revoke all on function public.versand_einrichten(text, text, jsonb), public.mitteilungen_abholen(text),
  public.mitteilung_zurueck(uuid, text), public.geraet_vergessen(text) from public, anon, authenticated;
grant execute on function public.versand_einrichten(text, text, jsonb), public.mitteilungen_abholen(text),
  public.mitteilung_zurueck(uuid, text), public.geraet_vergessen(text) to service_role;

-- ─── Der Takt ───────────────────────────────────────────────────────────────

create function app.mitteilungen_anstossen() returns void
language plpgsql security definer set search_path = '' as $$
declare v app.versand;
begin
  if not exists (select 1 from app.mitteilungen where gesendet_am is null and faellig <= now()) then return; end if;
  select * into v from app.versand;
  if not found then return; end if;
  perform net.http_post(
    url := v.url || '/functions/v1/mitteilungen',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-stoa-geheimnis', v.geheimnis),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000);
end $$;
revoke all on function app.mitteilungen_anstossen() from public, anon, authenticated;

select cron.schedule('stoa-mitteilungen', '* * * * *', 'select app.mitteilungen_anstossen()');
-- pg_cron schreibt über jeden Lauf eine Zeile und räumt sie nie weg.
select cron.schedule('stoa-cron-verlauf', '17 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '2 days'$$);
