# Acorn Math game integration handoff

The parent app is **Acorn Grown-ups**. The store title is **Acorn Math: Arithmetic**, the launcher label is **Acorn Math**, and the permanent game ID is `acorn-math`. The backend and Grown-ups support the pilot locally. The Arithmetic checkout now includes the downloader. Use the following checks for signed builds.

## Pairing, progress and restore

- Refresh the game’s contract copy from this repository in a game-side change. Keep the ID and save format stable. Publish the new display name and the expanded skill catalogue with the next build's manifest. Existing manifest reads use the new title through the API.
- Generate a separate installation ID per game. Keep the pair code behind the grown-up gate. Confirm the signed-in adult, family, child and local player. Use IDs for links, even with matching nicknames. Never silently link a new family to an old player or send a previous family’s queued records.
- Sync the non-guest profile map before reading settings, restoring or backing up progress. To restore on a replacement tablet, pair it to the same family and select the existing child. Fetch all snapshots for that child and game. Apply the [merge rules](../contract/games/acorn-math/README.md#merging-snapshots-on-restore) in the game, preserve local runs and write a fresh revision. Handle a stale revision by fetching and merging again. Keep consent checks for uploads.
- Test two same-name children, a second installation and a different game. Confirm unlink, sign-out, app reinstall and account change cannot transfer art, saves or queued data to the wrong child.

## Private content swaps

The [parent battery](parent-battery.md#include-the-desktop-fight-screen) runs the actual Arithmetic Family downloader and fight screen against a disposable local API. The desktop fixture freezes combat for repeatable comparisons. It holds a live Godot session open across the owner's restore action. Compare the before, approved and restored frames with the signed client.

Use the existing device token. The game never receives a parent session or either MCP key.

1. After mapping a profile, on resume and during normal sync, call `GET /v1/children/{child}/games/acorn-math/art-pack` with `Authorization: Device <token>`. The API derives the installation from that credential. Recheck the current pairing, game, child and profile before applying an asynchronous response.
2. A successful `{"active":null}` selects the shipped names, images and sounds and clears all previous overrides. Otherwise `active` contains an opaque `id` and a `pack` matching [the v1 or v2 wire contract](../contract/api-v1.md#optional-agent-access). Skip decoding when the ID is unchanged. The installed ID is local to this pairing, child and game. Never put it into a save snapshot.
3. Enforce [the format and target allowlist](../supabase/functions/_shared/art.js) again before rendering. When an image is present, create an RGBA image in memory, with each hex digit representing one palette entry. Scale with nearest-neighbour sampling and preserve the original anchor, hitbox, animation timing and accessibility cues. The pilot supplies a single static sprite for each slot. Only use it in compatible views.
4. Validate and prepare the entire pack before making an atomic swap at a safe screen transition. Reject unsupported versions, unknown IDs, malformed grids and extra fields. Leave the shipped assets untouched. Never load scripts, scenes, remote URLs, archives or arbitrary filenames. A slot is visible only when the base item or encounter is already available.
5. Default to shipped content for guests, unlinked profiles, invalid state, account changes and denied requests. Clear the old pairing’s cache on removal or re-pair. For this pilot use originals offline until the next successful check. A parent’s removal reaches the game on its next sync. Keep an offline **Use originals** override behind the grown-up gate.
6. Test approval, rejection, replacement, network loss, stale responses after player switching, interrupted writes, revocation, restore and guest isolation in a signed staging build. Grown-ups currently shows approval for download. It has no installation receipt.

For v2 enemies, use `display_name` in visible labels, accessible text and encounter announcements. Fit the name to the available space. Keep the original slot ID for combat, saves, reports and progression. An omitted field uses the shipped default. Prepare mono 16 kHz PCM16LE `AudioStreamWAV` buffers in memory, scale samples to quarter amplitude and play once on `appear`, `attack`, `hit` (enemy takes damage) or `defeat`. Respect the effects bus, volume, mute and audio cues used for accessibility. Stop and release clips on profile change, restore or revocation. The creator compiles any tone arrays before submission. Test all four cues in actual encounters.

The pilot customizes existing slots. Additional roster entries, attacks, animations, stats and spawn logic need a future game-owned schema and gameplay review.

## Google Play proposal

Keep Lava Caves Level 1 free. One permanent full-game purchase is proposed. Restore purchases through the game's Play billing integration. Test purchase, cancellation, refund, offline state and reinstall with test accounts before release. Parent sign-in, sync, Today, creator invitations, approved art, progress and restored saves confer no entitlement. A verified purchase likewise grants no parent or agent permissions. No billing credentials, receipts or entitlement fields belong in these APIs.
