#!/usr/bin/env bash
# Deploys the ChaniLi push server to YOUR Supabase project (free plan is enough).
# Usage:  ./deploy.sh <PROJECT_REF> <APP_ORIGIN>
#   e.g.  ./deploy.sh abcdefghijklmnop https://chanin5770-commits.github.io
# Needs: Node.js (npx) and a Supabase login (the script runs `supabase login` if needed).
set -euo pipefail
REF="${1:?project ref (from the Supabase dashboard URL)}"
ORIGIN="${2:?app origin, e.g. https://<user>.github.io}"
cd "$(dirname "$0")"
SB="npx -y supabase@2"

KEYS=$(npx -y web-push@3.6.7 generate-vapid-keys --json)
VAPID_PUBLIC=$(node -e "console.log(JSON.parse(process.argv[1]).publicKey)" "$KEYS")
VAPID_PRIVATE=$(node -e "console.log(JSON.parse(process.argv[1]).privateKey)" "$KEYS")
PAIRING_CODE=$(node -e "console.log(require('crypto').randomBytes(6).toString('base64url'))")
CRON_SECRET=$(node -e "console.log(require('crypto').randomBytes(24).toString('hex'))")

$SB projects list >/dev/null 2>&1 || $SB login
$SB link --project-ref "$REF"
$SB db push
$SB secrets set --project-ref "$REF" \
  VAPID_PUBLIC_KEY="$VAPID_PUBLIC" VAPID_PRIVATE_KEY="$VAPID_PRIVATE" VAPID_SUBJECT="mailto:noreply@example.com" \
  PAIRING_CODE="$PAIRING_CODE" CRON_SECRET="$CRON_SECRET" ALLOWED_ORIGIN="$ORIGIN" MAX_DEVICES=3
$SB functions deploy chanili-push --project-ref "$REF" --no-verify-jwt

sed -e "s/<PROJECT_REF>/$REF/" -e "s/<CRON_SECRET>/$CRON_SECRET/" supabase/cron.sql > /tmp/chanili-cron.sql
echo
echo "== Last step: paste /tmp/chanili-cron.sql into Supabase → SQL Editor → Run =="
cat /tmp/chanili-cron.sql
echo
echo "== Enter in the app (Settings → push server) =="
echo "Server URL:   https://$REF.supabase.co/functions/v1/chanili-push"
echo "Pairing code: $PAIRING_CODE      (keep it private)"
