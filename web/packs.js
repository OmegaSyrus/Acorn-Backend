// Construct a local, single-play WAV from the validated mono samples. The
// header, rate and gain are fixed here. The creator never supplies a URL.
function soundPreview(encoded) {
  const raw = atob(encoded);
  const bytes = new Uint8Array(44 + raw.length);
  const view = new DataView(bytes.buffer);
  const tag = (at, text) => bytes.set(new TextEncoder().encode(text), at);
  tag(0, "RIFF");
  view.setUint32(4, raw.length + 36, true);
  tag(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, raw.length, true);
  for (let i = 0; i < raw.length; i++) bytes[i + 44] = raw.charCodeAt(i);
  for (let i = 44; i < bytes.length; i += 2) {
    view.setInt16(i, view.getInt16(i, true) >> 2, true);
  }
  let wav = "";
  for (let i = 0; i < bytes.length; i += 4096) wav += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return "data:audio/wav;base64," + btoa(wav);
}

const cues = { appear: "Appears", attack: "Attacks", hit: "Takes a hit", defeat: "Defeated" };

// An enemy's own attack effect plays on a loop at the game's 12 fps, with a
// short rest, until the panel is closed or replaced.
function effectLoop(canvas, frames, palette) {
  const ctx = canvas.getContext("2d");
  let i = 0;
  const step = () => {
    if (!canvas.isConnected) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const rows = frames[i % frames.length];
    rows.forEach((row, y) => [...row].forEach((index, x) => {
      if (index === "0") return;
      ctx.fillStyle = palette[parseInt(index, 16) - 1];
      ctx.fillRect(x, y, 1, 1);
    }));
    i = (i + 1) % (frames.length + 4);
    setTimeout(step, i >= frames.length ? 250 : 1000 / 12);
  };
  step();
}

function preview(element, entry, esc) {
  const { name, sprites } = entry.pack;
  element.innerHTML = `<b>${esc(name)}</b><div class="art-grid">${sprites.map(s =>
    `<figure>${s.rows ? "<canvas></canvas>" : "<span>Original image</span>"}
      <figcaption>${esc(s.kind)} · ${esc(s.target)}</figcaption>
      ${s.display_name ? `<strong data-name>${esc(s.display_name)}</strong>` : ""}
      ${s.sounds ? '<div class="cue-list"></div>' : ""}
      ${s.effect ? '<div class="effect-list"></div>' : ""}</figure>`).join("")}</div>`;
  element.querySelectorAll("figure").forEach((figure, i) => {
    const sprite = sprites[i];
    for (const [event, label] of Object.entries(cues)) {
      if (!sprite.sounds?.[event]) continue;
      const play = document.createElement("button");
      const audio = document.createElement("audio");
      play.type = "button";
      play.className = "ghost";
      play.dataset.cue = event;
      play.setAttribute("aria-label", label + " · " + (sprite.display_name ?? sprite.target));
      audio.preload = "none";
      audio.src = soundPreview(sprite.sounds[event]);
      const reset = () => { play.textContent = "▶ " + label; play.setAttribute("aria-pressed", "false"); };
      reset();
      audio.onpause = reset;
      audio.onended = reset;
      play.onclick = async () => {
        const start = audio.paused;
        document.querySelectorAll(".art-panel audio").forEach(other => other.pause());
        if (!start) return;
        audio.currentTime = 0;
        try {
          await audio.play();
          play.textContent = "■ " + label;
          play.setAttribute("aria-pressed", "true");
        } catch {
          reset();
          element.closest("details").querySelector('[role="status"]').textContent = "Could not preview the sound. Try again before approving.";
        }
      };
      figure.querySelector(".cue-list").append(play, audio);
    }
    for (const part of ["shot", "impact"]) {
      const frames = sprite.effect?.[part];
      if (!frames) continue;
      const box = document.createElement("canvas");
      box.dataset.effect = part;
      box.title = (part === "shot" ? "Attack shot" : "Attack hit") + " · " + (sprite.display_name ?? sprite.target);
      box.width = box.height = frames[0].length;
      figure.querySelector(".effect-list").append(box);
      effectLoop(box, frames, sprite.effect.palette);
    }
    const canvas = figure.querySelector("canvas:not([data-effect])");
    if (!canvas) return;
    const { rows, palette } = sprites[i];
    canvas.width = canvas.height = rows.length;
    const ctx = canvas.getContext("2d");
    rows.forEach((row, y) => [...row].forEach((index, x) => {
      if (index === "0") return;
      ctx.fillStyle = palette[parseInt(index, 16) - 1];
      ctx.fillRect(x, y, 1, 1);
    }));
  });
}

