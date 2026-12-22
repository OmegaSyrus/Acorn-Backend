# Deploying Acorn Grown-ups and the shared family API

Follow the [parent integration release checks](parent-agent.md#release-checks) for the private migrations, identity linking and optional MCP tools. See the [game handoff](game-handoff.md) for restore, art sync and purchase separation.

The production project is [Acorn Arithmetic](https://supabase.com/dashboard/project/xwwjnwnegrdapqkwkfbf)
in Oregon (`us-west-2`). The game and parent app use
`https://xwwjnwnegrdapqkwkfbf.supabase.co/functions/v1/api/v1`.
The earlier project is staging. Keep its data, credentials and pairings separate.

## Production setup

1. Install the Supabase CLI. The examples use CLI 3.7.0. In this Windows
   checkout, run the following in PowerShell to find the per-user executable.

   ```powershell
   $env:Path = "$env:LOCALAPPDATA\Programs\Supabase;" + $env:Path
   Set-Location F:\Github\Acorn-Backend
   supabase login
   supabase link --project-ref xwwjnwnegrdapqkwkfbf
   ```

2. Email sign-in uses a link or the code in the email. For Google, create a
   [web OAuth client](https://console.cloud.google.com/auth/clients) with
   `https://xwwjnwnegrdapqkwkfbf.supabase.co/auth/v1/callback` as the redirect URI.
   Put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the ignored root
   `.env`. The Google provider in `supabase/config.toml` uses these two
   environment variables. The web app only shows the Google button once
   Supabase reports the provider enabled. Verify a full redirect and sign-in
   with a test adult before inviting families.
3. The planned parent site is `https://omegasyrus.github.io/Acorn-Backend/web/`.
   Publish the production web client there before sending sign-in links to users.
   The loopback redirect `http://127.0.0.1:3000/` supports local UI testing.
4. From the backend root, inspect the linked project and each proposed change.
   The CLI uses the existing config, migrations and function. Skip initialization.

   ```sh
   supabase migration list --remote
   supabase config validate --resolve-env
   supabase config diff --remote
   supabase db push --remote --dry-run
   ```

   After approval of the migration and settings previews, apply just the approved steps.

   ```sh
   supabase db push --yes --remote
   supabase config push --yes
   ```

   The migrations include the private family bucket, row-level access rules
   and live updates. The final setup migration removes the one-row
   connection test and installs the build 96 game manifest. After deployment,
   use `node tools/check_connection.mjs` to check sign-in provider settings,
   the Google callback, API health, tablet controls and anonymous access.
5. Set function secrets in the target project's dashboard. Generate unique
   values for `ACORN_PUBLISH_KEY` and `ACORN_CRON_KEY` for this environment.
   Save the same cron key in Database → Vault as `acorn_cron_key` for steps
   7 and 8. Keep the publisher key in the game's secure build environment.
   Supabase supplies the project URL, database URL and service keys.

   Set `ACORN_APP_URL` to the parent app root and `ACORN_PAIR_URL` to
   that root with `#pair` appended, e.g. `https://parents.example.org/#pair`.
   Include the path if the site lives in a subdirectory. The API appends
   `/<code>` and the [web app](../web/README.md) reads `#pair/<code>`.
   Check that a fresh QR code opens the correct site with its code filled in.
6. Deploy with `supabase functions deploy api --remote=xwwjnwnegrdapqkwkfbf --yes`.
   The checked-in `supabase/config.toml` configures the function to handle
   authentication itself. Check `<base>/health` before continuing.
7. Schedule retention daily (SQL editor; needs the `pg_cron` and `pg_net`
   extensions from Database → Extensions):

   ```sql
   select cron.schedule('acorn-retention', '17 7 * * *', $$
     select net.http_post(
       url := 'https://<ref>.supabase.co/functions/v1/api/v1/admin/retention',
       headers := jsonb_build_object('authorization', 'Cron ' ||
         (select decrypted_secret from vault.decrypted_secrets where name = 'acorn_cron_key')),
       body := '{}'::jsonb
     )
   $$);
   ```

8. Schedule the weekly email (Mondays 13:00 UTC, morning in Canada):

   ```sql
   select cron.schedule('acorn-weekly', '0 13 * * 1', $$
     select net.http_post(
       url := 'https://<ref>.supabase.co/functions/v1/api/v1/admin/weekly',
       headers := jsonb_build_object('authorization', 'Cron ' ||
         (select decrypted_secret from vault.decrypted_secrets where name = 'acorn_cron_key')),
       body := '{}'::jsonb
     )
   $$);
   ```

   It sends nothing until a mail account is set: make a Resend account
   (https://resend.com, free for 3,000 emails a month), verify the sending
   domain, then
   `npx supabase@2 secrets set RESEND_API_KEY=<key> ACORN_MAIL_FROM="Acorn <reports@<domain>>" ACORN_APP_URL=<parent app address>`.
   Use the same account as Supabase Auth's custom SMTP (smtp.resend.com,
   user `resend`, the key as password) so sign-in emails stop being
   rate-limited and can carry the 6-digit code.
9. Publish each game build's manifest from its CI:
   `curl -X PUT -H "Authorization: Publisher $ACORN_PUBLISH_KEY" --data @manifest.json <base>/games/acorn-math/manifests/<code>`.

## Staging today

Staging is project `maphrtpqbqmjfmhgqonq` (region `us-east-2`, not Canada;
separate from the production project in `us-west-2`). Deployed
2026-11-17: migration `20261117000000` applied, bucket `family`, secrets
`ACORN_PUBLISH_KEY` and `ACORN_CRON_KEY` set (copies in Vault as
`acorn_publish_key` and `acorn_cron_key`, Database → Vault), function `api`,
Email and Google sign-in on, daily retention job `acorn-retention` reading
the cron key from Vault.

2026-11-28: function redeployed with reports and the weekly email,
migration `20261128000000` applied, Acorn Mathematics manifest code 55
(with `daily_minutes` and `bedtime`) stored in `manifests` straight through
the Management API (checked against `manifest.v1.schema.json` first), since a
cloud session can't read the publisher key. The weekly cron job is not
scheduled yet: no mail account.

From a cloud session, the database port 5432 is blocked, so `db push` fails.
Run the migration through the Management API instead (HTTPS):
`POST https://api.supabase.com/v1/projects/<ref>/database/query` with
`{"query": "<the migration SQL>"}` and the access token, then add its row to
`supabase_migrations.schema_migrations` so a later `db push` skips it.
`functions deploy api --no-verify-jwt --use-api` needs no Docker.

## Live updates

Only an authenticated adult viewing records subscribes to inserts on
`public.uploads`. The family filter and row-level policy restrict the rows.
After a batch arrives the web app requests the current report from the API.
No live per-answer stream is collected.

A parent changing a time limit triggers an empty Realtime Broadcast on a
random per-pairing topic. It is a public transport for a refresh hint. No
profile data or limit travels in it. The tablet rate-limits hints and reads
the settings again through the device-authenticated API. A new pairing
rotates the topic. A removed device receives no new hints. Normal sync and
resume checks still work when WebSockets are unavailable.

## Checking a deploy

`curl <base>/health` answers `{"ok":true,"api":"v1"}`. Then the pairing
round trip from the contract's `samples/api-pair.json` against staging.

## Secrets

Never commit keys. The service role key stays inside Supabase (the function
reads it from its environment). The parent web app uses only the anon key,
and row-level security limits what it can read.
