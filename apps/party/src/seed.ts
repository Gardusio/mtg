// Seeding a seat at game start (US-6): build the library, shuffle, put commander(s) in the command
// zone, draw the opening 7, set life to 40. This is where the secrecy defaults are established:
// libraries are hidden EVEN FROM THE OWNER (audience []), hands are owner-only, commanders are public.

import {
  OPENING_HAND_SIZE,
  STARTING_LIFE,
  type GameObject,
  type Player,
  type RoomState,
} from "@mtg/shared";
import type { Rng } from "./rng";

function newId(): string {
  return crypto.randomUUID();
}

/** Seed one player's zones at game start. Mutates `state.objects` and the player's labels. */
export function seedPlayer(state: RoomState, player: Player, rng: Rng): void {
  const deck = player.deck;
  if (!deck) return; // not seedable without a resolved deck (guarded by the ready gate)

  const allPlayerIds = Object.keys(state.players);

  // 1. One library object per card copy. Secret even from the owner (audience []).
  const library: GameObject[] = [];
  for (const { scryfallId, qty } of deck.cards) {
    for (let i = 0; i < qty; i++) {
      library.push({
        id: newId(),
        owner: player.id,
        controller: player.id,
        zone: "library",
        position: 0, // re-indexed after the shuffle below
        rotation: 0,
        shownFace: "back",
        identityAudience: [], // libraries are hidden even from their owner
        labels: [],
        card: { scryfallId },
      });
    }
  }
  const shuffled = rng.shuffle(library);

  // 2. Draw the opening hand off the top; the rest stays in the library (top = index 0).
  const handCount = Math.min(OPENING_HAND_SIZE, shuffled.length);
  for (let i = 0; i < shuffled.length; i++) {
    const obj = shuffled[i];
    if (i < handCount) {
      obj.zone = "hand";
      obj.identityAudience = [player.id]; // only the owner sees their own hand
      obj.position = i;
    } else {
      obj.zone = "library";
      obj.position = i - handCount;
    }
    state.objects[obj.id] = obj;
  }

  // 3. Commander(s) in the command zone, public to everyone.
  deck.commanders.forEach((scryfallId, idx) => {
    const id = newId();
    state.objects[id] = {
      id,
      owner: player.id,
      controller: player.id,
      zone: "command",
      position: idx,
      rotation: 0,
      shownFace: "front",
      identityAudience: allPlayerIds.slice(), // commanders are public knowledge
      labels: [],
      card: { scryfallId },
    };
  });

  // 4. Life = 40, stored as a plain player label.
  const life = player.labels.find((l) => l.name === "life");
  if (life) life.value = STARTING_LIFE;
  else player.labels.push({ name: "life", value: STARTING_LIFE });
}
