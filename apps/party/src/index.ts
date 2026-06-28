// Worker entry. PartyServer routes /parties/game-room/<roomCode> to the GameRoom Durable Object
// (routing is by the kebab-case of the binding/class name — "GameRoom" → "game-room").

import { routePartykitRequest } from "partyserver";
import { GameRoom, type Env } from "./GameRoom";

export { GameRoom };

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return (
      (await routePartykitRequest(request, env as never)) ??
      new Response("Not found", { status: 404 })
    );
  },
};
