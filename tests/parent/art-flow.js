import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFileSync, writeFileSync } from "node:fs";
import { PNG } from "pngjs";
import { withAgent } from "../../tools/agent/test-client.js";
import { renderCues } from "../../tools/agent/sounds.js";
import { fixtureSheet, generateSheet, toPack } from "./generation.js";
import { renderFight } from "./native.js";

// Independent decoder for the tablet fixture. Verify every pixel and slot,
// including transparent pixels, against the actual parent preview canvas.
function decode(sprite) {
  const rgba = [];
  for (const index of sprite.rows.join("")) {
    if (index === "0") rgba.push(0, 0, 0, 0);
    else rgba.push(...Buffer.from(sprite.palette[parseInt(index, 16) - 1].slice(1), "hex"), 255);
  }
  return Buffer.from(rgba);
}

async function comparePreview(panel, state, pack, out) {
  const figures = panel.locator("[data-" + state + "] figure");
  await figures.first().waitFor();
  assert.equal(await figures.count(), pack.sprites.length);
  for (const [i, sprite] of pack.sprites.entries()) {
    const fig = figures.nth(i);
    assert.equal(await fig.locator("figcaption").innerText(), sprite.kind + " · " + sprite.target);
    if (sprite.display_name) assert.equal(await fig.locator("[data-name]").innerText(), sprite.display_name);
    assert.equal(await fig.locator("audio").count(), Object.keys(sprite.sounds ?? {}).length);
    for (const [event, encoded] of Object.entries(sprite.sounds ?? {})) {
      const button = fig.locator("[data-cue=" + event + "]");
      const audio = fig.locator("[data-cue=" + event + "] + audio");
      const source = await audio.getAttribute("src");
      assert(source.startsWith("data:audio/wav;base64,"));
      const wav = Buffer.from(source.split(",")[1], "base64");
      assert.equal(wav.readUInt32LE(24), 16000);
      const samples = Buffer.from(encoded, "base64");
      assert.equal(wav.length, samples.length + 44);
      for (let j = 0; j < samples.length; j += 2) {
        assert.equal(wav.readInt16LE(j + 44), samples.readInt16LE(j) >> 2);
      }
      if (out) {
        writeFileSync(out + "-" + sprite.target + "-" + event + ".wav", wav);
        assert(await audio.evaluate(a => a.paused && !a.autoplay));
        await audio.evaluate(a => { a.muted = true; a.onplaying = () => { a.dataset.played = "yes"; }; });
        await button.click();
        await fig.locator("[data-cue=" + event + "] + audio[data-played=yes]").waitFor({ state: "attached" });
      }
    }
    if (!sprite.rows) {
      assert.equal(await fig.locator("canvas").count(), 0);
      continue;
    }
    const actual = await fig.locator("canvas").evaluate(c => {
      const ctx = c.getContext("2d");
      return [...ctx.getImageData(0, 0, c.width, c.height).data];
    });
    assert(decode(sprite).equals(Buffer.from(actual)), "Wrong preview pixels for " + sprite.target);
  }
}

function saveTabletPreview(pack, path) {
  const single = pack.sprites.length === 1;
  const side = single ? 384 : 128;
  const tile = single ? side : 64;
  const image = new PNG({ width: side, height: side });
  for (const [i, sprite] of pack.sprites.entries()) {
    const pixels = decode(sprite);
    const n = sprite.rows.length;
    for (let y = 0; y < tile; y++) {
      for (let x = 0; x < tile; x++) {
        const at = (Math.floor(y * n / tile) * n + Math.floor(x * n / tile)) * 4;
        const dst = ((Math.floor(i / 2) * tile + y) * side + (i % 2) * tile + x) * 4;
        image.data.writeUInt32LE(pixels.readUInt32LE(at), dst);
      }
    }
  }
  writeFileSync(path, PNG.sync.write(image));
}

