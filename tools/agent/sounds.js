import { Buffer } from "node:buffer";

// A short tone sequence is convenient to author over MCP. Only the rendered
// samples travel to Grown-ups. A supplied raw clip is already in wire format.
export function renderCues(input) {
  const pack = structuredClone(input);
  for (const sprite of pack.sprites) {
    for (const [event, notes] of Object.entries(sprite.sounds ?? {})) {
      if (!Array.isArray(notes)) continue;
      const duration = notes.reduce((sum, note) => sum + note.ms, 0);
      if (duration > 2000) throw Error("Cue too long");
      const data = Buffer.alloc(duration * 32);
      let offset = 0;
      for (const { hz, ms } of notes) {
        const length = ms * 16;
        for (let i = 0; i < length; i++) {
          const fade = Math.min(1, i / 100, (length - 1 - i) / 200);
          const wave = Math.sin(2 * Math.PI * hz * i / 16000);
          data.writeInt16LE(Math.round(wave * fade * 24000), offset);
          offset += 2;
        }
      }
      sprite.sounds[event] = data.toString("base64");
    }
  }
  return pack;
}
