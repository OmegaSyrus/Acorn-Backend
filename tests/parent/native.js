import { execFile } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { promisify } from "node:util";
import assert from "node:assert/strict";
import { PNG } from "pngjs";
import { artError } from "../../supabase/functions/_shared/art.js";

// No adb, editor, exports, or edits in the game checkout. Use copied, already
// imported resources and a fresh app data directory for every test.
export async function renderFight(results, name, active, connection, restore) {
  const { ACORN_GODOT: binary, ACORN_GAME_DIR: game } = process.env;
  if (!binary && !game) {
    console.log("Godot render skipped • set ACORN_GODOT and ACORN_GAME_DIR to include the desktop fight fixture");
    return await restore();
  }
  assert(binary && game, "Set both ACORN_GODOT and ACORN_GAME_DIR");
  assert.equal(artError(active.pack), null);
  assert.match(connection.api, /^http:\/\/127\.0\.0\.1:\d+\/v1$/);
  const parent = resolve(tmpdir());
  const dir = mkdtempSync(join(parent, "acorn-parent-fight-"));
  try {
    for (const folder of ["addons/acorn_family", "logic", "game", "content", "art", "audio", ".godot/imported", ".godot/global_script_class_cache.cfg"]) {
      cpSync(join(game, folder), join(dir, folder), { recursive: true });
    }
    for (const file of ["fixture.cfg", "fixture.tscn", "fight.gd"]) {
      cpSync(join("tests/parent/godot", file), join(dir, file === "fixture.cfg" ? "project.godot" : file));
    }
    const enemyOnly = active.pack.sprites.length === 1;
    const names = Object.fromEntries(active.pack.sprites.filter(s => s.kind === "enemy").map(s => [s.target, s.display_name]));
    const env = {
      HOME: dir, APPDATA: dir, LOCALAPPDATA: dir, XDG_DATA_HOME: dir, XDG_CONFIG_HOME: dir, XDG_CACHE_HOME: dir,
      TEST_API: connection.api, TEST_DEVICE: connection.dev, TEST_PROFILE: connection.profile, TEST_CHILD: connection.child,
      TEST_TOKEN: connection.token, TEST_NAMES: JSON.stringify(names), TEST_OUTPUT: resolve(results, name).replaceAll("\\", "/"),
    };
    for (const key of ["PATH", "SystemRoot", "TEMP", "TMP", "DISPLAY", "XAUTHORITY", "WAYLAND_DISPLAY", "XDG_RUNTIME_DIR"]) {
      if (process.env[key]) env[key] = process.env[key];
    }
    // Godot has the disposable installation credential, never the pack itself.
    // Restore through Grown-ups only after this process has drawn the download.
    const running = promisify(execFile)(binary, [
      "--path", dir, "--position", "-4096,-4096", "--resolution", "960x540", "--audio-driver", "Dummy", "--max-fps", "60", "--quit-after", "3600",
    ], { cwd: dir, env, windowsHide: true, timeout: 65000 });
    try {
      while (!existsSync(join(dir, "approved.flag"))) {
        const early = await Promise.race([running, delay(100)]);
        if (early) throw Error("Godot stopped before download " + early.stderr);
      }
      await restore();
      writeFileSync(join(dir, "restored.flag"), "");
      const { stderr } = await running;
      if (stderr.includes("ERROR:")) throw Error(stderr);
    } finally {
      if (running.child.exitCode === null) running.child.kill();
      await running.catch(() => {});
    }
    for (const foe of Object.keys(names)) {
      const out = resolve(results, name + "-" + foe);
      const frame = state => PNG.sync.read(readFileSync(out + "-" + state + ".png"));
      const original = frame("before"), swapped = frame("approved");
      assert.equal(original.width, 960);
      assert.equal(original.height, 540);
      assert(original.data.equals(frame("restored").data), "Original fight was not restored");
      const slot = active.pack.sprites.find(s => s.kind === "enemy" && s.target === foe);
      assert(slot.display_name);
      for (const cue of Object.keys(slot.sounds)) {
        const parentWav = readFileSync(out + "-" + cue + ".wav");
        const gameWav = readFileSync(out + "-godot-" + cue + ".wav");
        assert.equal(gameWav.readUInt32LE(24), 16000);
        const index = gameWav.indexOf("data");
        assert(index >= 36);
        assert(parentWav.subarray(44).equals(gameWav.subarray(index + 8)), "Wrong sound for " + foe + "/" + cue);
      }
      // Independent regions for the hero, sword, opponent and name. The scene
      // freezes simulation, so any other changes are a regression.
      let hero = 0, weapon = 0, enemy = 0, label = 0, outside = 0;
      for (let i = 0; i < original.data.length; i += 4) {
        if (original.data.readUInt32LE(i) === swapped.data.readUInt32LE(i)) continue;
        const x = i / 4 % 960, y = Math.floor(i / 4 / 960);
        // The real game resizes the nameplate and draws a two-pixel rim.
        if (y >= 362 && y <= 400 && x > 500 && x <= 844) label++;
        else if (y >= 140 && y <= 365 && x > 610 && x < 840) enemy++;
        else if (y >= 180 && y <= 365 && x >= 130 && x < 270) hero++;
        else if (y >= 230 && y <= 365 && x >= 270 && x <= 345) weapon++;
        else outside++;
      }
      const heroOK = enemyOnly ? hero === 0 && weapon === 0 : hero > 40 && weapon > 20;
      assert(heroOK && enemy > 40 && label > 40 && outside === 0,
        "Unexpected changed fight pixels " + JSON.stringify({ hero, enemy, weapon, label, outside }));
      console.log("Desktop Godot • " + slot.display_name + ", four sounds, hero and sword " + (enemyOnly ? "unchanged" : "changed") + ", originals restored");
    }
  } finally {
    if (dirname(dir) === parent) rmSync(dir, { recursive: true, force: true });
  }
}
