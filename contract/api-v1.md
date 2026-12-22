# The /v1 API

Games call only these paths, never Supabase directly, so shipped game
versions keep working if the service underneath changes. `/v1` is never
broken: a new need is a new optional field, or a `/v2` path beside it.

Base address: `https://<project>.supabase.co/functions/v1/api/v1` until the
domain exists (Terrence's to-do), then `https://api.<domain>/v1`. The game
keeps the base address in one setting so a build can point at staging.
Implementation: `supabase/functions/_shared/api.ts` in Acorn-Backend.

## Who calls what

| Caller | Header |
| --- | --- |
| Parent web app | `Authorization: Bearer <Supabase Auth access token>` (email link or Google) |
| Goal MCP | `Authorization: AcornGoal <key>` for one child and game |
| Content creator MCP | `Authorization: AcornArt <key>` for one proposal |
| Game on a device | `Authorization: Device <token>` from pairing |
| Game build (CI) | `Authorization: Publisher <key>` to publish a manifest |
| Scheduled job | `Authorization: Cron <key>` |
| Anyone | only `pair/start`, `pair/poll`, `health` and reading a manifest |

Parents sign in with the Supabase Auth client in the web app (email link and
Google first, more providers later). Linking a second sign-in is Supabase
Auth's identity linking, done while signed in; there is no `/v1/auth` path.
The web app also reads its own family's rows straight from the database,
limited by row-level security; the calls below are what needs more than that.

## Calls

```text
GET    /v1/health
POST   /v1/family                      {consent_version}        parent: make the family (first sign-in)
GET    /v1/family                                               parent: family, adults, children, devices + profiles
DELETE /v1/family                                               owner: delete everything
GET    /v1/family/export                                        parent: family.export JSON
POST   /v1/family/children             {nickname, birth_year?, picture?}
PATCH  /v1/children/{child}            {nickname?, birth_year?, picture?}
DELETE /v1/children/{child}                                     owner
POST   /v1/devices/pair/start          {game, dev, app, code}   anyone (the tablet)
POST   /v1/devices/pair/approve        {code, device_name}      owner or caregiver
GET    /v1/devices/pair/poll?pair_id=                           the tablet
PATCH  /v1/devices/{dev}               {name}                   owner or caregiver
DELETE /v1/devices/{dev}                                        owner or caregiver: the tablet hears "gone"
GET    /v1/devices/{dev}/profiles                               the device itself: its map + the family's children
PUT    /v1/devices/{dev}/profiles      {profiles: [...]}        the device itself
PUT    /v1/events/{game}/{dev}/{first_seq}-{last_seq}           the device itself
GET    /v1/children/{child}/games/{game}/records?days=&limit=   parent: the child's play log lines
GET    /v1/children/{child}/report?days= | ?from=&to=           parent: the child's report, one section per game
GET    /v1/children/{child}/goals                               parent preview of daily and weekly suggestions
POST   /v1/children/{child}/games/{game}/agent-access           owner approves one read-only key with {"approve":true}
DELETE /v1/children/{child}/games/{game}/agent-access           owner revokes that key
GET    /v1/agent/goal                                          AcornGoal key only, no parameters, one summary
POST   /v1/agent/art-pack                                      AcornArt only, one proposal
GET    /v1/children/{child}/games/{game}/devices/{dev}/art-pack owner review
POST   /v1/children/{child}/games/{game}/devices/{dev}/art-pack owner action
GET    /v1/children/{child}/games/{game}/art-pack               linked game installation only
GET    /v1/family/me                                            parent: my weekly email setting, the family's time zone
PATCH  /v1/family/me                   {weekly_email?, tz?}     parent, owner only for family time zone
GET    /v1/family/weekly-email                                  parent: this week's email, to look at
POST   /v1/family/weekly-email/test                             parent: send it to me now (one per 10 minutes)
GET    /v1/children/{child}/games/{game}/snapshots              device or parent of the family
PUT    /v1/children/{child}/games/{game}/snapshots/{dev}        the device itself
GET    /v1/children/{child}/games/{game}/settings               device or parent
PATCH  /v1/children/{child}/games/{game}/settings               device, owner or caregiver
PUT    /v1/games/{game}/manifests/{code}                        publisher
GET    /v1/games/{game}/manifests/{code|latest}                 anyone
POST   /v1/admin/retention                                      cron
POST   /v1/admin/weekly                                         cron: the weekly email
```

Later (threads 5 to 8): `POST /v1/family/invites` (second adult),
`POST /v1/devices/join/{provider}`
(Steam or Xbox silent join).

## Family and consent

The first time a parent signs in, the web app shows the consent text and
calls `POST /v1/family` with its version (`2026-11-v1` today). That makes the
family, the parent its owner, and a consent record (version, time, method).
Nothing a tablet sends is accepted before a family exists and a parent of it
approves the pairing.

## Pairing (no child ever types a login)

1. Game: `POST /v1/devices/pair/start` with `{game, dev, app, code}`.
   Answer `201`: `{pair_id, code: "K7Q-42M", qr_url, expires_in: 600}`
   (`pair_id` is `pr_` and 32 hex digits, the poll's secret). The
   game shows the code and a QR behind the parent PIN. Codes skip look-alike
   letters (no 0, O, 1, I, L) and accept lower case and spaces.
2. Parent, signed in on their phone: `POST /v1/devices/pair/approve` with
   `{code, device_name: "Kitchen tablet"}`. A tablet that belongs to another
   family is refused (`409`) until that family removes it.
3. Game polls `GET /v1/devices/pair/poll?pair_id=` every 3 s, backing off:
   `{state: "waiting", expires_in}`, `{state: "expired"}`, or once approved
   `{state: "approved", device_token, family, dev, name, children: [{child, nickname, picture}]}`.
   The token is handed over once; the server keeps only its hash. It goes in
   `user://device_token.json`, which is never backed up. The pairing is
   forgotten as it is handed over (and as `expired` is answered), so a later
   poll with the same `pair_id` answers `404`: start a new pairing.
4. Game: `PUT /v1/devices/{dev}/profiles` with
   `{profiles: [{profile, child, nickname, picture, guest}]}`: which local
   profile is which child, picked on the tablet behind the PIN. A Guest never
   maps to a child. Profiles are added or updated, never forgotten, so old
   events keep their child. The answer is
   `{profiles: [{profile, child, nickname, picture, guest}], children: [{child, nickname, picture}], created: [{profile, child}]}`
   (`children` and `created` added 2026-11-21; older games ignore them).
5. A profile made on the tablet after pairing (profile plan C4, 2026-11-21):
   send its item with `"child": "new"` and its `nickname` (1 to 24
   characters) and `picture`. The server makes the family child, maps the
   profile to it, and lists it in `created`. Sent again, the profile already
   maps to that child, so no second child is made. Past 12 children in the
   family the whole call answers `409 {error: "conflict", reason: "children_limit", profile}`
   and nothing in it is written. A Guest with `"child": "new"` stays unmapped.
6. `GET /v1/devices/{dev}/profiles` (profile plan C3, 2026-11-21) answers the
   same `{profiles, children}` at any time, so a tablet sees a child a parent
   added or removed on the web after pairing. A removed child leaves
   `children`; a profile that mapped to it keeps its row with `child: null`.
   Only the device itself may call it (`403` for any other device, `410` once
   a parent removed it).

Each game uses its own installation ID. Pairing again rotates credentials and stops agent sharing. A family transfer after removal starts with an empty profile map. Settings and snapshots require a non-guest profile linked to this child on the requesting installation of this game. Upload snapshots under the linked profile ID. Parents in the child's family retain read access.

## Optional agent access

The goals response contains `games` with `game`, `title`, `preview` and owner-only expiry. The six preview fields are `product`, `status`, `goal`, `reason`, `weekly` and `last_save_sync` (Unix seconds or null). Owner approval returns a token once and an ISO expiry seven days later. Replacing or deleting the grant invalidates the previous token. The goal endpoint accepts no selection parameters.

An owner reads `{active, pending, expires_at}` on the installation's art management route. Each non-null pack entry is `{id, pack}`. POST operations use the same path.

| Request body | Result |
| --- | --- |
| `{"action":"invite","approve":true}` | One 24-hour creator token, shown once |
| `{"action":"cancel"}` | Revoke invitation and discard pending content |
| `{"action":"approve","approve":true,"id":"<pending id>"}` | Replace approved content with that reviewed proposal. Include `"reviewed_content":true` for v2. |
| `{"action":"restore","id":"<active id>"}` | Clear approved content and any invitation or proposal |

The agent route accepts a v1 image pack up to 49,152 bytes. The exact fields are `v` (1), `game` (`acorn-math`), `name` (1–40 ASCII characters starting with a letter or digit, then letters, digits, spaces, apostrophes, periods, underscores or hyphens) and `sprites` (1–8 distinct slots). Each sprite has only `kind` (enemy, weapon or character), an allowlisted `target` ID, a `palette` of 1–15 #RRGGBB colours and square `rows` of 8–64 lowercase hex digits per side, top to bottom. Zero is transparent. Digits 1 through f are one-based palette indices. At least one pixel must be visible. No paths, URLs, scripts, stats or entitlement changes. A valid submission consumes the key and returns `201 {"submitted":true}`. A pending pack expires after seven days.

**Content packs (v2)** use the same routes, credentials, game ID and top-level keys with `v: 2`. The maximum body is 393,216 bytes. Weapon and character slots keep the v1 format. An enemy needs `kind`, `target` and at least one of the following changes.

| Fields | Meaning |
| --- | --- |
| `palette` and `rows` together | Same rules as v1 |
| `display_name` | 1–24 Unicode code points, starting with a letter or number. Subsequent characters can also include combining marks, spaces, apostrophes, hyphens and exclamation marks. No trailing space or markup. |
| `sounds` | Nonempty object. Allowed keys are `appear`, `attack`, `hit` and `defeat`. Values are canonical padded base64 strings of raw, headerless, signed 16-bit little-endian mono PCM at 16,000 Hz. Each cue contains 800–32,000 samples. Maximum total 128,000 samples per pack. |

MCP can [render tone sequences locally](../tools/agent/sounds.js). Only encoded PCM reaches this route. Render each cue once at quarter amplitude, respecting in-game mute settings. Unspecified parts use the original game content. Preserve target IDs in saves, events and game logic. Approval of v2 additionally requires `"reviewed_content":true` from a client that can preview names, sounds and images. Older clients cannot approve v2 through their existing approval flow.

The device endpoint returns only `{"active":null}` for shipped content or `{"active":{"id":"<opaque id>","pack":{...}}}` for approved content. A different installation of the same game has its own selection. Clear the cache on account, child or pairing changes. Revalidate the entire pack before applying it.

## Events

`PUT /v1/events/{game}/{dev}/{first_seq}-{last_seq}`, body = event lines for
that range, one per line, `Content-Encoding: gzip` (at most 256 KB
compressed, 4 MB unpacked) or plain text.

- `201 {stored: true, lines, children, unmapped_profiles}`.
- The same range again: `200 {stored: false, duplicate: true, lines}`.
- Every line must be a JSON object; `seq` inside the range and `dev` equal
  to the path when present. Version 2 lines are checked against
  `event.v2.schema.json`; older versions are stored as they are.
- Lines of a profile the device has not mapped are stored and reported in
  `unmapped_profiles`, and stay out of reports until mapped.
- The game saves its upload position only after a `2xx`, and the play log
  never rotates away unsent lines. Guest profiles' lines are never sent.

## Play records

`GET /v1/children/{child}/games/{game}/records?days=30&limit=2000` (parents
of the family only; `days` 1 to 400, `limit` 1 to 5000) answers
`{child, game, days, lines: [...], truncated}`: the event lines of every
profile mapped to the child now, from batches received in the window,
newest first. A profile mapped after its lines were sent counts from then
on. The parent web app builds its summary from these lines.

## Reports (added 2026-11-28)

`GET /v1/children/{child}/report?days=7` (or `?from=<unix s>&to=<unix s>`,
at most 400 days; parents only) answers
`{child, nickname, birth_year, picture, from, to, games: [...]}`, one entry
per game the child has a tablet or a save in. Each game entry has `title`,
`minutes`, `days_played`, `answers`, `right`, `right_pct`, `avg_secs`,
`slow_secs`, `slow`, `levels_cleared`, `fights_won`, `bosses_won`,
`restarts`, `by_skill` (`skill`, `label`, `tries`, `right`, `right_pct`,
`avg_secs`), `by_where`, `practice` (sums missed or right but slow, worst
first: `q`, `skill`, `tries`, `missed`, `slow`, `avg_secs`), `sessions`
(newest first: `start`, `end`, `minutes`, `answers`, `right`, `worlds`),
`cleared` (levels finished in the period, `label` and `num` from the
manifest) and `progress` (all time, from the save snapshots of every device:
`level_setting`, `worlds` with `done`, `total`, `stars`, `complete`, and
`worlds_complete`; `null` before any snapshot). A session is broken by a
10-minute gap or another device; slow is at least 8 s and at least twice the
child's median time. The parent app's report, the printable record and the
weekly email all use it.

## Weekly email (added 2026-11-28)

Each adult turns it on or off with `PATCH /v1/family/me {"weekly_email": false}`
(on by default); `tz` (an IANA zone such as `America/Toronto`, set by the
parent app from the browser) is the family's. `POST /v1/admin/weekly` (cron,
weekly) sends each adult with it on, whose family has a child, the last 7
days of every child, every game, at most once in 6 days and 18 hours. It also
carries the idle-family warning the retention job raises. Until the server
has a mail account (`RESEND_API_KEY` and `ACORN_MAIL_FROM`) nothing sends:
the job answers `{mail_on: false, due}` and the test call `409 {reason: "mail_off"}`,
while the preview still works.

## Snapshots

`PUT .../snapshots/{dev}` with a `family.snapshot` body (at most 512 KB).
The server keeps the latest per child per game per device: `rev` must be
higher than the stored one, else `409 {stored_rev}`; stored, it answers
`200 {stored: true, rev}`. The stored copy's
`child` is set to the path's child. `GET .../snapshots` returns
`{child, game, snapshots: [...]}`, every device's latest, newest first; the
game merges them (`games/acorn-math/README.md`).

## Settings

`GET .../settings` returns `family.settings`. `PATCH .../settings` with
`{"fields": {"daily_minutes": {"value": 30}}}`. Keys and value types come
from the game's latest manifest (`int` with min and max, `bool`, `time` as
`HH:MM` or null, `enum`); an unknown key, a `scope: "device"` key or a bad
value is `422`. The server sets one new `rev` for the change, `at` and `by`
(`parent` or `device:<dev>`), and answers with the whole document. Latest
change wins per field.

## Manifests

A game build publishes its manifest (`manifest.v1.schema.json`) with
`PUT /v1/games/{game}/manifests/{code}` and the publisher key. Anyone may
read one (`GET .../{code}` or `.../latest`); they hold no child data.

## Errors

`{"error": "<code>", "detail": "<text>"}` with codes `bad_request` (400),
`unauthorized` (401), `forbidden` (403), `not_found` (404), `conflict`
(409), `gone` (410: the device was removed; the game drops its token and
plays on unpaired), `too_large` (413), `unprocessable` (422) and `internal`
(500).
