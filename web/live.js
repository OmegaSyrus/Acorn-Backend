// Subscribe only while an adult has a child's records open. The channel
// invalidates the view. The API still checks family membership on each read.
export function watchUploads(sb, family, game, refresh, status) {
  let active = true;
  let timer;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { if (active) refresh(); }, 350);
  };
  const channel = sb.channel(`acorn-records:${family}`)
    .on("postgres_changes", {
      event: "INSERT", schema: "public", table: "uploads", filter: `family_id=eq.${family}`,
    }, ({ new: row }) => {
      if (active && row?.family_id === family && row.game === game) schedule();
    })
    .subscribe((state) => {
      if (!active) return;
      const live = state === "SUBSCRIBED";
      status(live);
      // Catch uploads that landed while joining or reconnecting.
      if (live) schedule();
    });
  return () => {
    active = false;
    clearTimeout(timer);
    void sb.removeChannel(channel);
  };
}
