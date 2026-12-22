// Access keys live only in this view. Never persist them in a URL or browser storage.
export async function showGoals(box, family, child, { api, esc, gameName, when, refresh }) {
  const base = "/children/" + child.child;
  let games;
  try {
    ({ games } = await api("GET", base + "/goals"));
  } catch (e) {
    box.innerHTML = `<p class="msg err" role="alert">${esc(e.message)}</p>`;
    return;
  }
  if (!box.isConnected) return;
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  box.innerHTML = `<div class="row"><p class="grow muted small">Family time zone · ${esc(family.tz || "Unknown")}</p>
    ${family.role === "owner" && localZone && localZone !== family.tz ? `<button class="ghost" data-zone>Use ${esc(localZone)}</button>` : ""}
    <button class="ghost" data-refresh>Refresh goals</button></div>`;
  box.querySelector("[data-refresh]").onclick = refresh;
  const zone = box.querySelector("[data-zone]");
  if (zone) zone.onclick = async () => {
    zone.disabled = true;
    try {
      await api("PATCH", "/family/me", { tz: localZone });
      if (zone.isConnected) await refresh();
    } catch (e) {
      zone.textContent = e.message;
      zone.disabled = false;
    }
  };
  if (!games.length) {
    box.insertAdjacentHTML("beforeend", '<p class="card">Link a player on a tablet, then refresh goals to see today’s activity.</p>');
  }
  for (const { game, title, preview, expires_at } of games) {
    const card = document.createElement("section");
    card.className = "card";
    const name = gameName(game, title);
    const devices = family.devices.filter(d => d.game === game && d.profiles?.some(p => p.child === child.child && !p.guest));
    card.innerHTML = `<h2>${esc(name)}</h2>
      <p class="muted small">${esc(child.nickname)} · ${esc(devices.map(d => d.name).join(", "))}</p>
      ${preview ? `<div class="goal-text"><h3>${esc(preview.goal)}</h3><p>${esc(preview.reason)}</p></div>
        <p><b>This week</b> · ${esc(preview.weekly)}</p>
        <p class="muted small">Last save sync · ${esc(when(preview.last_save_sync))}</p>`
        : '<p>Today’s goal is unavailable. Try again after the next sync.</p>'}`;
    box.append(card);
    if (family.role !== "owner" || (!preview && !expires_at)) continue;
    const section = document.createElement("div");
    card.append(section);
    const path = base + "/games/" + encodeURIComponent(game) + "/agent-access";
    const renderAccess = (expiry, key) => {
      section.innerHTML = `<hr><details ${expiry ? "open" : ""}>
        <summary>Read-only agent access</summary>
        <p>Anyone with the key can read this game’s updated goals, reasons, completion status and last save sync for seven days. The agent gets no name, answers or saves. Your agent provider may keep responses after you stop sharing.</p>
        ${expiry ? `<p>Sharing until ${esc(when(expiry))}.</p>
          ${key ? `<p>Save the key in your local MCP client’s secret settings as <code>ACORN_GOAL_TOKEN</code>. It appears only once. Keep it out of chats.</p>
            <label>Access key <input readonly autocomplete="off" style="width:100%" type="password"></label>
            <button type="button" class="ghost" data-copy>Copy key</button>` : ""}
          <button class="danger" data-action>Stop sharing</button>`
        : `<label class="row"><input type="checkbox"><span>I approve sharing ${esc(child.nickname)}’s goals for ${esc(name)} with my agent.</span></label>
          <p><button data-action disabled>Create 7-day key</button></p>`}
        <p class="small" role="status"></p></details>`;
      const action = section.querySelector("[data-action]");
      const status = section.querySelector('[role="status"]');
      const approve = section.querySelector('input[type="checkbox"]');
      if (approve) approve.onchange = () => { action.disabled = !approve.checked; };
      if (key) {
        const field = section.querySelector("input");
        field.value = key;
        section.querySelector("[data-copy]").onclick = async () => {
          try {
            await navigator.clipboard.writeText(key);
            status.textContent = "Copied. Keep the key private.";
          } catch {
            field.type = "text";
            field.select();
            status.textContent = "Copy the selected key and keep it private.";
          }
        };
      }
      action.onclick = async () => {
        if (!expiry && !approve.checked) return;
        action.disabled = true;
        if (approve) approve.disabled = true;
        try {
          if (expiry) {
            await api("DELETE", path);
            renderAccess(null);
            section.querySelector("details").open = true;
            section.querySelector('[role="status"]').textContent = "Sharing stopped.";
          } else {
            const result = await api("POST", path, { approve: true });
            if (section.isConnected) renderAccess(result.expires_at, result.token);
          }
        } catch (e) {
          status.textContent = e.message;
          action.disabled = false;
          if (approve) approve.disabled = false;
        }
      };
    };
    renderAccess(expires_at);
  }
}
