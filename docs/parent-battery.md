# Acorn Grown-ups test battery

Run from the backend checkout. All modes use a fictional family, a loopback API, temporary databases and desktop Chromium. They never require a phone, connect to a paired device, send email or deploy anything.

| Command | Extra art check | Generation requests |
| --- | --- | --- |
| `deno task parent` | A saved mushroom and a deterministic four-sprite sheet through the parent UI, plus checks of both MCP connectors | None |
| `deno task parent --sheet path/to/generated-sheet.png` | The same checks plus a saved PNG | None |
| `deno task parent:paid` | The same checks plus one live image generation | At most one per invocation |

## Setup

Use Node 22.12+, Deno 2.3.3 and a disposable local PostgreSQL 15+ server. The test account must be able to create databases and the roles in the Supabase shim. Use a local test superuser. Give the runner a loopback server URL without a trailing slash, database name or query. The default is `postgresql://postgres@127.0.0.1:54329`.

```powershell
npm --prefix tools/agent ci --ignore-scripts
npm --prefix tests/parent ci --ignore-scripts
node tests/parent/node_modules/playwright-core/cli.js install --only-shell chromium
$env:TEST_DATABASE_URL = 'postgresql://postgres@127.0.0.1:5432'
deno task parent
```

The CI workflow installs the Chromium system dependencies on Linux and runs the free battery. It also validates the sample files with Python. Paid generation is disabled when `CI` is set.

## Include the desktop fight screen

Set both variables in the same shell before running any mode. Use the desktop Godot executable matching an already imported Arithmetic checkout. The example uses Windows paths.

```powershell
$env:ACORN_GAME_DIR = 'F:/Github/Acorn-Mathematics'
$env:ACORN_GODOT = 'F:/Github/Godot_v4.7.2-stable_win64_console.exe'
deno task parent
```

The runner copies the game, Family add-on and existing Godot imports to a temporary directory and starts an off-screen desktop window with a separate data directory and muted audio. The [test scene](../tests/parent/godot/fight.gd) uses a fictional linked profile and its installation credential. The game's real sync requests the approved content from the local API. Once Godot has rendered the swap, the browser restores the originals in Grown-ups. The same process must receive an explicit empty selection from the server and reproduce the original frames pixel for pixel. It checks hero, sword, enemy and name regions, runs the game's appearance, attack, hit and defeat callbacks through the dummy audio driver and matches the samples against the parent preview. Check normal play timing and speaker output in a signed build.

With both variables absent, the runner explicitly skips desktop rendering. It still verifies the approved download and decoded pixels in a simulated installation. Supplying only one variable fails the test.

## Try the grumpy giant mushroom

Every free run submits [this self-contained creator input](../tools/agent/grumpy-giant-mushroom.json) for Blorp. It includes a 64×64 sprite, the exact lowercase name and four short tone sequences. The parent checks each sound before approving. The test confirms the hero and weapon stay unchanged. See the [art prompt](mushroom-prompt.md) for the source of the sprite.

Open `mushroom-review.png` and `mushroom-tablet.png` in the printed results directory. Listen to `mushroom-blorp-appear.wav`, `-attack.wav`, `-hit.wav` and `-defeat.wav`. With desktop rendering enabled, compare `mushroom-blorp-before.png`, `mushroom-blorp-approved.png` and `mushroom-blorp-restored.png`. The downloaded body in `mushroom-pack.json` contains the compiled audio samples. The test uses a disposable family and restores the original content.

## Optional paid run

First run the free battery with the desired desktop settings. For a paid run, supply `OPENAI_API_KEY` through a local secret manager in the runner's environment. Keep it out of source files, browser configuration, prompts and command arguments. Then run `deno task parent:paid`. Merely setting the key never enables generation.

After the free art flow passes, the runner makes one [OpenAI Images API request](https://developers.openai.com/api/reference/resources/images/methods/generate) with `gpt-image-2.6-flare`, low quality and one transparent 1024×1024 PNG. The [fixed prompt](../tests/parent/generation.js) contains only fictional sprites. No account data, game history or agent keys go to the provider. The test process removes the image key before launching Chromium and the MCP servers.

The four quadrants map to Blorp, Craggy, the sword and the fox. Each becomes a 64×64 grid with transparency and up to 15 colours. The runner adds two fictional names and locally synthesized effects. Only the image uses the paid provider. The converter rejects invalid dimensions, blank or opaque cells, edge collisions and invalid packs. A failed request or rejected sheet fails the test. There are no automatic retries or example substitutions. A provider may charge for a request even if the test times out or a later check fails.

Each run prints its local `tests/parent/results/run-*` directory. The runner saves the returned sheet before conversion. Reuse it to diagnose downstream failures without paying again.

```powershell
deno task parent --sheet tests/parent/results/run-XXXXXX/generated-sheet.png
```

Look for the `fixture-`, `generated-` or `replay-` prefix. Compare the sheet, JSON pack, parent review screenshot and decoded tablet PNG. Desktop runs also save before, approved and restored frames for each enemy. Review generated art yourself for age suitability, recognizable subjects, correct slot order, placement and readability. Pixel comparisons alone cannot judge those properties. Results stay local and are ignored by Git.

## Coverage and limits

- The runner checks types and generated contracts, runs the API tests and SQL policies against real PostgreSQL, and tests the two stdio MCP connectors and the PNG conversion code.
- Chromium exercises QR resumption, OTP failure and recovery, consent, Google account linking and re-entry, duplicate nicknames, child edits, three installations, profile mapping and save restoration. A second game fixture checks separation of reports and controls.
- Today is compared with an authorized goal read. A new event completes the goal, then revocation blocks the next read. The browser also checks live reports, print output, weekly preview, a test mailbox and subscription controls.
- The owner cancels a creator invitation and issues a new one. The creator lists permitted slots and submits the JSON. A second submission fails. The preview must match every submitted pixel. The selected installation sees the pack only after approval. A sibling and a second installation cannot fetch it. Rejecting a replacement preserves the active choice. Restoring originals clears the selection.
- Export, unpairing, child deletion, family deletion, storage cleanup and sign-out complete the run. The runner drops the temporary databases.

The browser uses the actual web app and API handlers. Identity providers, Realtime delivery, object storage, email and tablet setup use local fixtures. With desktop rendering enabled, the actual game handles content downloads, validation, rendering and restore. The [game handoff](game-handoff.md) covers signed-build checks. Live provider sign-in and the [release checks](parent-agent.md#release-checks) remain separate.
