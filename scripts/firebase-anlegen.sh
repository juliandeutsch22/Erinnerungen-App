#!/usr/bin/env bash
# firebase-anlegen.sh — legt das Firebase-Projekt für Stoa an. Einmal, in der
# Google Cloud Shell (https://shell.cloud.google.com), wo man schon angemeldet ist.
#
# Am Ende steht eine Datei: der Schlüssel des Dienstkontos. Ihr Inhalt gehört in
# das GitHub-Secret FIREBASE_SERVICE_ACCOUNT. Alles Weitere (Datenbank, Speicher,
# Anmeldung, Regeln) richtet der Ablauf „Web-App" bei jedem Lauf selbst ein.
#
# Zweimal ausführen schadet nicht: `bash firebase-anlegen.sh <projekt-id>` setzt
# bei einem schon angelegten Projekt fort.
set -euo pipefail

PROJEKT="${1:-stoa-$(tr -dc 'a-z0-9' </dev/urandom | head -c 6 || true)}"
echo "Projekt: $PROJEKT"
gcloud projects describe "$PROJEKT" >/dev/null 2>&1 || gcloud projects create "$PROJEKT" --name="Stoa"

if [ "$(gcloud billing projects describe "$PROJEKT" --format='value(billingEnabled)')" != "True" ]; then
  mapfile -t KONTEN < <(gcloud billing accounts list --filter='open=true' --format='value(name.basename(),displayName)')
  if [ "${#KONTEN[@]}" -eq 0 ]; then
    echo "Es gibt noch kein Abrechnungskonto. Lege eines an (https://console.cloud.google.com/billing) und starte dann:"
    echo "  bash $0 $PROJEKT"
    exit 1
  fi
  echo "Womit soll abgerechnet werden, falls etwas über die Gratis-Mengen hinausgeht?"
  select WAHL in "${KONTEN[@]}"; do [ -n "${WAHL:-}" ] && break; done
  gcloud billing projects link "$PROJEKT" --billing-account="$(cut -f1 <<<"$WAHL")" >/dev/null
fi

echo "Dienste einschalten (dauert ein, zwei Minuten) …"
gcloud services enable --project="$PROJEKT" \
  firebase.googleapis.com firebasehosting.googleapis.com firebaserules.googleapis.com firebasestorage.googleapis.com \
  firestore.googleapis.com identitytoolkit.googleapis.com storage.googleapis.com cloudfunctions.googleapis.com \
  run.googleapis.com cloudbuild.googleapis.com
gcloud services enable --project="$PROJEKT" \
  artifactregistry.googleapis.com cloudscheduler.googleapis.com eventarc.googleapis.com pubsub.googleapis.com \
  compute.googleapis.com serviceusage.googleapis.com cloudresourcemanager.googleapis.com iam.googleapis.com \
  cloudbilling.googleapis.com firebaseextensions.googleapis.com

echo "Firebase hinzufügen …"
api() { curl -sS -H "Authorization: Bearer $(gcloud auth print-access-token)" -H "x-goog-user-project: $PROJEKT" -H 'Content-Type: application/json' "$@"; }
FB="https://firebase.googleapis.com/v1beta1/projects/$PROJEKT"
if ! api -f "$FB" >/dev/null 2>&1; then
  api -X POST -d '{}' "$FB:addFirebase"
  for _ in $(seq 30); do api -f "$FB" >/dev/null 2>&1 && break; sleep 4; done
  api -f "$FB" >/dev/null 2>&1 || { echo "Firebase ließ sich nicht hinzufügen (siehe Meldung oben). Öffne einmal https://console.firebase.google.com, stimme den Bedingungen zu und starte: bash $0 $PROJEKT"; exit 1; }
fi

KONTO="stoa-auslieferung@$PROJEKT.iam.gserviceaccount.com"
gcloud iam service-accounts describe "$KONTO" --project="$PROJEKT" >/dev/null 2>&1 ||
  gcloud iam service-accounts create stoa-auslieferung --project="$PROJEKT" --display-name="Stoa: Auslieferung über GitHub"
rolle() {
  # Ein eben angelegtes Konto kennt die Rechteverwaltung manchmal noch nicht.
  for _ in 1 2 3 4 5 6; do
    gcloud projects add-iam-policy-binding "$PROJEKT" --member="serviceAccount:$1" --role="$2" --condition=None >/dev/null 2>&1 && return
    sleep 5
  done
  echo "Rolle $2 für $1 ließ sich nicht vergeben."; exit 1
}
echo "Rechte vergeben …"
for R in editor firebase.admin identityplatform.admin datastore.owner storage.admin cloudfunctions.admin run.admin cloudscheduler.admin iam.serviceAccountUser; do
  rolle "$KONTO" "roles/$R"
done
# Unter diesem Konto werden die Functions gebaut und laufen sie.
NUMMER="$(gcloud projects describe "$PROJEKT" --format='value(projectNumber)')"
for R in cloudbuild.builds.builder datastore.user storage.objectAdmin firebaseauth.viewer run.invoker; do
  rolle "$NUMMER-compute@developer.gserviceaccount.com" "roles/$R"
done

ABRECHNUNG="$(gcloud billing projects describe "$PROJEKT" --format='value(billingAccountName.basename())')"
gcloud services enable billingbudgets.googleapis.com --project="$PROJEKT" >/dev/null 2>&1 || true
gcloud billing budgets create --billing-account="$ABRECHNUNG" --display-name="Stoa $PROJEKT" --budget-amount=5 \
  --filter-projects="projects/$PROJEKT" --threshold-rule=percent=0.2 --threshold-rule=percent=1.0 --billing-project="$PROJEKT" >/dev/null 2>&1 &&
  echo "Budgetwarnung eingerichtet: Mail ab 1 und ab 5 (Euro)." ||
  echo "Hinweis: Eine Budgetwarnung ließ sich nicht anlegen. Von Hand: https://console.cloud.google.com/billing/budgets"

DATEI="$HOME/stoa-dienstkonto.json"
(umask 077; gcloud iam service-accounts keys create "$DATEI" --iam-account="$KONTO" --project="$PROJEKT")
cat <<ENDE

Fertig. Jetzt noch:
 1. Die Datei $DATEI herunterladen (startet gleich von selbst).
 2. Ihren ganzen Inhalt auf GitHub als Secret FIREBASE_SERVICE_ACCOUNT eintragen:
    https://github.com/juliandeutsch22/Erinnerungen-App/settings/secrets/actions/new
 3. Die Datei danach löschen, hier und am Rechner:  rm "$DATEI"
ENDE
command -v cloudshell >/dev/null && cloudshell download "$DATEI" || true
