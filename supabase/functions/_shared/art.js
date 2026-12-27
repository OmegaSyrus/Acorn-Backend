// Shared by the Edge Function and the local creator. Only these cosmetic
// slots exist in Arithmetic. No paths, external resources or game logic.
export const slots = {
  enemy: ["blorp", "surtling", "craggy", "knocker", "svartalf", "gem_dwarf", "wispling", "nixie", "draugr",
    "pixie", "hobgoblin", "boggart", "star_squirrel", "moon_hobgoblin", "fenrir_pup"],
  character: ["robodragon", "bolt_red", "bolt_green", "fox", "bunny", "hedgehog", "turtle", "lion", "eagle", "phoenix",
    "gryphon", "elf_mage", "templar", "slime_knight"],
  weapon: ["basic_shield", "acorn_shield", "sword", "bow", "warhammer", "frost_wand", "magic_staff", "boomerang"],
};

function exact(obj, keys) {
  return obj && typeof obj === "object" && !Array.isArray(obj) &&
    Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k));
}

export const soundEvents = ["appear", "attack", "hit", "defeat"];
export const packLimit = 393216;

// 16 kHz signed little-endian PCM, mono, no container or codec. Only the
// parent and the scoped installation receive these samples. One shot per cue.
function soundBytes(value) {
  if (typeof value !== "string" || value.length < 2136 || value.length > 85336) return 0;
  try {
    const raw = atob(value);
    if (raw.length < 1600 || raw.length > 64000 || raw.length % 2 || btoa(raw) !== value) return 0;
    return raw.length;
  } catch {
    return 0;
  }
}

// v3: an enemy's own attack effect. "shot" frames are drawn facing right and
// only used by an enemy that throws its attack; "impact" plays at 12 fps
// where the blow lands. Every frame of a part is the same square size.
export const effectParts = { shot: { min: 1, max: 4, lo: 8, hi: 32 }, impact: { min: 2, max: 8, lo: 16, hi: 64 } };

function effectError(effect) {
  const parts = Object.keys(effect ?? {}).filter(k => k !== "palette");
  if (!effect || typeof effect !== "object" || Array.isArray(effect) || !Object.hasOwn(effect, "palette") ||
      !parts.length || !parts.every(k => Object.hasOwn(effectParts, k))) {
    return "An effect needs a palette and a shot or impact.";
  }
  const { palette } = effect;
  if (!Array.isArray(palette) || !palette.length || palette.length > 15 ||
      !palette.every(c => typeof c === "string" && /^#[a-fA-F0-9]{6}$/.test(c))) return "Use 1 to 15 RGB hex colours.";
  for (const part of parts) {
    const { min, max, lo, hi } = effectParts[part];
    const frames = effect[part];
    if (!Array.isArray(frames) || frames.length < min || frames.length > max) {
      return `Use ${min} to ${max} ${part} frames.`;
    }
    const size = frames[0]?.length;
    let seen = false;
    for (const rows of frames) {
      if (!Array.isArray(rows) || rows.length !== size || size < lo || size > hi ||
          !rows.every(r => typeof r === "string" && r.length === size && /^[0-9a-f]+$/.test(r) &&
            [...r].every(i => parseInt(i, 16) <= palette.length))) {
        return `Each ${part} frame is a square of ${lo} to ${hi} pixels, the same size in every frame.`;
      }
      seen ||= rows.some(r => /[^0]/.test(r));
    }
    if (!seen) return `The ${part} frames are empty.`;
  }
  return null;
}

export function artError(pack) {
  if (!exact(pack, ["v", "game", "name", "sprites"]) || ![1, 2, 3].includes(pack.v) || pack.game !== "acorn-math" ||
      typeof pack.name !== "string" || !/^[A-Za-z0-9][A-Za-z0-9 '._-]{0,39}$/.test(pack.name) ||
      !Array.isArray(pack.sprites) || !pack.sprites.length || pack.sprites.length > 8) {
    return "Expected an Arithmetic v1, v2 or v3 pack with a short name and 1 to 8 slots.";
  }
  const seen = new Set();
  let total = 0;
  for (const sprite of pack.sprites) {
    const enemy = pack.v >= 2 && sprite?.kind === "enemy";
    const fields = ["kind", "target"];
    if (!enemy || Object.hasOwn(sprite, "palette") || Object.hasOwn(sprite, "rows")) fields.push("palette", "rows");
    if (enemy && Object.hasOwn(sprite, "display_name")) fields.push("display_name");
    if (enemy && Object.hasOwn(sprite, "sounds")) fields.push("sounds");
    if (enemy && pack.v === 3 && Object.hasOwn(sprite, "effect")) fields.push("effect");
    if (fields.length === 2 || !exact(sprite, fields)) return "Unexpected or empty content slot.";
    const { kind, target, palette, rows } = sprite;
    if (typeof kind !== "string" || !Object.hasOwn(slots, kind) || !slots[kind].includes(target) ||
        seen.has(kind + "/" + target)) return "Unknown or repeated sprite target.";
    seen.add(kind + "/" + target);
    if (fields.includes("display_name") && (typeof sprite.display_name !== "string" ||
        !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} '’!-]{0,23}$/u.test(sprite.display_name) ||
        sprite.display_name.trim() !== sprite.display_name)) return "Use a plain enemy name of 1 to 24 characters.";
    if (fields.includes("effect")) {
      const problem = effectError(sprite.effect);
      if (problem) return problem;
    }
    if (fields.includes("sounds")) {
      const sounds = sprite.sounds;
      if (!sounds || typeof sounds !== "object" || Array.isArray(sounds) || !Object.keys(sounds).length) {
        return "Supply at least one enemy sound.";
      }
      for (const [event, clip] of Object.entries(sounds)) {
        const count = soundEvents.includes(event) && soundBytes(clip);
        if (!count) return "Use a supported cue with 50 to 2000 ms of base64 mono PCM16LE at 16000 Hz.";
        total += count;
        if (total > 256000) return "Use up to eight seconds of audio per pack.";
      }
    }
    if (!fields.includes("rows")) continue;
    if (!Array.isArray(palette) || !palette.length || palette.length > 15 ||
        !palette.every(c => typeof c === "string" && /^#[a-fA-F0-9]{6}$/.test(c))) return "Use 1 to 15 RGB hex colours.";
    if (!Array.isArray(rows) || rows.length < 8 || rows.length > 64 ||
        !rows.every(r => typeof r === "string" && r.length === rows.length && /^[0-9a-f]+$/.test(r) &&
          [...r].every(i => parseInt(i, 16) <= palette.length)) || !rows.some(r => /[^0]/.test(r))) {
      return "Use a visible square sprite, 8 to 64 pixels wide, with lowercase hex indices. Zero is transparent.";
    }
  }
  return null;
}