export function artControls(box, child, tablet, { api, esc, when }) {
  const path = `/children/${child.child}/games/acorn-math/devices/${tablet.dev}/art-pack`;
  const details = document.createElement("details");
  details.className = "art-panel";
  details.innerHTML = `<summary>Custom content · ${esc(tablet.name)} · …${esc(tablet.dev.slice(-6))}</summary>
    <p>Change enemy names, sounds and images, or give weapons and characters a new look for ${esc(child.nickname)} on this installation.
    A compatible game update is needed. Purchases and gameplay stay the same.</p>
    <div data-pack></div><p role="status" class="small"></p>`;
  box.append(details);
  const content = details.querySelector("[data-pack]");
  const status = details.querySelector('[role="status"]');
  const button = (action, text, style = "ghost") =>
    `<button type="button" class="${style}" data-action="${action}">${text}</button>`;

  async function update(request, message = "") {
    if (details.hasAttribute("aria-busy")) return;
    details.setAttribute("aria-busy", "true");
    content.querySelectorAll("audio").forEach(audio => audio.pause());
    status.textContent = "Checking content…";
    try {
      const { active, pending, expires_at, token } = await api(request ? "POST" : "GET", path, request);
      if (!box.isConnected) return;
      content.innerHTML = `
        ${active ? `<h3>Approved for download</h3><div data-active></div>
          ${button("restore", "Restore original content", "danger")}` : "<p>Original content selected.</p>"}
        ${pending ? `<h3>Awaiting your review</h3><div data-pending></div>
          <p>Approval replaces the whole pack on the next sync. Anything left out returns to its original version.</p>
          ${pending.pack.v >= 2 ? '<label class="review-content"><input type="checkbox" data-reviewed> I reviewed the names, sounds, images and attack effects for this child.</label>' : ""}
          ${button("approve", "Approve for download", "")} ${button("cancel", "Reject pack")}`
        : expires_at ? `<p>One submission allowed until ${esc(when(expires_at))}.</p>
          ${token ? `<label>Store this one-time key as <code>ACORN_ART_TOKEN</code> in the local creator’s secret settings. Keep it out of chat.
          <input type="password" readonly autocomplete="off"></label>${button("copy", "Copy creator key")}` : ""}
          ${button("cancel", "Cancel invitation", "danger")}`
        : `<p>Invite your agent to submit one content pack within 24 hours. Only a family owner can approve it.
          The creator receives no play records or family details.</p>${button("invite", "Create one-use creator key")}`}
        ${button("refresh", "Check for updates")}`;
      if (pending) preview(content.querySelector("[data-pending]"), pending, esc);
      if (active) preview(content.querySelector("[data-active]"), active, esc);
      const reviewed = content.querySelector("[data-reviewed]");
      if (reviewed) {
        const approve = content.querySelector("[data-action=approve]");
        approve.disabled = true;
        reviewed.onchange = () => { approve.disabled = !reviewed.checked; };
      }
      if (token) content.querySelector("input").value = token;
      status.textContent = message;
      content.onclick = async event => {
        const action = event.target.dataset.action;
        if (!action || details.hasAttribute("aria-busy")) return;
        if (action === "copy") {
          try {
            await navigator.clipboard.writeText(token);
            status.textContent = "Key copied. Keep it private.";
          } catch {
            const field = content.querySelector("input");
            field.type = "text";
            field.select();
            status.textContent = "Copy the selected key and keep it private.";
          }
          return;
        }
        if (action === "refresh") return update();
        if (action === "restore" && !confirm("Restore original images, names and sounds and cancel any pending invitation or proposal?")) return;
        if (action === "approve") return update({ action, id: pending.id, approve: true, reviewed_content: reviewed?.checked }, "Approved for the next sync.");
        if (action === "restore") return update({ action, id: active.id }, "Original content selected for the next sync.");
        if (action === "invite") return update({ action, approve: true });
        if (action === "cancel") return update({ action }, "Sharing stopped. No proposal pending.");
      };
    } catch (e) {
      status.textContent = e.message;
      if (!content.children.length) {
        content.innerHTML = button("refresh", "Retry");
        content.onclick = () => update();
      }
    } finally {
      details.removeAttribute("aria-busy");
    }
  }
  details.ontoggle = () => {
    if (details.open && !content.children.length) update();
    if (!details.open) content.querySelectorAll("audio").forEach(audio => audio.pause());
  };
}
