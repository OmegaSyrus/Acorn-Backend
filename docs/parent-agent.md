# Acorn Grown-ups and learning goals

Acorn Grown-ups is the family app for every Acorn game. The first game is **Acorn Math: Arithmetic**, with the permanent game ID `acorn-math`. The family, child and game IDs determine links. Two children can have the same nickname. Profile art currently comes from the Arithmetic catalogue.

Each active linked game gets a separate **Today** card for the selected child. Reports, latest answers, live uploads, printouts and controls are grouped by game. The family app uses a single family service today. A product hosted on an independent database will need a connector to that service, an explicit parent-approved mapping between the two sets of child IDs, and separate handling for consent, outages, disconnect and deletion. Never infer a link from a name or reuse a parent session across projects.

## Goal rules in this pilot

- Use the family time zone. Count a day with an answer toward a suggested three practice days from Monday through Sunday. One level clear today satisfies the daily goal.
- For Arithmetic, look for the first unfinished world at the saved difficulty, using the latest active tablet save and the published level IDs. Verify access using the two-world threshold or a grown-up's in-game selection. A recent missed skill can guide a review. Other games use a short practice goal until a progression rule exists.
- With a missing or older-than-48-hour save, uncertain unlock, or daily cap, suggest up to three warm-up questions when allowed. Use recorded sessions only to flag a possibly exhausted cap. The tablet tracks actual play time and enforces limits. Observe bedtime until 05:00. A missing family time zone calls for a check.
- The agent sees only product, status, goal, reason, weekly aim and last save sync. It cannot choose a child or game, read a save, change settings or mark work complete. Only a new game sync changes progress.

## Local MCP setup for a pilot

Use a desktop MCP client with a trusted local process and protected environment variables. This connector uses [MCP over stdio](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) and a scoped Acorn API key. No remote MCP or OAuth server is installed.

1. In the backend checkout with Node 22.12 or newer, run `npm --prefix tools/agent ci --ignore-scripts` and `npm --prefix tools/agent test`.
2. In Grown-ups open the child, choose **Today**, verify the game and tablet, and expand **Read-only agent access**. The family owner checks the approval box and creates a key. The key appears once.
3. Configure a local MCP server using the command `node` with the absolute path to `tools/agent/server.js` as its only argument. Store the key as the process secret `ACORN_GOAL_TOKEN`. Use the client's secret store, never a prompt, command argument or committed file. Use a separate local entry per child and game. Set `ACORN_API` only for a trusted test API. The default comes from `web/config.js`.
4. Ask the agent “What should we aim to finish today?” Its only tool is `get_learning_goal`, with an empty argument object. The tool reads `GET /v1/agent/goal` using `Authorization: AcornGoal <key>`. The server fixes the scope when the parent approves.
5. Choose **Stop sharing** to revoke the key. A replacement invalidates the previous key. Access ends after seven days and also stops on owner demotion, unlinking the profile or device, or deletion. Revocation prevents subsequent reads. An agent provider may retain previous responses.

## Creator MCP and private content

Use a separate local MCP entry for the creator. It can list the supported Arithmetic art slots and propose one pack. It cannot access Today, identify the child or tablet, approve a pack or check a download. The goal connector has no art tools.

1. Install the same Node dependencies as above. In **Grown-ups → child → Controls → Acorn Math: Arithmetic → Custom content**, check the tablet name and installation suffix. Choose **Create one-use creator key**.
2. Run `node` with the absolute path to `tools/agent/creator.js` as its sole argument. Use the client's secret store to supply `ACORN_ART_TOKEN`. Give this process only the creator credential. Set `ACORN_API` to the trusted staging base for testing. The default configuration points at the hosted project.
3. Ask the agent to call `list_art_slots` and `submit_art_pack`. Try the [grumpy giant mushroom](../tools/agent/grumpy-giant-mushroom.json) as the complete tool input. It replaces Blorp’s image, display name and four sound cues. The [name and sound example](../tools/agent/enemy.example.json) keeps original images. The [v1 example](../tools/agent/example.json) changes only images. The [fire blast example](../tools/agent/effect.example.json) (v3) gives the Surtling its own fire blast: the shot it throws and the burst where it lands. Keep personal details, voices and recordings of children out of all proposals.
4. Select **Check for updates**. Read each enemy name, check every target and image and play the sound previews. Confirm the content review for v2 and v3. **Reject pack** keeps any current art. **Approve for download** replaces the whole approved pack. A stale approval fails if the proposed ID has changed. The invitation expires after 24 hours or one accepted submission. Proposals expire after seven days.
5. **Cancel invitation** invalidates the outstanding key and discards any pending submission. **Restore original content** removes the approved images, names and sounds and cancels outstanding work. The next successful sync returns the selection. Re-pairing, unlinking, removal, owner demotion or deletion clears the affected content. Use a build with the Family content downloader. Its local **Use originals** action also works offline. See [game handoff](game-handoff.md).

For a v2 enemy, use a stable `target` and supply any combination of `display_name`, `sounds` and a paired `palette` and `rows`. Omitted elements use the original game content. Each sound can be a short clip in [the API's PCM format](../contract/api-v1.md#optional-agent-access) or up to 16 tone steps, each with integer `hz` (60–2000) and `ms` (50–2000). The connector renders tones locally. Limit each effect to two seconds and the whole pack to eight seconds. Review all four events individually. The creator never sends an audio URL or executable file.

In v3 an enemy can also carry an `effect`: a `palette` of up to 15 colours plus `shot` (1 to 4 square frames of 8 to 32 pixels, drawn facing right) and/or `impact` (2 to 8 square frames of 16 to 64 pixels, played at 12 frames a second where the attack lands, ending small or empty). `list_art_slots` names the enemies that throw their attack; only those show a `shot`. Grown-ups plays each part on a loop before approval. A part left out keeps the game's own effect.

## Release checks

Run the [local parent battery](parent-battery.md) first. It covers both connectors, the owner approval flow, scoped downloads and restore. Image generation is an optional paid run.

Apply both private migrations before the API in an isolated test environment. Review the change to upload ownership before promotion. Family deletion still cascades to uploads, while deleting a transferred installation cannot erase a previous family's reports. The API connection must be the database owner. The browser gets no private table access. Review the [Supabase grants and RLS guidance](https://supabase.com/docs/guides/api/securing-your-api) and run database advisors on the staging stack. Schedule the retention job to clear expired hashes and proposals.

Enable and verify Google and [Supabase manual identity linking](https://supabase.com/docs/guides/auth/auth-identity-linking) on staging. Use **Account and data** from an existing email account, follow the Google redirect, and verify that both sign-ins resolve to the same adult ID, family and links. Check cancellation, an already-associated Google account, email OTP, sign-out and QR resumption. Never merge separate families by matching email or nickname.

Release the API before the browser. Verify the signed game consumer before enabling the art pilot for real families. Review privacy and consent for both connectors, third-party retention, parent moderation, age-appropriate names, art and audio and abuse handling. Configure rate limits and exclude credentials, bodies and pairing secrets from logs. For rollback, stop issuing keys, clear proposed and active art, and keep the device route returning an empty selection so clients return to originals.

Test the signed game with a fictional family and at least two products or fixtures. Verify the family time zone, sync a save and wrong answer, and compare Today and the agent response. Check tablet removal, account changes, key expiry and denial after revocation. Confirm the production privacy notice and parent consent cover sharing with a third-party agent before offering the integration. Roll back the web UI first and disable the goal routes or revoke grants if necessary. Do not drop the table while its triggers are in use.
