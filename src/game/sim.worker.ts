/** Plays a batch of games in the background for the Statistics page. */
import { simulate } from "./simulate";

addEventListener("message", (e: MessageEvent<{ seed: number; games: number }>) => postMessage(simulate(e.data.seed, e.data.games)));
