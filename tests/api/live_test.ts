import { assertEquals } from "jsr:@std/assert@1";
import { watchUploads } from "../../web/live.js";

Deno.test("records refresh on the right family's uploads and cancel on navigation", async () => {
  let updates = 0;
  let connected = false;
  let left = false;
  let notify!: (msg: unknown) => void;
  let status!: (state: string) => void;
  const channel = {
    on(type: string, filter: unknown, fn: typeof notify) {
      assertEquals(type, "postgres_changes");
      assertEquals(filter, { event: "INSERT", schema: "public", table: "uploads", filter: "family_id=eq.family-a" });
      notify = fn;
      return this;
    },
    subscribe(fn: typeof status) {
      status = fn;
      return this;
    },
  };
  const client = {
    channel: () => channel,
    removeChannel(c: unknown) { left = c === channel; },
  };
  const stop = watchUploads(client, "family-a", () => updates++, (ready: boolean) => connected = ready);
  const wait = () => new Promise((resolve) => setTimeout(resolve, 430));
  status("SUBSCRIBED");
  assertEquals(connected, true);
  await wait();
  assertEquals(updates, 1, "catch up on connection");
  notify({ new: { family_id: "family-b", game: "acorn-math" } });
  await wait();
  assertEquals(updates, 1, "ignore another family");
  notify({ new: { family_id: "family-a", game: "other" } });
  await wait();
  assertEquals(updates, 2, "other games in this family also refresh");
  const upload = { new: { family_id: "family-a", game: "acorn-math" } };
  notify(upload);
  notify(upload);
  await wait();
  assertEquals(updates, 3, "one refresh per batch");
  status("CHANNEL_ERROR");
  assertEquals(connected, false);
  notify(upload);
  stop();
  assertEquals(left, true);
  notify(upload);
  await wait();
  assertEquals(updates, 3, "an old channel can no longer refresh records");
});
