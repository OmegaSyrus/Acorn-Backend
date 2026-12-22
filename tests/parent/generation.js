import { Buffer } from "node:buffer";
import { PNG } from "pngjs";
import { artError } from "../../supabase/functions/_shared/art.js";

// One synthetic prompt. Never interpolate game logs, names, keys or user input.
export const request = {
  model: "gpt-image-2.6-flare", n: 1, quality: "low", size: "1024x1024", background: "transparent", output_format: "png",
  prompt: "A 2 by 2 pixel art game sprite sheet with exactly FOUR separate original sprites on a fully transparent background. " +
    "Each quadrant is one 512x512 cell. Center each sprite in its cell with generous clear padding on all sides. " +
    "Top left a cheerful jade baby T-rex facing right. Top right an orange baby triceratops facing right. " +
    "Bottom left a single upright rainbow toy sword, grip at bottom. Bottom right a friendly fox knight in teal armor facing right. " +
    "Complete silhouettes, big readable pixels, flat colours and dark outlines. No labels, text, grid, shadows, scenery or borders.",
};

export async function generateSheet(key, send) {
  if (!key) throw Error("Missing image credential");
  const res = await send("https://api.openai.com/v1/images/generations", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(180000),
    headers: { authorization: "Bearer " + key, "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  if (!res.ok) throw Error("Image generation failed (HTTP " + res.status + "). No retry.");
  const { data } = await res.json();
  if (!Array.isArray(data) || data.length !== 1 || !data[0]?.b64_json) throw Error("Expected a single base64 image");
  return Buffer.from(data[0].b64_json, "base64");
}

const targets = [["enemy", "blorp"], ["enemy", "craggy"], ["weapon", "sword"], ["character", "fox"]];
const size = 64;
const cell = 512;

// Simulate a full-size PNG response using the known sprites. All remaining
// steps are identical for the free, live and replay paths.
export function fixtureSheet(example) {
  const png = new PNG({ width: cell * 2, height: cell * 2 });
  png.data.fill(0);
  const [enemy, weapon, fox] = example.sprites;
  [enemy, { ...enemy, palette: ["#362848", "#6caa39", "#ffe886", "#ffffff", "#489889"] }, weapon, fox]
    .forEach(({ rows, palette }, i) => {
      rows.forEach((row, y) => [...row].forEach((hex, x) => {
        if (hex === "0") return;
        const rgb = parseInt(palette[parseInt(hex, 16) - 1].slice(1), 16);
        for (let v = 0; v < 32; v++) {
          let at = ((cell * (i >> 1) + 64 + y * 32 + v) * png.width + cell * (i % 2) + 64 + x * 32) * 4;
          for (let u = 0; u < 32; u++, at += 4) png.data.writeUInt32BE(rgb * 256 + 255, at);
        }
      }));
    });
  return PNG.sync.write(png);
}

// Median cut. Keep the most detailed colour ranges and reserve index 0
// for transparency. Indices are assigned to the original pixel objects.
function indexed(pixels) {
  const groups = [pixels];
  while (groups.length < 15) {
    let range = 0, which, channel;
    for (const group of groups) {
      for (let c = 0; c < 3; c++) {
        const values = group.map(p => p.rgb[c]);
        const span = Math.max(...values) - Math.min(...values);
        if (span > range) {
          range = span;
          which = group;
          channel = c;
        }
      }
    }
    if (!range) break;
    which.sort((a, b) => a.rgb[channel] - b.rgb[channel]);
    const midpoint = (which[0].rgb[channel] + which.at(-1).rgb[channel]) / 2;
    groups.push(which.splice(which.findIndex(p => p.rgb[channel] > midpoint)));
  }
  return groups.map((group, i) => {
    for (const p of group) p.index = (i + 1).toString(16);
    return "#" + [0, 1, 2].map(c => Math.round(group.reduce((s, p) => s + p.rgb[c], 0) / group.length)
      .toString(16).padStart(2, "0")).join("");
  });
}

function sprite(png, i, side = cell) {
  const [kind, target] = targets[i];
  const grid = [];
  const edge = n => Math.floor(n * side / size);
  for (let y = 0; y < size; y++) {
    const row = [];
    for (let x = 0; x < size; x++) {
      const sums = [0, 0, 0];
      let alpha = 0;
      for (let v = edge(y); v < edge(y + 1); v++) {
        let at = ((side * (i >> 1) + v) * png.width + side * (i % 2) + edge(x)) * 4;
        for (let u = edge(x); u < edge(x + 1); u++, at += 4) {
          const a = png.data[at + 3];
          alpha += a;
          for (let c = 0; c < 3; c++) sums[c] += png.data[at + c] * a;
        }
      }
      const area = (edge(x + 1) - edge(x)) * (edge(y + 1) - edge(y));
      row.push(alpha >= 128 * area ? { rgb: sums.map(s => Math.round(s / alpha)) } : null);
    }
    grid.push(row);
  }
  const visible = grid.flat().filter(Boolean);
  if (visible.length < 40 || visible.length > size * size * 0.85) throw Error("Empty or opaque cell for " + target);
  if (grid.some((row, y) => row.some((p, x) => p && (!x || !y || x === size - 1 || y === size - 1)))) {
    throw Error("Sprite touches a cell boundary for " + target);
  }
  const palette = indexed(visible);
  const rows = grid.map(row => row.map(p => p?.index ?? "0").join(""));
  return { kind, target, palette, rows };
}

// Use the same palette conversion for a single, locally generated enemy.
export function enemySprite(bytes, target) {
  const side = bytes.readUInt32BE(16);
  if (side < 64 || side > 2048 || side !== bytes.readUInt32BE(20)) throw Error("Expected a square 64–2048 px PNG");
  return { ...sprite(PNG.sync.read(bytes), 0, side), target };
}

export function toPack(bytes) {
  if (bytes.length < 24 || bytes.length > 10_000_000 || bytes.readUInt32BE(16) !== 1024 || bytes.readUInt32BE(20) !== 1024) {
    throw Error("Expected a 1024×1024 PNG");
  }
  const png = PNG.sync.read(bytes);
  const pack = { v: 1, game: "acorn-math", name: "Parent art test", sprites: targets.map((_, i) => sprite(png, i)) };
  const error = artError(pack);
  if (error) throw Error(error);
  return pack;
}
