// live-pruefen.mjs — steht unter der Adresse wirklich die eben ausgelieferte
// Fassung, und mit der Inhaltsregel, die nur unser Supabase-Projekt nennt?
//
//   node scripts/live-pruefen.mjs <Adresse> <Commit> [<Supabase-Adresse>]
//
// Mehrere Versuche: eine neue Fassung ist nicht überall im selben Moment da.
const VERSUCHE = 10;
const PAUSE_MS = Number(process.env.PAUSE_MS ?? 6000);
const [adresse, commit = '', supabase] = process.argv.slice(2);
const kurz = commit.slice(0, 7);
if (!adresse || kurz.length < 5) {
  console.error('Aufruf: node scripts/live-pruefen.mjs <Adresse> <Commit> [<Supabase-Adresse>]');
  process.exit(2);
}
let zuletzt = '';
for (let i = 1; i <= VERSUCHE; i += 1) {
  try {
    const a = await fetch(new URL(`/fassung.txt?t=${Date.now()}`, adresse), { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
    const zeile = (await a.text()).trim();
    const regel = a.headers.get('content-security-policy') ?? '';
    if (!a.ok || !zeile.startsWith(`${kurz} · `)) zuletzt = a.ok ? `eine andere Fassung (${zeile.slice(0, 60)})` : `Antwort ${a.status}`;
    else if (supabase && (!regel.includes(new URL(supabase).origin) || regel.includes('*.supabase.co'))) zuletzt = 'die Inhaltsregel nennt nicht genau unser Projekt';
    else {
      console.log(`Live: ${zeile}`);
      process.exit(0);
    }
  } catch (e) {
    zuletzt = `nicht erreichbar (${e?.cause?.code ?? e?.name ?? e})`;
  }
  console.log(`Versuch ${i}/${VERSUCHE}: ${zuletzt}`);
  if (i < VERSUCHE) await new Promise((r) => setTimeout(r, PAUSE_MS));
}
console.error(`::error::Unter ${adresse} steht nicht ${kurz}: ${zuletzt}`);
process.exit(1);
