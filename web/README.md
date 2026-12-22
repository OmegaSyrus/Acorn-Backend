# Acorn Grown-ups

Plain HTML and JavaScript, no build step (parent app plan v2, thread 5).

**Today** groups practice goals by linked game. Owners can enable read-only MCP access per child and game. In **Controls**, a separate creator invitation allows one proposed content pack with pixel art, enemy names and sound effects for a specific Arithmetic installation. See [agent setup](../docs/parent-agent.md) and the [game handoff](../docs/game-handoff.md).

- `index.html` + `app.js`: sign in (Google, or an emailed link or the code in that email), make the family, add and edit children, add a tablet with its
  pairing code (or the QR link `#pair/<code>`), rename or remove tablets,
  each child's report (time played, correct answers and questions to review, levels and worlds
  done, sessions, latest answers; one section per game), a printable
  homeschool record for any dates (print or save as PDF), the child's
  controls (only what the game's manifest offers, such as time limits), the
  weekly email switch with a preview and a "send it to me now", download
  everything, delete the family.
  Parents never move a child through the game: no level or world controls.
- `tablet.html` + `tablet.js`: the staging tablet simulator shows a pairing code and QR,
  links a player to each child, sends made-up play lines.
- `pictures/<game>/`: each game's profile pictures as `<id>.png`, plus
  `pictures.json` (ids and names) used until that game has published a
  manifest. The picture menu lists the latest manifest's `pictures`, named by
  its optional `picture_labels`; a child whose picture id has no PNG here
  shows the id itself, so it is never blank. Nicknames are 12 letters, like
  the game (the server still accepts 24). Acorn's 14 are the store's hero
  looks; `bolt_red` and `bolt_green` are Bolt repainted the way the game's
  `game/ui/look.gd` does it.
- `config.js`: the Supabase address, its publishable key (public) and the
  /v1 base. The shared family service uses the existing Oregon project. The browser imports this public configuration directly.

Hosted on GitHub Pages from the repository root (`.nojekyll` there), at
`https://omegasyrus.github.io/Acorn-Backend/web/`. Play records come from
`GET /v1/children/{child}/report` (the same report the weekly email uses) and
`GET /v1/children/{child}/games/{game}/records` for the latest answers.

Supabase settings it needs (Auth, URL configuration): Site URL
`https://omegasyrus.github.io/Acorn-Backend/web/` and the same address in Redirect URLs. Google Cloud OAuth client: authorised redirect URI
`https://xwwjnwnegrdapqkwkfbf.supabase.co/auth/v1/callback`. Function secret
`ACORN_PAIR_URL=https://omegasyrus.github.io/Acorn-Backend/web/#pair` so
the tablet's QR opens this page. The email templates may show
`{{ .Token }}` so a parent can type the code on another device.

## Local run

From the backend root use `python tools/serve_web.py` and open
<http://127.0.0.1:3000/>. This serves the web app and the shared skills list.
It uses the hosted project. Keep the root `.env` outside the web server.
`node tools/check_connection.mjs` checks public sign-in settings and API health.

Open Records to see updates after a tablet uploads. Navigation and sign-out
close the subscription. Google appears once the provider is enabled. See
[deployment](../docs/deploy.md) for redirect URLs and the OAuth client.