export async function checkArt({ page, api, device, sibling, spare, results, paidKey, replay, connection }) {
  const panel = page.locator(".art-panel").filter({ hasText: "Kitchen" });
  const action = s => panel.locator("[data-action=" + s + "]");
  await panel.locator("summary").click();
  const invite = async () => {
    await action("invite").click();
    return await panel.locator("input").inputValue();
  };
  const submit = async (token, pack, accepted) => {
    await withAgent(api, "creator", token, async call => {
      const slots = JSON.parse((await call("list_art_slots")).content[0].text);
      assert.deepEqual(slots.enemy_content.sounds, ["appear", "attack", "hit", "defeat"]);
      for (const s of pack.sprites) assert(slots[s.kind].includes(s.target));
      const result = await call("submit_art_pack", pack);
      assert.equal(result.isError, !accepted, result.content[0].text);
      if (accepted) assert((await call("submit_art_pack", pack)).isError, "Creator token reused");
    });
  };
  const example = JSON.parse(readFileSync("tools/agent/example.json"));
  const content = JSON.parse(readFileSync("tools/agent/enemy.example.json"));
  const cancelled = await invite();
  await action("cancel").click();
  await action("invite").waitFor();
  await submit(cancelled, example, false);
  assert.equal(await device(), null);

  async function checkSheet(name, bytes) {
    // Save before conversion, so a paid response can be replayed offline
    // even after a failed assertion. Never write tokens or API payloads.
    writeFileSync(results + "/" + name + "-sheet.png", bytes);
    const proposal = toPack(bytes);
    proposal.v = 2;
    const berries = bytes.equals(fixtureSheet(example));
    proposal.name = berries ? content.name : "Dino friends";
    for (const [i, enemy] of content.sprites.entries()) {
      assert.equal(proposal.sprites[i].target, enemy.target);
      Object.assign(proposal.sprites[i], enemy);
      if (!berries) proposal.sprites[i].display_name = ["Jade Chomp", "Sunny Trike"][i];
    }
    await checkPack(name, proposal);
  }

  async function checkPack(name, proposal) {
    const pack = renderCues(proposal);
    writeFileSync(results + "/" + name + "-pack.json", JSON.stringify(pack, null, 2));
    await submit(await invite(), proposal, true);
    await action("refresh").click();
    await comparePreview(panel, "pending", pack, results + "/" + name);
    assert(await action("approve").isDisabled());
    assert(await panel.evaluate(p => p.scrollWidth <= p.clientWidth), "Pack preview overflow");
    await panel.locator("audio").evaluateAll(all => all.forEach(a => a.pause()));
    await panel.screenshot({ path: results + "/" + name + "-review.png" });
    assert.equal(await device(), null, "Unapproved art was visible");
    await panel.locator("[data-reviewed]").check();
    await action("approve").click();
    await comparePreview(panel, "active", pack);
    const active = await device();
    assert.deepEqual(active.pack, pack);
    assert.equal(await sibling(), null);
    assert.equal(await spare(), null);
    saveTabletPreview(active.pack, results + "/" + name + "-tablet.png");

    // Reject a replacement while the original selection remains in use.
    await submit(await invite(), example, true);
    await action("refresh").click();
    await comparePreview(panel, "pending", example);
    await action("cancel").click();
    await action("invite").waitFor();
    assert.deepEqual(await device(), active);
    await renderFight(results, name, active, connection, async () => {
      page.once("dialog", d => d.accept());
      await action("restore").click();
      await action("restore").waitFor({ state: "detached" });
      assert.equal(await device(), null, "Original content was not restored");
    });
    console.log(name + " • creator MCP, reject, approve, exact pixels, names, audio, isolation, restore passed");
  }

  // Exercise the live response decoder every run. The free transport
  // answers in memory and has no access to the provider credential.
  const fixture = await generateSheet("fixture", () => Response.json({
    data: [{ b64_json: fixtureSheet(example).toString("base64") }],
  }));
  const mushroom = JSON.parse(readFileSync("tools/agent/grumpy-giant-mushroom.json"));
  assert.equal(mushroom.sprites[0].display_name, "grumpy giant mushroom");
  await checkPack("mushroom", mushroom);
  await checkSheet("fixture", fixture);
  if (replay) await checkSheet("replay", readFileSync(replay));
  if (paidKey) {
    console.log("Paid extra • requesting one transparent sheet, no retries");
    await checkSheet("generated", await generateSheet(paidKey, fetch));
  }
}
