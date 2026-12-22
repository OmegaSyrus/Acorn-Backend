# What is kept, and for how long

Approved by Terrence on 2026-11-17 (24 months). The privacy policy review
still comes before any family outside his own pairs. The backend's scheduled
job (`POST /v1/admin/retention`, daily) does the deleting.

## Collected

Parent email and sign-in ids; child nickname, optional birth year, a picture
chosen from the game's set, random device and profile ids, play events and
saves. Optional agent features store scoped token hashes and private packs containing pixel art, fictional enemy names and short sound effects.
Keep personal details out of names, prompts, artwork and sounds. Use original effects without voices or recordings of children.
The service does not request real names, birthdays, photos, voice, location,
contacts or advertising ids. No ads or third-party analytics.

## Kept

| Data | Kept for | Then |
| --- | --- | --- |
| Raw event batches | while the family is active, up to 24 months after the child's last play | deleted by the scheduled retention job |
| Daily rollups | as long as the raw events they came from | rebuilt or deleted with them |
| Snapshots | the latest per device per child per game | replaced on each upload; deleted with the child |
| Settings | while the child exists | deleted with the child |
| Optional goal token hash | seven days or earlier revocation | deleted |
| Optional art invitation hash | 24 hours or one submission | cleared |
| Proposed content pack | seven days or until reviewed | discarded or approved |
| Approved content pack | until replaced, restored, unlinked, re-paired or authorizing owner removed or demoted | deleted |
| Manifests | for good | no child data in them |
| Consent records | as long as the family exists, plus what the law asks after | |
| A family with no activity for 24 months | | an email warning, 30 days, then deleted |

## On the device

The play log keeps about 2 MB (the current file and one before it). Once
sync is on, it never rotates away lines that have not been uploaded. A
device never holds another family's data. Reset on the main menu clears the
profile's save; removing a profile clears its save file.

## Delete and export

- Per child and per family, from the parent app, and reachable from the
  game's Grown-ups panel (it links to the web page; Apple and Google Play
  require deletion to be easy to reach).
- Delete removes raw events, rollups, snapshots, settings and the child row
  within 30 days, backups included. Devices of a deleted family get `gone`
  and play on unpaired.
- Export is one JSON document (`family.export`): the family, adults,
  children, devices and their profiles, settings, consent records, every
  snapshot and every event line as stored. The owner export includes current approved and pending packs, including audio. Credentials and token hashes are excluded.
- Deleting a child removes their lines from event batches they shared with
  a brother or sister; the other child's lines stay.
