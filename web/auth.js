// Parent authentication. Keep the pending QR code across the OAuth redirect.
const redirectTo = new URL("./", location.href).href;
let googleReady = false;
let email = "";

export async function discoverProviders(config) {
  try {
    const response = await fetch(config.supabaseUrl + "/auth/v1/settings", {
      headers: { apikey: config.supabaseKey },
    });
    googleReady = response.ok && (await response.json()).external?.google === true;
    const provider = document.getElementById("googleOption");
    if (provider) provider.hidden = !googleReady;
    const link = document.getElementById("linkGoogle");
    if (link) link.hidden = !googleReady;
  } catch { /* email remains available */ }
}

export function forgetEmail() {
  email = "";
}

export function accountLink(app, sb, user) {
  const box = app.querySelector("#identities");
  if (user.identities?.some(i => i.provider === "google") || user.app_metadata?.providers?.includes("google")) {
    box.textContent = "Google sign-in connected.";
    return;
  }
  const button = document.createElement("button");
  button.id = "linkGoogle";
  button.className = "ghost";
  button.textContent = "Link Google sign-in to this account";
  button.hidden = !googleReady;
  box.append(button);
  button.onclick = async () => {
    button.disabled = true;
    try {
      const current = await sb.auth.getUser();
      if (!button.isConnected || current.data.user?.id !== user.id) throw new Error();
      const result = await sb.auth.linkIdentity({ provider: "google", options: { redirectTo } });
      if (result.error) throw result.error;
    } catch {
      box.querySelector("[role=status]")?.remove();
      const note = document.createElement("p");
      note.setAttribute("role", "status");
      note.textContent = "Couldn’t link Google. Keep using your existing sign-in. Separate family accounts cannot be merged here.";
      box.append(note);
      button.disabled = false;
    }
  };
}

export function signIn(app, sb, pending) {
  app.innerHTML = `
    <div class="grove" aria-hidden="true"><i class="fox"></i><i class="hedgehog"></i></div>
    <section class="welcome" aria-labelledby="welcome-title">
      <div class="brand"><img src="./icons/acorn-180.png" alt="" width="44" height="44">Acorn</div>
      <h1 id="welcome-title">Grown-ups</h1>
      <p class="intro">See today’s goals, follow progress and set play limits across all your Acorn games.</p>
      <p class="pair-note" id="pendingPair" hidden></p>
      <div id="googleOption" ${googleReady ? "" : "hidden"}>
        <button class="google" id="google" type="button">
          <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
            <path fill="#4285f4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.56c2.08-1.92 3.28-4.74 3.28-8.09Z"/>
            <path fill="#34a853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.76c-.98.66-2.23 1.05-3.72 1.05-2.86 0-5.29-1.93-6.16-4.53H2.16v2.84A11 11 0 0 0 12 23Z"/>
            <path fill="#fbbc05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.16a11 11 0 0 0 0 9.88Z"/>
            <path fill="#ea4335" d="M12 5.37c1.62 0 3.06.56 4.19 1.64l3.15-3.15A10.56 10.56 0 0 0 12 1a11 11 0 0 0-9.84 6.06L5.84 9.9C6.71 7.3 9.14 5.37 12 5.37Z"/>
          </svg>Continue with Google
        </button>
        <div class="or">or</div>
      </div>
      <form id="emailForm">
        <label for="email">Parent email</label>
        <input id="email" type="email" required placeholder="you@example.com" autocomplete="email" autocapitalize="none" spellcheck="false">
        <button type="submit">Email me a sign-in link</button>
      </form>
      <form id="codeForm" hidden>
        <p id="sent"></p>
        <label for="otp">Code from your email</label>
        <input id="otp" inputmode="numeric" required pattern="[0-9 ]+" autocomplete="one-time-code" placeholder="Enter code">
        <button type="submit">Verify code</button>
        <button class="text-action" type="button" id="changeEmail">Use another email or resend</button>
      </form>
      <p id="authError" role="alert" hidden></p>
      <p class="fine-print">Only grown-ups need an account. Children play on their tablet.</p>
    </section>`;
  const el = (id) => app.querySelector("#" + id);
  if (pending) {
    el("pendingPair").hidden = false;
    el("pendingPair").textContent = "Sign in to link tablet " + pending + ".";
  }
  el("email").value = email;
  const error = el("authError");
  let busy = false;
  async function submit(button, progress, task) {
    if (busy) return;
    busy = true;
    const original = button.innerHTML;
    const buttons = [...app.querySelectorAll("button")];
    buttons.forEach((b) => b.disabled = true);
    error.hidden = true;
    button.textContent = progress;
    try {
      const { error: problem } = await task();
      if (problem) throw problem;
      return true;
    } catch (e) {
      error.hidden = false;
      error.textContent = e.status === 429 ? "Please wait a minute before trying again."
        : e.code === "otp_expired" ? "That code has expired or is incorrect. Try the newest one."
        : e.status ? e.message : "Couldn’t connect. Check your internet connection and try again.";
      return false;
    } finally {
      busy = false;
      buttons.forEach((b) => b.disabled = false);
      button.innerHTML = original;
    }
  }
  el("google").onclick = () => submit(el("google"), "Opening Google…", () =>
    sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo } }));
  el("emailForm").onsubmit = async (event) => {
    event.preventDefault();
    email = el("email").value.trim();
    const sentTo = email;
    const ok = await submit(el("emailForm").querySelector("button"), "Sending…", () =>
      sb.auth.signInWithOtp({ email: sentTo, options: { emailRedirectTo: redirectTo } }));
    if (!ok || !error.isConnected) return;
    email = sentTo;
    el("emailForm").hidden = true;
    el("codeForm").hidden = false;
    el("sent").textContent = "Open the link sent to " + email + " on this device, or enter the code if your email includes one.";
    el("otp").focus();
  };
  el("changeEmail").onclick = () => {
    el("emailForm").hidden = false;
    el("codeForm").hidden = true;
    error.hidden = true;
    el("otp").value = "";
    el("email").focus();
  };
  el("codeForm").onsubmit = (event) => {
    event.preventDefault();
    const token = el("otp").value.replace(/\s/g, "");
    if (!token) return;
    submit(el("codeForm").querySelector("button"), "Verifying…", () => sb.auth.verifyOtp({ email, token, type: "email" }));
  };
}
