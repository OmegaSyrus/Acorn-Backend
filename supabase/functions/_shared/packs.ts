import { artError, packLimit } from "./art.js";
import type { Deps } from "./deps.ts";
import { ApiError, body, need } from "./http.ts";

type Owner = { familyId: string; userId: string };

// The capability authorizes one proposal only. Neither the child nor the
// destination is in the package or returned to the submitting agent.
export async function propose(req: Request, d: Deps, hash: string) {
  const pack = await body(req, packLimit);
  if (pack.v === 1 && new TextEncoder().encode(JSON.stringify(pack)).length > 49152) {
    throw new ApiError("too_large", "v1 pack over 49152 bytes");
  }
  const problem = artError(pack);
  if (problem) throw new ApiError("bad_request", problem);
  const id = crypto.randomUUID();
  const [used] = await d.sql`update acorn_private.art_packs s set
    pending = ${d.sql.json({ id, pack })}, pending_until = ${new Date(d.now() + 7 * 86400_000)},
    token_hash = null, expires_at = null
    from children c join adults a on a.family_id = c.family_id
    join devices v on v.family_id = c.family_id join device_profiles p on p.dev = v.id and p.child_id = c.id
    where s.token_hash = ${hash} and s.expires_at > ${new Date(d.now())} and s.game = 'acorn-math'
      and s.owner_id = a.user_id and a.role = 'owner' and s.child_id = c.id
      and s.dev = v.id and v.game = s.game and v.removed_at is null and not p.guest returning s.dev`;
  if (!used) throw new ApiError("unauthorized", "creator key expired, used or revoked");
  return { submitted: true };
}

export async function managePack(
  req: Request, d: Deps, owner: Owner, child: string, game: string, dev: string,
  key: () => Promise<{ token: string; hash: string }>,
) {
  need(game === "acorn-math", "no art catalogue for this game");
  const b = req.method === "POST" ? await body(req) : null;
  const now = new Date(d.now());
  return await d.sql.begin(async (tx) => {
    const [link] = await tx`select v.id from devices v join device_profiles p on p.dev = v.id
      join children c on c.id = p.child_id and c.family_id = v.family_id join adults a on a.family_id = c.family_id
      where a.user_id = ${owner.userId} and a.family_id = ${owner.familyId} and a.role = 'owner'
        and v.id = ${dev} and v.game = ${game} and v.removed_at is null and not p.guest and c.id = ${child} for share`;
    if (!link) throw new ApiError("not_found", "check the player link on the tablet");
    const [row] = await tx`select * from acorn_private.art_packs
      where child_id = ${child} and game = ${game} and dev = ${dev} for update`;
    const pending = row?.pending_until > now ? row.pending : null;
    const active = row?.active ?? null;
    const expires_at = row?.expires_at > now ? row.expires_at : null;
    if (!b) return { active, pending, expires_at };
    if (b.action === "invite") {
      need(b.approve === true, "explicit approval required");
      if (pending || expires_at) throw new ApiError("conflict", "review or cancel the previous invitation first");
      const { token, hash } = await key();
      const expires = new Date(d.now() + 86400_000);
      const [issued] = await tx`insert into acorn_private.art_packs as s (child_id,game,dev,owner_id,token_hash,expires_at)
        values (${child},${game},${dev},${owner.userId},${hash},${expires})
        on conflict (child_id,game,dev) do update set token_hash = excluded.token_hash, expires_at = excluded.expires_at,
          pending = null, pending_until = null, owner_id = excluded.owner_id
        where (s.expires_at is null or s.expires_at <= ${now}) and (s.pending_until is null or s.pending_until <= ${now})
        returning dev`;
      if (!issued) throw new ApiError("conflict", "refresh the art panel");
      return { active, pending: null, expires_at: expires, token };
    }
    if (b.action === "cancel") {
      await tx`update acorn_private.art_packs set token_hash = null, expires_at = null, pending = null, pending_until = null
        where child_id = ${child} and game = ${game} and dev = ${dev}`;
      return { active, pending: null, expires_at: null };
    }
    const apply = b.action === "approve";
    need(b.action === "restore" || (apply && b.approve === true), "choose approve or restore");
    const reviewed = apply ? pending : active;
    if (!reviewed || reviewed.id !== b.id) throw new ApiError("conflict", "refresh and review the current pack");
    if (apply && reviewed.pack.v >= 2) need(b.reviewed_content === true, "review names, sounds, images and effects in the updated app");
    if (apply && artError(reviewed.pack)) throw new ApiError("conflict", "this pack is no longer supported");
    await tx`update acorn_private.art_packs set active = ${apply ? tx.json(reviewed) : null},
      pending = null, pending_until = null, token_hash = null, expires_at = null, owner_id = ${owner.userId}
      where child_id = ${child} and game = ${game} and dev = ${dev}`;
    return { active: apply ? reviewed : null, pending: null, expires_at: null };
  });
}

export async function downloadPack(d: Deps, child: string, game: string, dev: string) {
  const [row] = await d.sql`select s.active from acorn_private.art_packs s
    join children c on c.id = s.child_id join adults a on a.user_id = s.owner_id and a.family_id = c.family_id
    join devices v on v.id = s.dev and v.family_id = c.family_id and v.game = s.game
    join device_profiles p on p.dev = v.id and p.child_id = s.child_id
    where s.child_id = ${child} and s.game = ${game} and s.dev = ${dev}
      and a.role = 'owner' and v.removed_at is null and not p.guest`;
  return { active: row?.active && !artError(row.active.pack) ? row.active : null };
}
