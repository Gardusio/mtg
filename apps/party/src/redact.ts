// viewFor — THE redaction core (architecture.md §5, §16). Produces the ONLY thing a client ever
// sees: a per-viewer redacted snapshot. Hidden identities (opponents' hands, every library — even
// the owner's own) are NEVER emitted; they appear only as counts. Player.session NEVER appears.

import {
  SEAT_CAP,
  type GameObject,
  type HiddenCount,
  type Label,
  type ObjectView,
  type PlayerId,
  type PlayerPublic,
  type RollView,
  type RoomState,
  type View,
} from "@mtg/shared";

// Labels that are public knowledge in a real game (visible to all). Everything else is private.
const PUBLIC_LABEL_NAMES = new Set([
  "life",
  "poison",
  "energy",
  "experience",
  "cmdr dmg",
  "commander damage",
]);

function publicLabels(labels: Label[]): Label[] {
  return labels.filter((l) => PUBLIC_LABEL_NAMES.has(l.name.toLowerCase()));
}

function toView(o: GameObject, withIdentity: boolean): ObjectView {
  const v: ObjectView = {
    id: o.id,
    zone: o.zone,
    owner: o.owner,
    controller: o.controller,
    position: o.position,
    rotation: o.rotation,
    shownFace: o.shownFace,
    labels: o.labels,
    attachedTo: o.attachedTo,
  };
  if (withIdentity) {
    v.identity = o.card ? { scryfallId: o.card.scryfallId } : o.token ? { token: o.token } : {};
    // token-vs-card is part of the true identity, so it is only revealed alongside identity.
    v.isToken = !!o.token;
  }
  return v;
}

export function viewFor(state: RoomState, viewer: PlayerId | null): View {
  const players: PlayerPublic[] = Object.values(state.players)
    .sort((a, b) => a.seat - b.seat)
    .map((p) => ({
      id: p.id,
      username: p.username,
      seat: p.seat,
      role: p.role,
      connected: p.connected,
      ready: p.ready,
      hasDeck: !!p.deck && p.deck.commanders.length > 0,
      publicLabels: publicLabels(p.labels),
      // NOTE: p.session is deliberately NOT included — it is a private reconnect secret.
    }));

  const objects: ObjectView[] = [];
  const hidden = new Map<string, HiddenCount>();
  const bumpHidden = (owner: PlayerId, zone: "hand" | "library") => {
    const key = `${owner}|${zone}`;
    const existing = hidden.get(key);
    if (existing) existing.count++;
    else hidden.set(key, { owner, zone, count: 1 });
  };

  for (const o of Object.values(state.objects)) {
    if (o.zone === "library") {
      // Libraries are never transmitted — not even to the owner. Count only.
      bumpHidden(o.owner, "library");
      continue;
    }
    if (o.zone === "hand") {
      // Unified mechanism: identity is shown iff the viewer is in the audience (normally [owner];
      // a reveal-from-hand could add others). Everyone else gets a count, never the identity.
      if (viewer !== null && o.identityAudience.includes(viewer)) objects.push(toView(o, true));
      else bumpHidden(o.owner, "hand");
      continue;
    }
    if (o.zone === "stash") {
      // Personal off-table: visible only to audience members (default {owner}), otherwise not even a count.
      if (viewer !== null && o.identityAudience.includes(viewer)) objects.push(toView(o, true));
      continue;
    }
    // Public zone: always emit the object; include true identity IFF viewer ∈ audience.
    const canSeeIdentity = viewer !== null && o.identityAudience.includes(viewer);
    objects.push(toView(o, canSeeIdentity));
  }

  let roll: RollView | undefined;
  if (state.roll) {
    const r = state.roll;
    const orderedIds = r.order.length > 0 ? r.order : Object.keys(r.results);
    roll = {
      results: orderedIds.map((pid) => ({ player: pid, die: r.results[pid] })),
      order: r.order,
      revealAt: r.revealAt,
    };
  }

  return {
    phase: state.phase,
    code: state.code,
    you: viewer,
    hostId: state.hostId,
    seatCap: SEAT_CAP,
    players,
    seatingRing: state.seatingRing,
    activePlayer: state.activePlayer,
    objects,
    hiddenCounts: [...hidden.values()],
    tableLabels: state.tableLabels,
    log: state.log.slice(-50),
    roll,
  };
}
