// anmeldung-einstellen.mjs — die Anmelde-Einstellungen des echten Projekts.
//
// `supabase db push` überträgt sie nicht, und die Vorgabe eines neuen Projekts
// ist „jeder darf sich registrieren". Deshalb bei jeder Auslieferung: setzen
// und danach von außen nachsehen, ob es wirklich zu ist. Wenn nicht, bricht
// der Ablauf ab, bevor die App live geht.
//
// Braucht SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF, SUPABASE_ANON_KEY,
// STOA_ADRESSE.
const { SUPABASE_ACCESS_TOKEN: token, SUPABASE_PROJECT_REF: ref, SUPABASE_ANON_KEY: anon, STOA_ADRESSE: adresse } = process.env;
const ende = (text) => {
  console.error(`::error::${text}`);
  process.exit(1);
};
if (!token || !ref || !anon || !adresse) ende('SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF, SUPABASE_ANON_KEY und STOA_ADRESSE werden gebraucht.');
const seite = new URL(adresse).origin;

const antwort = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
  method: 'PATCH',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    disable_signup: true,
    external_anonymous_users_enabled: false,
    password_min_length: 8,
    // Wohin Einladung und „Passwort vergessen" führen.
    site_url: seite,
    uri_allow_list: `${seite}/**`,
  }),
});
if (!antwort.ok) ende(`Anmelde-Einstellungen nicht gesetzt (Antwort ${antwort.status}).`);

for (let i = 0; i < 10; i += 1) {
  const s = await fetch(`https://${ref}.supabase.co/auth/v1/settings`, { headers: { apikey: anon } });
  if (s.status === 401) ende('SUPABASE_ANON_KEY gehört nicht zu diesem Projekt.');
  if (s.ok && (await s.json()).disable_signup === true) {
    console.log(`Registrierung ist zu. Links aus Mails führen nach ${seite}.`);
    process.exit(0);
  }
  await new Promise((r) => setTimeout(r, 3000));
}
ende('Die Registrierung ist noch offen. Die App wird nicht ausgeliefert.');
