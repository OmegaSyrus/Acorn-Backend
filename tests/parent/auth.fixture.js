// deno-lint-ignore-file require-await
// Match the asynchronous SDK interface with in-memory responses.
// Served in place of the Supabase CDN module. Only identity, realtime
// notification delivery and provider redirects are simulated here.
export function createClient(url) {
  if (url !== location.origin) throw Error("Unexpected Supabase origin");
  const user = { id: globalThis.testOwner, email: "parent@example.invalid", identities: [] };
  let session = null;
  let change;
  function login() {
    session = { user, access_token: "parent:" + user.id };
    change("SIGNED_IN", session);
    return {};
  }
  function google({ provider, options }) {
    if (provider !== "google" || options.redirectTo !== location.origin + "/web/") throw Error("Invalid Google redirect");
    return {};
  }
  return {
    auth: {
      onAuthStateChange(callback) { change = callback; },
      getSession: async () => ({ data: { session } }),
      getUser: async () => ({ data: { user: session?.user } }),
      signInWithOtp: async ({ email, options }) => {
        if (email !== user.email || options.emailRedirectTo !== location.origin + "/web/") throw Error("Invalid email redirect");
        return {};
      },
      verifyOtp: async ({ email, token, type }) =>
        email === user.email && token === "123456" && type === "email" ? login() : { error: { code: "otp_expired" } },
      linkIdentity: async args => {
        google(args);
        if (!session) throw Error("No current parent");
        user.identities.push({ provider: "google" });
        globalThis.linked = true;
        return {};
      },
      signInWithOAuth: async args => {
        google(args);
        if (!globalThis.linked) throw Error("Google sign-in not linked");
        return login();
      },
      signOut: async () => { session = null; change("SIGNED_OUT", null); },
    },
    channel() {
      return {
        on(event, filter, notify) {
          if (event !== "postgres_changes" || filter.table !== "uploads") throw Error("Invalid subscription");
          globalThis.notifyUpload = notify;
          return this;
        },
        subscribe(status) { status("SUBSCRIBED"); return this; },
      };
    },
    removeChannel() { delete globalThis.notifyUpload; },
  };
}
