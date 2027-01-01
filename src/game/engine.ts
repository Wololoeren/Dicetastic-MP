/**
 * The rules of Dicetastic, vanilla set.
 *
 * `play(g)` is a generator that runs a whole game. It yields a beat when players should get time to see something, and an
 * ask when somebody has to decide. It takes all chance from g.rng, so the same seed and answers always give the same game:
 * that is how a table is restored after the host reloads the page.
 *
 * Wording follows the rules README (Distastic-Rules) and the cards. Where they leave room, docs/RULINGS.md has the reading used.
 */
import { ABILITIES, ABILITY_LIST, CLASSES, CLASS_LIST } from "./cards";
import { attackDice, bestFlip, botPlay, byShared, byWorth, cardWorth, damageAct, fit, fitPoints, healTarget, mergeTarget, pileWorth, replaceable, reviveTarget, richest, scoreCut, sharingHurts, stealthTarget, warlockCost, weakest, worth } from "./bot";
import { attackLuck, damageLuck, noLuck } from "./luck";
import type { AbilityInst, Act, Answer, Ask, ClassInst, Deeds, Fx, Game, Gen, Opt, Play, Player, Roll } from "./types";

/** The hand-limits a host can choose from, and the one without a choice; 0 is unlimited. */
export const HAND_LIMITS = [0, 3, 4, 5];
export const HAND_LIMIT = 0;
/** The class-limits a host can choose from, and the one without a choice. */
export const CLASS_LIMITS = [2, 3, 4, 6];
export const CLASS_LIMIT = 4;
export const SEATS = 6;

/* ------------------------------------------------------------ small helpers */

export const alive = (p: Player) => p.hp > 0;
export const freeIdx = (r: Roll) => r.dice.flatMap((d, i) => (d.held ? [] : [i]));
export const dmgFace = (r: Roll) => Math.min(r.tn, 6);
const owned = (p: Player) => p.classes.filter((c) => !c.shared);
export const active = (g: Game, c: ClassInst) => g.classesOn && !c.inactive && !c.pending && alive(g.players[c.owner]) && g.players[c.owner].classes.includes(c);
const has = (g: Game, seat: number, id: string) => g.players[seat].classes.some((c) => c.id === id && active(g, c));
const teamHas = (g: Game, team: number, id: string) => g.players.some((p) => p.team === team && has(g, p.seat, id));
const sameTeam = (g: Game, a: number, b: number) => g.players[a].team === g.players[b].team;
const isAlly = (g: Game, a: number, b: number) => a !== b && sameTeam(g, a, b);
const name = (g: Game, seat: number) => g.players[seat].name;

/** Every working class, or those with this id: most recent turn first, then left to right. */
function working(g: Game, id?: string): ClassInst[] {
  const out: ClassInst[] = [];
  for (let i = 0; i < SEATS; i++) for (const c of g.players[(g.turn - i + SEATS) % SEATS].classes) if ((!id || c.id === id) && active(g, c)) out.push(c);
  return out;
}

function random(g: Game): number {
  g.rng = (g.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(g.rng ^ (g.rng >>> 15), 1 | g.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
/** `force` holds the next dice, for tests. */
const d6 = (g: Game) => g.force?.shift() ?? 1 + Math.floor(random(g) * 6);
function shuffle<T>(g: Game, a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random(g) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function say(g: Game, text: string, only?: number) {
  g.log.push({ n: ++g.n, text, only });
}
function float(g: Game, seat: number, kind: Fx["kind"], text: string) {
  g.fx.push({ n: ++g.n, seat, kind, text });
  if (g.fx.length > 24) g.fx.shift();
}

/** Ability number `k` of this class did something. Counted for whoever has the class, for the end of the game. */
function used(g: Game, c: ClassInst, k = 0, n = 1) {
  const { uses } = g.tally[c.owner];
  (uses[c.id] ??= CLASSES[c.id].abilities.map(() => 0))[k] += n;
}
/** The same for the class of this player, or of anybody `ok` allows. */
function credit(g: Game, id: string, k: number, ok: number | ((c: ClassInst) => boolean), n = 1) {
  const c = n > 0 && working(g, id).find(typeof ok === "number" ? (x) => x.owner === ok : ok);
  if (c) used(g, c, k, n);
}
/** For the titles at the end of the game. */
function deed(g: Game, seat: number, key: keyof Deeds, n = 1) { g.tally[seat].deeds[key] += n; }
function record(g: Game, seat: number, key: keyof Deeds, n: number) { const d = g.tally[seat].deeds; d[key] = Math.max(d[key], n); }
export const noDeeds = (): Deeds => ({ blocked: 0, saves: 0, extra: 0, self: 0, rescue: 0, revived: 0, back: 0, deaths: 0, out: 0, stolen: 0, robbed: 0, drawn: 0, hits: 0, worst: 0, best: 0, miss: 0, fails: 0, good: 0, exact: 0, rollovers: 0, dice: 0, spill: 0, friendly: 0, gained: 0, lost: 0 });
/** The limit of the game, without Berserker. */
export const normalHand = (g: Pick<Game, "handMax">) => g.handMax || Infinity;
/** The same for all players. */
export function handLimit(g: Game) {
  return working(g, "berserker").length ? 1 : normalHand(g);
}
/** Goblin overrules the limit of the game for as long as it works. */
export function classLimit(g: Game, seat: number) {
  return working(g, "goblin").some((c) => c.owner !== seat) ? 2 : g.classMax;
}

/** Next living player clockwise after `from`, who comes last. */
function clockwise(g: Game, from: number, ok: (p: Player) => boolean): number | null {
  for (let i = 1; i <= SEATS; i++) {
    const p = g.players[(from + i) % SEATS];
    if (alive(p) && ok(p)) return p.seat;
  }
  return null;
}
/** The current target: the main target, or the next living enemy clockwise from it while it is dead. */
export function mainTarget(g: Game, seat: number): number | null {
  const enemy = (p: Player) => p.team !== g.players[seat].team;
  const t = g.players[seat].target;
  if (t !== null && enemy(g.players[t])) return alive(g.players[t]) ? t : clockwise(g, t, enemy);
  return clockwise(g, seat, enemy);
}

/** What will be added to this player's attack-score. */
export function scoreBonus(g: Game, seat: number): { from: string; n: number }[] {
  const me = g.players[seat];
  const out: { from: string; n: number }[] = [];
  const add = (from: string, n: number) => n && out.push({ from, n });
  for (const c of working(g)) {
    const mine = c.owner === seat;
    const label = CLASSES[c.id].name;
    if (mine && c.perm) add(label, c.perm);
    if (c.id === "devil" && mine) add(label, Math.floor((me.max - me.hp) / 5));
    if (c.id === "berserker" && mine) add(label, 2 * g.players.filter((p) => !alive(p)).length);
    if ((c.id === "wizard" || c.id === "witch") && mine) add(label, c.bank);
    if (c.id === "general" && isAlly(g, c.owner, seat)) add(label, 1);
    if (c.id === "emo" && !sameTeam(g, c.owner, seat)) add(label, -1);
  }
  return out;
}

/** Joker and Sergeant make a player set aside an extra die: Sergeant only on a roll with all 6 dice. */
export function minSetAside(g: Game, seat: number, free: number): number {
  const target = mainTarget(g, seat);
  let n = 1;
  for (const c of working(g)) {
    if (c.id === "joker" && c.owner === target && (free === 3 || free === 2)) n++;
    if (c.id === "sergeant" && !sameTeam(g, c.owner, seat) && free === 6) n++;
  }
  return Math.min(n, free);
}

export const isMatch = (g: Game, r: Roll, v: number) => v === dmgFace(r) || (v === 1 && has(g, r.seat, "monk"));
/** What setting aside a matching die adds to a damage roll: its own target number. So Monk's 1's add 1, and Druid counts 1's twice. */
export const dieDamage = (g: Game, r: Roll, v: number) => (v === 1 ? (teamHas(g, g.players[r.seat].team, "druid") ? 2 : 1) : r.tn);

/** Whether these dice may be used for this act. The interface asks the same question. */
export function validAct(g: Game, act: string, dice: number[]): boolean {
  const r = g.roll;
  if (!r) return false;
  if (new Set(dice).size !== dice.length || dice.some((i) => !r.dice[i] || r.dice[i].held)) return false;
  const v = dice.map((i) => r.dice[i].v).sort();
  switch (act) {
    case "go": return v.every((x) => isMatch(g, r, x));
    case "medusa": return v.length >= 2 && v.reduce((a, b) => a + b, 0) === r.tn;
    case "ranger": return v.length >= 3 && v.every((x, i) => x === i + 1);
    case "goblin": return v.length >= 1 && v.every((x) => x === 6);
    case "cook": case "beast": return v.length === 1;
    case "warlock": return v.length >= 1 && v.length <= 3;
    default: return true;
  }
}

/* ------------------------------------------------------------------ asking */

function* beat(g: Game, ms: number, safe = false): Gen {
  for (;;) {
    const a = yield { t: "beat", ms, safe };
    if (!a?.play || !safe) return;
    yield* playCard(g, a, true);
    ms = 0;
  }
}

type Spec = Partial<Omit<Ask, "seats" | "title" | "bot">> & Pick<Ask, "seats" | "title" | "bot" | "kind">;
function valid(g: Game, ask: Ask, a: Answer): boolean {
  if (!ask.seats.includes(a.seat)) return false;
  if (ask.kind === "window") return !!a.pass || ask.acts.some((x) => x.id === a.act && x.seat === a.seat);
  if (ask.kind === "pick") {
    const p = a.pick;
    return Array.isArray(p) && p.length >= ask.min && p.length <= ask.max && new Set(p).size === p.length && p.every((x) => ask.options.some((o) => o.id === x));
  }
  const act = ask.acts.find((x) => x.id === a.act);
  const dice = a.dice ?? [];
  if (!act || !Array.isArray(dice) || dice.length < act.min || dice.length > act.max) return false;
  return !dice.length || validAct(g, act.id, dice);
}
/** Asks until there is a valid answer. `make` is called again after every interruption, so it always describes the present. */
function* ask(g: Game, make: () => Spec | null): Gen<Answer | null> {
  for (;;) {
    const spec = make();
    if (!spec) return null;
    const id = ++g.n;
    const full: Ask = { id, group: id, options: [], min: 1, max: 1, acts: [], safe: false, plays: [], ...spec };
    if (full.kind !== "window" && full.safe) full.plays = g.players.flatMap((p) => playable(g, p.seat, true));
    const a = yield { t: "ask", ask: full };
    if (!a) continue;
    if (a.play) {
      if (full.plays.length) yield* playCard(g, a, full.safe);
      if (full.kind === "window") return a;
      continue;
    }
    if (a.order && full.safe && a.seat === g.turn) {
      const p = g.players[a.seat];
      const next = a.order.map((uid) => p.classes.find((c) => c.uid === uid));
      if (next.length === p.classes.length && new Set(next).size === next.length && next.every(Boolean)) p.classes = next as ClassInst[];
      continue;
    }
    if (valid(g, full, a)) return a;
  }
}

function* pick(g: Game, seat: number, title: string, options: Opt[], bot: () => string[], o: Partial<Spec> = {}): Gen<string[]> {
  if (!options.length) return [];
  const min = Math.min(o.min ?? 1, options.length);
  const max = Math.min(o.max ?? 1, options.length);
  // Nothing to choose.
  if (min === options.length) return options.map((x) => x.id);
  const a = yield* ask(g, () => ({ kind: "pick", seats: [seat], title, options, ...o, min, max, bot: () => ({ seat, pick: bot().slice(0, max) }) }));
  return a?.pick ?? [];
}
/** Choose a player. */
function* pickPlayer(g: Game, seat: number, title: string, from: number[], bot: (seats: number[]) => number | null, o: Partial<Spec> = {}): Gen<number | null> {
  const options = from.map((s) => ({ id: String(s), label: name(g, s), seat: s }));
  const r = yield* pick(g, seat, title, options, () => {
    const s = bot(from);
    // A bot that has to choose always gives a valid answer: the game would wait for it forever.
    return s !== null && from.includes(s) ? [String(s)] : (o.min ?? 1) ? [String(from[0])] : [];
  }, o);
  return r.length ? Number(r[0]) : null;
}
const classOpts = (g: Game, cs: ClassInst[]): Opt[] => cs.map((c) => ({ id: String(c.uid), label: CLASSES[c.id].name, cls: c.id, note: name(g, c.owner) }));
function* pickClass(g: Game, seat: number, title: string, cs: ClassInst[], bot: () => ClassInst | undefined, o: Partial<Spec> = {}): Gen<ClassInst | null> {
  const r = yield* pick(g, seat, title, classOpts(g, cs), () => { const c = bot(); return c ? [String(c.uid)] : []; }, o);
  return cs.find((c) => String(c.uid) === r[0]) ?? null;
}
/** Active: optional. `auto` lets the owner have it answered with yes from then on. */
function* may(g: Game, c: ClassInst, title: string, good: () => boolean, auto = false): Gen<boolean> {
  const a = yield* pick(g, c.owner, title, [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }], () => [good() ? "yes" : "no"], { auto: auto ? c.id : undefined, text: CLASSES[c.id].name });
  return a[0] === "yes";
}

/**
 * Everybody who could respond to an event gets the chance; first played, first executed. Reopens after each response until all pass.
 */
function* window(g: Game, title: () => string, acts: () => (Act & { run: () => Gen; bot: () => boolean })[] = () => [], only?: (seat: number) => boolean): Gen {
  const group = ++g.n;
  const passed = new Set<number>();
  for (;;) {
    const now = acts();
    const plays = g.players.flatMap((p) => (only && !only(p.seat) ? [] : playable(g, p.seat, false)));
    const seats = g.players.map((p) => p.seat).filter((s) => !passed.has(s) && (plays.some((p) => p.seat === s) || now.some((a) => a.seat === s)));
    if (!seats.length) return;
    const a = yield* ask(g, () => ({
      kind: "window", group, seats, title: title(), plays: plays.filter((p) => seats.includes(p.seat)),
      acts: now.map(({ id, label, min, max, hint, seat }) => ({ id, label, min, max, hint, seat })),
      bot: (seat) => {
        const act = now.find((x) => x.seat === seat && x.bot());
        return botPlay(g, seat, plays) ?? (act ? { seat, act: act.id } : { seat, pass: true });
      },
    }));
    if (!a) return;
    if (a.pass) passed.add(a.seat);
    else if (a.act) yield* now.find((x) => x.id === a.act && x.seat === a.seat)!.run();
  }
}

/* ------------------------------------------------------------------- cards */

/** The class on top of the deck, which is made anew from the discard pile when it runs out. */
function topClass(g: Game): string | undefined {
  if (!g.classDeck.length) g.classDeck = shuffle(g, g.classDiscard.splice(0));
  return g.classDeck[0];
}
function takeClass(g: Game): string | null {
  topClass(g);
  return g.classDeck.shift() ?? null;
}
/** The top class for this player, unseen. Simulations count these: the shuffle makes them a fair sample. */
function drawnClass(g: Game, seat: number): string | null {
  const id = takeClass(g);
  if (id) g.track?.push({ seat, id, how: "drawn" });
  return id;
}
function takeAbility(g: Game): AbilityInst | null {
  if (!g.abilityDeck.length) g.abilityDeck = shuffle(g, g.abilityDiscard.splice(0));
  return g.abilityDeck.shift() ?? null;
}

/** Ends sharing whose reason or original card is gone. Nobody has a class twice: whoever gets the card itself loses the shared one. */
function unshare(g: Game, over: (s: NonNullable<ClassInst["shared"]>) => boolean = () => false) {
  for (const p of g.players) p.classes = p.classes.filter((c) => !c.shared || !p.classes.some((x) => !x.shared && x.id === c.id));
  const inPlay = new Set(g.players.flatMap((p) => p.classes.map((c) => c.uid)));
  for (const p of g.players) p.classes = p.classes.filter((c) => {
    if (!c.shared) return true;
    // Druid's sharing also ends when Druid moves to another player.
    if (!inPlay.has(c.shared.of) || (c.shared.until === "discard" && !p.classes.some((x) => x.uid === c.shared!.by))) { float(g, p.seat, "info", `− ${CLASSES[c.id].name}`); return false; }
    return !over(c.shared);
  });
}
function discardClass(g: Game, c: ClassInst) {
  const p = g.players[c.owner];
  p.classes = p.classes.filter((x) => x !== c);
  g.classDiscard.unshift(c.id);
  deed(g, p.seat, "lost");
  unshare(g);
}
/** Moves a class card between players. `received` must follow, once everything is where it belongs. */
function moveClass(g: Game, c: ClassInst, to: number) {
  g.players[c.owner].classes = g.players[c.owner].classes.filter((x) => x !== c);
  c.owner = to;
  holds(g, to, c.id);
  g.players[to].classes.push(c);
  unshare(g);
}
/** From now on a class that never does anything shows up with 0. */
const holds = (g: Game, seat: number, id: string) => { g.tally[seat].uses[id] ??= CLASSES[id].abilities.map(() => 0); };
export function newClass(g: Game, id: string, owner: number): ClassInst {
  holds(g, owner, id);
  return { uid: ++g.uid, id, owner, inactive: false, perm: 0, permHeal: 0, bank: 0, fives: 0 };
}
/** The classes of one player which another can share: their own cards, not what they share themselves, and nothing the other already has. */
const shareable = (g: Game, from: number, to: number) => owned(g.players[from]).filter((c) => !g.players[to].classes.some((x) => x.id === c.id));
function shareClass(g: Game, { id, uid }: ClassInst, to: number, shared: Omit<NonNullable<ClassInst["shared"]>, "of">) {
  if (g.players[to].classes.some((c) => c.id === id)) return;
  g.players[to].classes.push({ ...newClass(g, id, to), shared: { of: uid, ...shared } });
  float(g, to, "info", `Shares ${CLASSES[id].name}`);
}

function* gainClass(g: Game, seat: number, id: string): Gen {
  const c = newClass(g, id, seat);
  deed(g, seat, "gained");
  g.players[seat].classes.push(c);
  unshare(g);
  say(g, `${name(g, seat)} gains ${CLASSES[id].name}.`);
  float(g, seat, "info", `+ ${CLASSES[id].name}`);
  if (!g.classesOn) c.pending = true;
  else yield* gained(g, c);
}
/** "When this class is gained", then everybody who cares about gains. */
function* gained(g: Game, c: ClassInst, late = false): Gen {
  const seat = c.owner;
  yield* beat(g, 500);
  if (active(g, c)) {
    if (c.id === "mage") {
      const t = yield* pickPlayer(g, seat, "Mage: select any enemy player as your target", enemies(g, seat), (s) => weakest(g, seat, s), { min: 0 });
      if (t !== null) { used(g, c); aim(g, seat, t); }
    }
    if (c.id === "halfling") used(g, c, 1);
    if (c.id === "halfling") yield* draw(g, seat, 1, "Halfling");
    if (c.id === "psychic") {
      used(g, c);
      const deck = yield* pickDeck(g, seat, "Psychic: choose 1 of 5 of any deck");
      yield* chooseOf(g, seat, seat, deck, 5);
    }
    if (c.id === "druid") {
      const all = g.players.filter(alive).flatMap((p) => shareable(g, p.seat, seat));
      const s = yield* pickClass(g, seat, "Druid: share 1 class of any player", all, () => byWorth(all, g, seat)[0], { min: 0 });
      if (s) {
        say(g, `${name(g, seat)} shares ${CLASSES[s.id].name} with Druid.`);
        used(g, c);
        shareClass(g, s, seat, { until: "discard", by: c.uid });
      }
    }
  }
  if (late) return;
  for (const o of working(g, "ooze")) {
    if (!oozing.has(g) && alive(g.players[seat]) && (yield* may(g, o, `Ooze: deal 3 damage to ${name(g, seat)}, who gained a class?`, () => !sameTeam(g, o.owner, seat)))) {
      oozing.add(g);
      used(g, o);
      yield* deal(g, o.owner, seat, 3, "Ooze");
      oozing.delete(g);
    }
    if (o.owner === seat && active(g, o) && g.players[seat].hp < g.players[seat].max) used(g, o, 1);
    if (o.owner === seat && active(g, o)) yield* heal(g, seat, seat, Math.floor(CLASSES[c.id].hp / 2), "Ooze");
  }
}
/** Whoever got a class from another player gains it. Before round 1 this waits, as for every class. */
function* received(g: Game, ...cs: ClassInst[]): Gen {
  if (!g.classesOn) return;
  const to = cs.map((c) => c.owner);
  // What the first one sets off can move or discard the next.
  for (const [i, c] of cs.entries()) if (c.owner === to[i] && g.players[to[i]].classes.includes(c)) yield* gained(g, c);
}
/** Games in which Ooze deals its damage right now. Joker could swap because of it, and Ooze would go on forever. */
const oozing = new WeakSet<Game>();
/** Stops at a class drawn before: Beast-Master, discarded against Ooze and the last one left to draw, would come back forever. */
function* drawClasses(g: Game, seat: number, upTo: number): Gen {
  const before = new Set<string>();
  while (g.players[seat].classes.length < upTo && alive(g.players[seat]) && !before.has(topClass(g) ?? "")) {
    const id = drawnClass(g, seat);
    if (!id) return;
    before.add(id);
    yield* gainClass(g, seat, id);
  }
}

function* draw(g: Game, seat: number, n = 1, why = ""): Gen {
  for (let i = 0; i < n; i++) {
    const p = g.players[seat];
    if (!alive(p)) return;
    const thief = p.classes.find((c) => c.id === "thief" && active(g, c));
    const rich = g.players.filter((q) => q !== p && q.hand.length);
    if (thief && rich.length) {
      const from = yield* pickPlayer(g, seat, "Thief: steal 1 ability card instead of drawing?", rich.map((q) => q.seat), (s) => richest(g, seat, s), { min: 0 });
      if (from !== null) { used(g, thief); steal(g, seat, from, "Thief"); continue; }
    }
    const card = takeAbility(g);
    if (!card) return;
    p.hand.push(card);
    deed(g, seat, "drawn");
    g.track?.push({ seat, id: card.id, how: "drawn" });
    say(g, `${name(g, seat)} draws 1 ability card${why ? ` (${why})` : ""}.`);
    say(g, `You drew ${ABILITIES[card.id].name}.`, seat);
    float(g, seat, "info", "+1 card");
    for (const c of working(g, "halfling")) {
      if (c.owner !== seat) continue;
      const v = d6(g);
      say(g, `Halfling: ${name(g, seat)} rolls a ${v}.`);
      if (v >= 4) { used(g, c); yield* draw(g, seat, 1, "Halfling"); }
    }
  }
}
function steal(g: Game, to: number, from: number, why: string) {
  const hand = g.players[from].hand;
  if (!hand.length) return;
  const [card] = hand.splice(Math.floor(random(g) * hand.length), 1);
  g.players[to].hand.push(card);
  deed(g, to, "stolen");
  deed(g, from, "robbed");
  say(g, `${name(g, to)} steals 1 ability card from ${name(g, from)} (${why}).`);
  say(g, `You stole ${ABILITIES[card.id].name}.`, to);
  say(g, `${ABILITIES[card.id].name} was stolen from you.`, from);
  float(g, from, "info", "−1 card");
  float(g, to, "info", "+1 card");
}
const handOpts = (cards: AbilityInst[]): Opt[] => cards.map((c) => ({ id: String(c.uid), label: ABILITIES[c.id].name, ability: c.id }));
const worst = (cards: AbilityInst[]) => [...cards].sort((a, b) => cardWorth(a.id) - cardWorth(b.id));
/** An ability card this player discards or has played goes to the discard pile; a Mystic puts it in front of any player instead. */
function* putAway(g: Game, seat: number, card: AbilityInst): Gen<boolean> {
  // Once a team is beaten there is nobody left to pick it up.
  if (!has(g, seat, "mystic") || decided(g)) { g.abilityDiscard.unshift(card); return false; }
  const to = yield* pickPlayer(g, seat, `Mystic: put ${ABILITIES[card.id].name} in front of any player`, living(g), (s) => s.filter((x) => sameTeam(g, x, seat)).sort((a, b) => g.players[a].front.length - g.players[b].front.length || ((a - seat + SEATS - 1) % SEATS) - ((b - seat + SEATS - 1) % SEATS))[0]);
  g.players[to!].front.push(card);
  credit(g, "mystic", 0, seat);
  say(g, `Mystic: ${name(g, seat)} puts ${ABILITIES[card.id].name} in front of ${name(g, to!)}.`);
  return true;
}
/** Discards one ability card of the player's choice. */
function* discardAbility(g: Game, seat: number, title: string): Gen<boolean> {
  const p = g.players[seat];
  if (!p.hand.length) return false;
  const [uid] = yield* pick(g, seat, title, handOpts(p.hand), () => [String(worst(p.hand)[0].uid)]);
  const card = p.hand.find((c) => String(c.uid) === uid);
  if (!card) return false;
  yield* discarding(g, seat, card);
  return true;
}
function* discarding(g: Game, seat: number, card: AbilityInst): Gen {
  const p = g.players[seat];
  p.hand = p.hand.filter((c) => c !== card);
  if (!(yield* putAway(g, seat, card))) say(g, `${name(g, seat)} discards ${ABILITIES[card.id].name}.`);
}
/** Before a bot discards, it plays what it would play at the start of its turn. */
function lastChance(g: Game, seat: number): Answer | null {
  const { moment } = g;
  g.moment = { k: "free" };
  const a = botPlay(g, seat, playable(g, seat, true));
  g.moment = moment;
  return a;
}

function* pickDeck(g: Game, seat: number, title: string): Gen<"class" | "ability"> {
  const r = yield* pick(g, seat, title, [{ id: "class", label: "Class deck" }, { id: "ability", label: "Ability deck" }], () => [g.players[seat].classes.length < Math.min(4, classLimit(g, seat)) ? "class" : "ability"]);
  return r[0] as "class" | "ability";
}
/** Choose 1 of Y: draw Y cards, keep 1, discard the rest. `by` decides, `seat` gains. */
function* chooseOf(g: Game, by: number, seat: number, deck: "class" | "ability", y: number): Gen {
  if (deck === "class") {
    const ids: string[] = [];
    for (let i = 0; i < y; i++) { const c = takeClass(g); if (c) ids.push(c); }
    if (!ids.length) return;
    const [keep] = yield* pick(g, by, `Choose 1 of ${ids.length}`, ids.map((id, i) => ({ id: String(i), label: CLASSES[id].name, cls: id })), () => [String(ids.indexOf([...ids].sort((a, b) => worth(b) + fit(g, b, seat) - worth(a) - fit(g, a, seat))[0]))]);
    ids.forEach((id, i) => String(i) !== keep && g.classDiscard.unshift(id));
    yield* gainClass(g, seat, ids[Number(keep)]);
  } else {
    const cards: AbilityInst[] = [];
    for (let i = 0; i < y; i++) { const c = takeAbility(g); if (c) cards.push(c); }
    if (!cards.length) return;
    const [keep] = yield* pick(g, by, `Choose 1 of ${cards.length}`, handOpts(cards), () => [String(worst(cards).at(-1)!.uid)]);
    for (const c of cards) { if (String(c.uid) === keep) g.players[seat].hand.push(c); else g.abilityDiscard.unshift(c); }
    say(g, `${name(g, seat)} keeps 1 ability card and discards ${cards.length - 1}.`);
  }
}

const enemies = (g: Game, seat: number) => g.players.filter((p) => alive(p) && !sameTeam(g, p.seat, seat)).map((p) => p.seat);
const living = (g: Game) => g.players.filter(alive).map((p) => p.seat);
/** Dead players, and a living Angel, which "can be revived even when alive". */
const revivable = (g: Game) => g.players.filter((p) => !alive(p) || has(g, p.seat, "angel")).map((p) => p.seat);
function aim(g: Game, seat: number, target: number) {
  g.players[seat].target = target;
  say(g, `${name(g, target)} is now the main target of ${name(g, seat)}.`);
}

/* ----------------------------------------------------------------- damage */

/**
 * Deals one damage instance. `from` is null for spillover, which has no attacker. Extra-damage is added first, then reductions,
 * then health is lost, and what is left over after a death spills over to the next valid target clockwise.
 */
function* deal(g: Game, from: number | null, to: number, base: number, why: string, o: { extra?: number; spill?: boolean; origin?: number } = {}): Gen {
  const p = g.players[to];
  if (!alive(p) || base <= 0) return;
  const origin = o.origin ?? from ?? to;
  let dmg = base + (o.extra ?? 0);
  const notes: string[] = o.extra ? [`+${o.extra} Human`] : [];
  const plus = (n: number, c: ClassInst, k = 0) => { if (n > 0) { dmg += n; notes.push(`+${n} ${CLASSES[c.id].name}`); used(g, c, k); deed(g, c.owner, "extra", n); } };
  for (const c of working(g)) {
    if (from !== null) {
      if (c.id === "rogue" && sameTeam(g, c.owner, from) && (yield* may(g, c, `Rogue: deal 3 extra-damage to ${p.name}?`, () => !sameTeam(g, to, c.owner), true))) plus(3, c);
      if (c.id === "barbarian" && sameTeam(g, c.owner, from)) plus(Math.floor(dmg / 3), c);
      if (c.id === "mage" && c.owner === from) plus(Math.floor(dmg / 2), c, 1);
      if (c.id === "pirate" && c.owner === from && p.hp > 15) plus(dmg, c, 1);
    }
    if (c.id === "demon" && o.spill) plus(dmg, c);
  }

  let reduced = false;
  const minus = (n: number, who: string, c?: ClassInst, k = 0, by = c?.owner) => {
    const cut = Math.min(n, dmg);
    if (cut > 0 && by !== undefined) {
      deed(g, by, "blocked", cut);
      if (by !== to && dmg >= p.hp && dmg - cut < p.hp) deed(g, by, "saves");
    }
    if (cut > 0) { if (c) used(g, c, k); dmg -= cut; reduced = true; notes.push(`−${cut} ${who}`); }
  };
  let extra = dmg - base;
  for (const c of p.classes) if (c.id === "shield-master" && active(g, c)) { const cut = Math.min(extra, 2 * p.classes.length); extra -= cut; minus(cut, "Shield-Master", c, 1); }
  for (const c of p.classes) if (c.id === "dwarf" && active(g, c)) minus(p.hand.length, "Dwarf", c);

  const ghost = has(g, to, "ghost");
  if (dmg > 0 && !(ghost && dmg < 6)) {
    const outer = { hit: g.hit, moment: g.moment };
    const hit = (g.hit = { from, to, amount: dmg, base, extra, spill: !!o.spill });
    g.moment = { k: "hit" };
    const cut = (n: number, who: string, c?: ClassInst, by = c?.owner) => { dmg = hit.amount; minus(n, who, c, 0, by); hit.amount = dmg; float(g, to, "block", `−${Math.min(n, 99)}`); };
    const outerCut = reduceHit.get(g);
    const hunted = new Set<number>();
    reduceHit.set(g, cut);
    yield* window(g, () => `${p.name} takes ${hit.amount} ${o.spill ? "spillover-damage" : "damage"}${from === null ? "" : ` from ${name(g, from)}`} (${p.hp} health)`, () => {
      if (hit.amount <= 0) return [];
      const acts = [];
      for (const c of working(g)) {
        if (!sameTeam(g, c.owner, to)) continue;
        const once = `${c.uid}`;
        const lethal = () => hit.amount >= p.hp;
        if (c.id === "warrior" && !g.usedRound.includes(once)) acts.push({
          id: `warrior${c.uid}`, seat: c.owner, label: "Warrior: reduce by 5, then take 5 damage", min: 0, max: 0,
          bot: () => c.owner !== to && hit.amount >= 5 && g.players[c.owner].hp > 15 && (lethal() || p.hp < 15),
          run: function* (): Gen { g.usedRound.push(once); cut(5, "Warrior", c); yield* selfDamage(g, c.owner, 5, "Warrior"); },
        });
        if (c.id === "beast-master" && !c.shared) acts.push({
          id: `beast${c.uid}`, seat: c.owner, label: "Beast-Master: discard this class to reduce it to 0", min: 0, max: 0,
          bot: () => lethal() || hit.amount >= 14,
          run: function* (): Gen { discardClass(g, c); cut(hit.amount, "Beast-Master", c); },
        });
        if (c.id === "demon-hunter" && o.spill && !hunted.has(c.uid)) acts.push({
          id: `hunter${c.uid}`, seat: c.owner, label: "Demon-hunter: reduce spillover damage by 5", min: 0, max: 0, bot: () => true,
          run: function* (): Gen { hunted.add(c.uid); cut(5, "Demon-hunter", c); },
        });
      }
      return acts;
    }, (seat) => sameTeam(g, seat, to) && hit.amount > 0);
    dmg = hit.amount;
    g.hit = outer.hit;
    g.moment = outer.moment;
    if (outerCut) reduceHit.set(g, outerCut);
  }
  if (!alive(p)) return;
  if (dmg > 0 && dmg < 6 && has(g, to, "ghost")) minus(dmg, "Ghost", p.classes.find((c) => c.id === "ghost"));

  // Lethal damage, left to right.
  let passOn = false;
  for (const c of [...p.classes]) {
    if (dmg < p.hp || !active(g, c)) continue;
    if (c.id === "orc" && !c.shared) { discardClass(g, c); minus(15, "Orc", c, 1); }
    if (c.id === "zombie" && !g.usedTurn.includes(`z${c.uid}`)) { g.usedTurn.push(`z${c.uid}`); passOn = true; used(g, c, 1); notes.push("Zombie: spillover instead"); break; }
  }
  const before = p.hp;
  const lost = passOn ? 0 : Math.min(dmg, p.hp);
  p.hp -= lost;
  g.tally[to].taken += lost;
  if (lost) { deed(g, to, "hits"); record(g, to, "worst", lost); }
  if (!sameTeam(g, origin, to)) {
    g.tally[origin].dealt += lost;
    if (lost && !alive(p)) g.tally[origin].kills++;
    if (o.spill) deed(g, origin, "spill", lost);
  } else if (origin !== to) deed(g, origin, "friendly", lost);
  const detail = notes.length ? ` (${base} ${notes.join(" ")})` : "";
  say(g, `${p.name} takes ${lost} ${o.spill ? "spillover-damage" : "damage"} from ${from === null ? why : `${name(g, from)}${why ? `'s ${why}` : ""}`}${detail}.`);
  float(g, to, lost ? "hurt" : "block", lost ? `−${lost}` : passOn ? "Spillover" : "0");
  yield* beat(g, 900);

  if (reduced) for (const c of working(g, "general")) { used(g, c, 1); yield* draw(g, c.owner, 1, "General"); }
  if (extra > 0 && lost) for (const c of working(g, "shield-master")) if (isAlly(g, c.owner, to) && (yield* may(g, c, `Shield-Master: ${p.name} took extra-damage. Draw 1 ability card?`, () => true, true))) { used(g, c); yield* draw(g, c.owner, 1, "Shield-Master"); }
  if (lost) {
    if (before > 0 && !alive(p)) yield* died(g, to);
    yield* fellBelow(g, to, before);
    for (const c of working(g)) {
      if (!active(g, c)) continue;
      if (c.id === "vampire" && c.owner === from && lost >= 3 && g.players[from].hp < g.players[from].max) used(g, c);
      if (c.id === "vampire" && c.owner === from) yield* heal(g, from, from, Math.floor(lost / 3), "Vampire");
      if (c.id === "cleric" && c.owner === from && lost > 5) yield* mayRevive(g, c, "Cleric");
      if (c.owner !== to) continue;
      if (c.id === "evoker") { used(g, c); yield* draw(g, to, 1, "Evoker"); }
      if (c.id === "joker" && !c.shared && from !== null && from !== to) {
        const theirs = owned(g.players[from]);
        const swap = yield* pickClass(g, to, `Joker: swap this class for 1 class from ${name(g, from)}`, theirs, () => byWorth(theirs, g, to)[0]);
        if (swap) { used(g, c, 1); moveClass(g, c, from); moveClass(g, swap, to); say(g, `Joker: ${p.name} swaps Joker for ${name(g, from)}'s ${CLASSES[swap.id].name}.`); yield* received(g, swap, c); }
      }
      if (c.id === "death-knight" && lost >= 3) {
        const n = Math.floor(lost / 3);
        const t = yield* pickPlayer(g, to, `Death knight: deal ${n} damage to any player`, living(g), (s) => weakest(g, to, s), { min: 0, harm: { from: to, base: n } });
        if (t !== null) { used(g, c); yield* deal(g, to, t, n, "Death knight"); }
      }
    }
  }
  const left = dmg - lost;
  if (left > 0) {
    const next = clockwise(g, to, (q) => q.team !== g.players[origin].team) ?? clockwise(g, to, () => true);
    if (next !== null) {
      say(g, `Spillover: ${left} damage moves to ${name(g, next)}.`);
      yield* deal(g, null, next, left, "spillover", { spill: true, origin });
    }
  }
}
/** How the Shield card reaches the damage instance that is being resolved. */
const reduceHit = new WeakMap<Game, (n: number, who: string, c: undefined, by: number) => void>();

/** Self-inflicted damage has no attacker: nothing that reduces or adds to normal damage applies. */
function* selfDamage(g: Game, seat: number, n: number, why: string): Gen {
  const p = g.players[seat];
  if (!alive(p) || n <= 0) return;
  const imp = working(g, "imp"), imps = imp.length;
  const total = n + imps;
  imp.forEach((c) => used(g, c, 1));
  for (const c of working(g, "demon-hunter")) {
    const t = mainTarget(g, seat);
    if (c.owner === seat && t !== null) { used(g, c, 1); yield* deal(g, seat, t, total, "Demon-hunter"); }
  }
  if (!alive(p)) return;
  const before = p.hp;
  p.hp = Math.max(0, p.hp - total);
  g.tally[seat].taken += before - p.hp;
  deed(g, seat, "self", before - p.hp);
  say(g, `${p.name} takes ${total} self-inflicted damage from ${why}${imps ? ` (${n} +${imps} Imp)` : ""}.`);
  float(g, seat, "hurt", `−${total}`);
  yield* beat(g, 700);
  if (!alive(p)) yield* died(g, seat);
  for (const c of working(g)) {
    if (c.id === "imp" && c.owner === seat) { c.perm++; used(g, c); }
    if (c.id === "necromancer" && isAlly(g, c.owner, seat)) { used(g, c); yield* draw(g, c.owner, 1, "Necromancer"); }
  }
  yield* fellBelow(g, seat, before);
}
function* fellBelow(g: Game, seat: number, before: number): Gen {
  const p = g.players[seat];
  if (before >= 10 && p.hp < 10) for (const c of working(g, "warrior")) if (isAlly(g, c.owner, seat)) { used(g, c, 1); yield* draw(g, c.owner, 1, "Warrior"); }
  if (before >= 8 && p.hp < 8) for (const c of working(g, "orc")) if (c.owner === seat) { used(g, c); yield* draw(g, seat, 1, "Orc"); yield* heal(g, seat, seat, 4, "Orc"); }
}
function* died(g: Game, seat: number): Gen {
  say(g, `${name(g, seat)} dies.`);
  deed(g, seat, "deaths");
  g.tally[seat].deeds.out = g.round;
  float(g, seat, "info", "Dead");
  // Ongoing ability cards end when their player dies.
  unshare(g, (s) => s.until === "card" && s.by === seat);
  yield* beat(g, 900);
  for (const c of working(g, "demon")) { used(g, c, 1); yield* draw(g, c.owner, 3, "Demon"); }
}

function* heal(g: Game, by: number, to: number, n: number, why: string): Gen {
  const p = g.players[to];
  if (!alive(p) || n <= 0) return;
  for (const c of g.players[by].classes) if (active(g, c)) n += c.permHeal;
  const got = Math.min(n, p.max - p.hp);
  p.hp += got;
  g.tally[by].healed += got;
  if (by !== to) deed(g, by, "rescue", got);
  say(g, `${p.name} heals ${got} (${why})${n > got ? `, overhealed by ${n - got}` : ""}.`);
  float(g, to, "heal", `+${got}`);
  yield* beat(g, 600);
  for (const c of working(g)) {
    if (c.id === "angel" && c.owner === to && n > got) { c.perm++; used(g, c); float(g, to, "info", "Angel +1"); }
    if (c.id === "cleric" && isAlly(g, c.owner, to) && !g.usedTurn.includes(`c${c.uid}`)) { g.usedTurn.push(`c${c.uid}`); used(g, c); yield* draw(g, c.owner, 1, "Cleric"); }
  }
}
function* revive(g: Game, to: number, why: string, by = to): Gen {
  const p = g.players[to];
  if (!alive(p)) { p.hp = 1; deed(g, to, "back"); if (by !== to) deed(g, by, "revived"); }
  else credit(g, "angel", 2, to);
  say(g, `${p.name} is revived (${why}).`);
  float(g, to, "heal", "Revived");
  yield* beat(g, 900);
  for (const c of working(g)) {
    if (c.id === "paladin") { c.perm++; c.permHeal++; used(g, c); float(g, c.owner, "info", "Paladin +1"); }
    if (c.id === "priest") { used(g, c, 1); yield* draw(g, c.owner, 1, "Priest"); }
  }
  for (const c of working(g, "angel")) if (c.owner === to) { used(g, c, 1); yield* heal(g, to, to, 10, "Angel"); }
}
function* mayRevive(g: Game, c: ClassInst, why: string): Gen {
  const seats = revivable(g);
  if (!seats.length) return;
  const t = yield* pickPlayer(g, c.owner, `${why}: revive a player`, seats, (s) => reviveTarget(g, c.owner, s), { min: 0 });
  if (t !== null) { used(g, c, c.id === "cleric" ? 1 : 0); yield* revive(g, t, why, c.owner); }
}

/* ---------------------------------------------------------- ability cards */

/** Whom Stealth can hide: players on this team who are somebody's main target, with a living teammate to take over. */
const hideable = (g: Game, me: number) => g.players.filter((p) => sameTeam(g, p.seat, me) && alive(p) && standIn(g, p.seat) !== null && g.players.some((q) => mainTarget(g, q.seat) === p.seat)).map((p) => p.seat);
/** The next living player of the same team clockwise. */
export const standIn = (g: Game, seat: number) => clockwise(g, seat, (q) => isAlly(g, q.seat, seat));
const swappable = (g: Game) => g.players.filter((p) => alive(p) && owned(p).length);
/** Whether this ability card could do its thing now if `me` played it. */
function canPlay(g: Game, id: string, me: number, safe: boolean): boolean {
  const m = g.moment;
  const p = g.players[me];
  const allies = g.players.filter((q) => isAlly(g, q.seat, me) && alive(q));
  switch (id) {
    case "shield": return m.k === "hit" && !!g.hit && g.hit.amount > 0;
    case "heal": return m.k === "end";
    case "luck": return m.k === "throw" && freeIdx(g.roll!).length > 0;
    case "assist": return m.k === "throw" && isAlly(g, me, m.seat);
    case "bless": case "curse": case "critical-hit": return m.k === "rolled";
    case "dagger": return m.k === "score";
    case "supercharged": return (m.k === "start" || (m.k === "throw" && m.kind === "damage")) && m.seat === me;
    case "steal": return m.k === "end" && m.seat === me && g.players.some((q) => q.seat !== me && q.hand.length);
    case "backstab": return m.k === "end" && m.seat === me;
  }
  // The rest may be played at any time, as long as nothing is half resolved.
  if (!safe) return false;
  switch (id) {
    case "revive": return revivable(g).length > 0;
    case "dual-class": return g.players.some((q) => alive(q) && q.classes.length < 2);
    case "triple-class": return p.classes.length < 3;
    case "mind-games": return swappable(g).length >= 2;
    case "merge": return allies.some((q) => owned(q).length);
    case "stealth": return hideable(g, me).length > 0;
    case "demote": return swappable(g).length > 0;
    case "generosity": return owned(p).length > 0 && allies.length > 0;
    case "symbiosis": return allies.some((q) => shareable(g, p.seat, q.seat).length + shareable(g, q.seat, p.seat).length);
  }
  return true;
}
/** The ability cards this player could play right now. */
export function playable(g: Game, seat: number, safe: boolean): Play[] {
  const p = g.players[seat];
  if (!alive(p) || g.phase !== "play") return [];
  // Round 0 goes in turn order: nobody plays a card, or responds with one, in somebody else's turn.
  if (g.round === 0 && seat !== g.turn) return [];
  const others = teamHas(g, p.team, "sergeant") ? living(g).filter((s) => s !== seat) : [];
  return p.hand.flatMap((c) => {
    const as = [seat, ...others].filter((s) => canPlay(g, c.id, s, safe));
    return as.length ? [{ seat, uid: c.uid, id: c.id, as }] : [];
  });
}

/** What these ability cards do is the same whoever plays them. */
const SAME = new Set(["shield", "luck", "assist", "bless", "curse", "critical-hit", "dagger", "supercharged", "dual-class", "demote", "mind-games"]);
/** Whether it makes a difference to play this card as another player, with Sergeant. If not, there is no need to ask. */
export function sergeantMatters(g: Game, { seat, id, as }: Play): boolean {
  if (!as.includes(seat)) return true;
  const others = as.filter((s) => s !== seat);
  if (!others.length) return false;
  if (!SAME.has(id) && id !== "heal") return true;
  /** Classes of the own team that react to who plays a card: Priest to its own player, Hunter to allies. */
  const wakes = (s: number) => working(g).filter((c) => sameTeam(g, c.owner, seat) && (c.id === "priest" ? c.owner === s : c.id === "hunter" && isAlly(g, c.owner, s))).map((c) => c.uid);
  const healing = (s: number) => (id === "heal" ? g.players[s].classes.reduce((n, c) => n + (active(g, c) ? c.permHeal : 0), 0) : 0);
  const now = wakes(seat);
  return others.some((s) => healing(s) > healing(seat) || wakes(s).some((c) => !now.includes(c)));
}
/**
 * What damage would really cost this player, with all classes that always work and Rogue, if nobody responds. It plays the hit on a
 * copy of the table, so it also works with what one player can see.
 */
export function foresee(g: Game, from: number, to: number, base: number, extra = 0): { lost: number; dies: boolean } {
  const copy = structuredClone({ ...g, log: [], fx: [] }) as Game;
  copy.usedTurn ??= [];
  copy.usedRound ??= [];
  // Hidden cards only count.
  for (const p of copy.players) p.hand = p.hand.map((c) => c ?? { uid: -1, id: "", copy: 0 });
  const p = copy.players[to], before = p.hp, it = deal(copy, from, to, base, "", { extra });
  // The first pause comes right after the health has changed.
  for (let r = it.next(); !r.done && r.value.t === "ask";) {
    const { kind, seats } = r.value.ask;
    r = it.next(kind === "window" ? { seat: seats[0], pass: true } : { seat: seats[0], pick: ["yes"] });
  }
  return { lost: before - p.hp, dies: before > 0 && p.hp <= 0 };
}
/** The same for the damage roll on the table, as it is now. */
export function foreseeRoll(g: Game): { to: number; lost: number; dies: boolean } | null {
  const r = g.roll, to = r ? mainTarget(g, r.seat) : null;
  const total = r && r.kind === "damage" ? r.total ?? Math.max(0, r.sum + r.perDie * r.count) * r.times : 0;
  if (!r || to === null || !total || !alive(g.players[to])) return null;
  return { to, ...foresee(g, r.seat, to, total, r.count * working(g, "human").filter((c) => sameTeam(g, c.owner, r.seat)).length) };
}

/** Plays an ability card. With Sergeant, `me` is the player it is played as; `by` still makes the choices. */
function* playCard(g: Game, a: Answer, safe: boolean): Gen {
  const by = a.seat;
  const ok = playable(g, by, safe).find((x) => x.uid === a.play!.uid);
  if (!ok) return;
  const me = a.play!.as ?? (ok.as.includes(by) ? by : ok.as[0]);
  if (!ok.as.includes(me)) return;
  const p = g.players[by];
  const card = p.hand.find((c) => c.uid === ok.uid)!;
  g.track?.push({ seat: by, id: card.id, how: "played" });
  g.usedTurn.push(`play${by}`);
  g.tally[by].cards++;
  (g.tally[by].uses[card.id] ??= [0])[0]++;
  if (me !== by) credit(g, "sergeant", 1, (c) => sameTeam(g, c.owner, by));
  p.hand = p.hand.filter((c) => c !== card);
  g.shown = { n: ++g.n, seat: by, ability: card.id, copy: card.copy, as: me === by ? undefined : me };
  say(g, `${p.name} plays ${ABILITIES[card.id].name}${me === by ? "" : ` as if ${name(g, me)} played it`}.`);
  unshare(g, (s) => s.until === "card" && s.by === me);
  const outer = g.moment;
  yield* beat(g, 1300);
  yield* effect(g, card.id, me, by);
  g.moment = { k: "none" };
  yield* putAway(g, by, card);
  for (const c of working(g)) {
    if (c.id === "priest" && c.owner === me) {
      const t = yield* pickPlayer(g, me, "Priest: heal any player 1", living(g), (s) => healTarget(g, me, s, 1), { min: 0 });
      if (t !== null) { used(g, c, 2); yield* heal(g, me, t, 1, "Priest"); }
    }
    if (c.id === "hunter" && isAlly(g, c.owner, me)) {
      const t = yield* pickPlayer(g, c.owner, "Hunter: deal 3 damage to any player", living(g), (s) => weakest(g, c.owner, s), { min: 0, harm: { from: c.owner, base: 3 } });
      if (t !== null) { used(g, c, 1); yield* deal(g, c.owner, t, 3, "Hunter"); }
    }
  }
  g.moment = outer;
}

function* effect(g: Game, id: string, me: number, by: number): Gen {
  const p = g.players[me];
  const label = ABILITIES[id].name;
  const r = g.roll;
  const allies = () => g.players.filter((q) => isAlly(g, q.seat, me) && alive(q));
  switch (id) {
    case "shield": reduceHit.get(g)?.(5, "Shield", undefined, by); return;
    case "heal": {
      const t = yield* pickPlayer(g, by, "Heal: restore 5 health to a player", living(g), (s) => healTarget(g, by, s, 5));
      if (t !== null) yield* heal(g, me, t, 5, label);
      return;
    }
    case "stealth": {
      const t = yield* pickPlayer(g, by, "Stealth: hide a player on your team", hideable(g, me), (s) => stealthTarget(g, s));
      const to = t === null ? null : standIn(g, t);
      if (to === null) return;
      for (const q of g.players.filter((x) => mainTarget(g, x.seat) === t)) aim(g, q.seat, to);
      float(g, t!, "info", "Hidden");
      return;
    }
    case "luck": if (r) yield* reroll(g, r, freeIdx(r), label); return;
    case "assist": {
      if (!r) return;
      const free = freeIdx(r);
      const d = yield* pick(g, by, "Assist: flip a die", free.map((i) => ({ id: String(i), label: `Die ${r.dice[i].v}`, die: i })), () => [String((r.kind === "damage" ? bestFlip(g).die : undefined) ?? free[0])]);
      flipDice(g, r, d.map(Number), label);
      return;
    }
    case "bless": r!.perDie += 2; return;
    case "curse": r!.perDie -= 2; return;
    case "critical-hit": r!.times *= 2; return;
    case "dagger": r!.score! += 3; return;
    case "supercharged": {
      const v = d6(g);
      say(g, `Supercharged: ${name(g, me)} rolls a ${v}.`);
      if (v === r!.tn) return;
      const [x] = yield* pick(g, by, `Supercharged rolled a ${v}. Exchange it for your target number ${r!.tn}?`, [{ id: "yes", label: `Target number ${v}` }, { id: "no", label: `Keep ${r!.tn}` }], () => [v > r!.tn ? "yes" : "no"]);
      if (x === "yes") { r!.tn = v; say(g, `The target number is now ${v}.`); }
      return;
    }
    case "steal": {
      const rich = g.players.filter((q) => q.seat !== me && q.hand.length).map((q) => q.seat);
      const t = yield* pickPlayer(g, by, "Steal: a random ability card from a player", rich, (s) => richest(g, by, s) ?? s[0]);
      if (t !== null) steal(g, me, t, label);
      return;
    }
    case "backstab": {
      const t = yield* pickPlayer(g, by, "Backstab: deal 6 damage to any player", living(g), (s) => weakest(g, by, s), { harm: { from: me, base: 6 } });
      if (t !== null) yield* deal(g, me, t, 6, label);
      return;
    }
    case "revive": {
      const t = yield* pickPlayer(g, by, "Revive a player", revivable(g), (s) => reviveTarget(g, by, s) ?? s[0]);
      if (t !== null) { yield* revive(g, t, label, me); yield* heal(g, me, t, 5, label); }
      return;
    }
    case "dual-class": {
      const s = g.players.filter((q) => alive(q) && q.classes.length < 2).map((q) => q.seat);
      const t = yield* pickPlayer(g, by, "Dual class: any player draws classes until they have 2", s, (x) => (x.includes(by) ? by : x.find((y) => sameTeam(g, y, by)) ?? x[0]));
      if (t !== null) yield* drawClasses(g, t, 2);
      return;
    }
    case "triple-class": yield* drawClasses(g, me, 3); return;
    case "level-up": {
      const c = drawnClass(g, me);
      if (c) yield* gainClass(g, me, c);
      yield* draw(g, me, 1, label);
      return;
    }
    case "trio": yield* chooseOf(g, by, me, yield* pickDeck(g, by, "Trio: choose 1 of 3 from any deck"), 3); return;
    case "treasure-map": yield* chooseOf(g, by, me, "ability", 4); return;
    case "scope": {
      const t = yield* pickPlayer(g, by, "Scope: choose a target", living(g), (s) => weakest(g, by, s), { harm: { from: me, base: 3 } });
      if (t !== null) for (const q of g.players) if (!sameTeam(g, q.seat, t)) aim(g, q.seat, t);
      if (t !== null) yield* deal(g, me, t, 3, label);
      return;
    }
    case "demote": {
      const t = yield* pickPlayer(g, by, "Demote: discard one class from any player", swappable(g).map((q) => q.seat), (s) => {
        const best = byWorth(s.filter((x) => !sameTeam(g, x, by)).flatMap((x) => owned(g.players[x])), g)[0];
        return best?.owner ?? s[0];
      });
      if (t === null) return;
      const c = yield* pickClass(g, by, `Demote: which class of ${name(g, t)}?`, owned(g.players[t]), () => byWorth(owned(g.players[t]), g)[0]);
      if (c) { discardClass(g, c); say(g, `${CLASSES[c.id].name} of ${name(g, t)} is discarded.`); float(g, t, "info", `− ${CLASSES[c.id].name}`); }
      return;
    }
    case "mind-games": {
      const all = swappable(g).map((q) => q.seat);
      const foe = byWorth(all.filter((s) => !sameTeam(g, s, by)).flatMap((s) => owned(g.players[s])), g)[0]?.owner ?? all[0];
      const a = yield* pickPlayer(g, by, "Mind-games: the first player", all, (s) => (s.includes(foe) ? foe : by));
      if (a === null) return;
      const ca = yield* pickClass(g, by, `Mind-games: which class of ${name(g, a)}?`, owned(g.players[a]), () => byWorth(owned(g.players[a]), g)[0]);
      const b = yield* pickPlayer(g, by, "Mind-games: swap it with which player?", all.filter((s) => s !== a), (s) => (s.includes(by) ? by : s.find((x) => sameTeam(g, x, by)) ?? s[0]));
      if (b === null || !ca) return;
      const cb = yield* pickClass(g, by, `Mind-games: which class of ${name(g, b)}?`, owned(g.players[b]), () => byWorth(owned(g.players[b]), g).at(-1));
      if (!cb) return;
      moveClass(g, ca, b);
      moveClass(g, cb, a);
      say(g, `${name(g, a)}'s ${CLASSES[ca.id].name} and ${name(g, b)}'s ${CLASSES[cb.id].name} are swapped.`);
      yield* received(g, ca, cb);
      return;
    }
    case "merge": {
      const t = yield* pickPlayer(g, by, "Merge: take all classes from which ally?", allies().filter((q) => owned(q).length).map((q) => q.seat), (s) => mergeTarget(g, s));
      if (t === null) return;
      const taken = owned(g.players[t]);
      say(g, `${name(g, me)} takes ${taken.map((c) => CLASSES[c.id].name).join(", ")} from ${name(g, t)}.`);
      for (const c of taken) moveClass(g, c, me);
      yield* received(g, ...taken);
      for (let i = 0; i < taken.length && alive(g.players[t]); i++) {
        const c = drawnClass(g, t);
        if (c) yield* gainClass(g, t, c);
      }
      return;
    }
    case "generosity": {
      const c = yield* pickClass(g, by, "Generosity: give one of your classes", owned(p), () => byWorth(owned(p), g).at(-1));
      const t = yield* pickPlayer(g, by, "Generosity: to which ally?", allies().map((q) => q.seat), (s) => [...s].sort((x, y) => g.players[x].classes.length - g.players[y].classes.length)[0]);
      if (c && t !== null) { moveClass(g, c, t); say(g, `${name(g, me)} gives ${CLASSES[c.id].name} to ${name(g, t)}.`); yield* received(g, c); }
      yield* draw(g, me, 1, label);
      return;
    }
    case "symbiosis": {
      const both = (q: number) => shareable(g, q, me).length + shareable(g, me, q).length;
      const t = yield* pickPlayer(g, by, "Symbiosis: with which ally?", allies().filter((q) => both(q.seat)).map((q) => q.seat), (s) => byWorth(s.flatMap((x) => shareable(g, x, me)), g, me)[0]?.owner ?? s[0]);
      if (t === null) return;
      const from = shareable(g, t, me), to = shareable(g, me, t);
      const theirs = yield* pickClass(g, by, `Symbiosis: share which class of ${name(g, t)}?`, from, () => byWorth(from, g, me)[0]);
      const mine = yield* pickClass(g, by, `Symbiosis: which class does ${name(g, t)} share?`, to, () => byWorth(to, g, t)[0]);
      if (theirs) { shareClass(g, theirs, me, { until: "card", by: me }); say(g, `${name(g, me)} shares ${CLASSES[theirs.id].name} from ${name(g, t)}.`); }
      if (mine) { shareClass(g, mine, t, { until: "card", by: me }); say(g, `${name(g, t)} shares ${CLASSES[mine.id].name} from ${name(g, me)}.`); }
    }
  }
}

/* -------------------------------------------------------------------- dice */

const newRoll = (kind: Roll["kind"], seat: number, tn = 0): Roll => ({
  kind, seat, tn, dice: Array.from({ length: 6 }, () => ({ v: 6, held: false, hit: false })), throws: 0, sum: 0, count: 0, perDie: 0, times: 1, rollovers: 0, warlock: false, cook: false,
});
/** Something was rolled: Gnome looks for all identical dice. */
function* rolled(g: Game, seat: number, dice: number[]): Gen {
  if (dice.length < 2 || dice.some((v) => v !== dice[0])) return;
  for (const c of working(g, "gnome")) if (c.owner === seat) { used(g, c); yield* draw(g, seat, 2, "Gnome"); }
}
/** Counts the luck of the free dice that were just thrown. */
function lucky(g: Game, r: Roll, thrown: number[], min: number) {
  const { luck } = g.tally[r.seat];
  const now = [...thrown, ...freeIdx(r).filter((i) => !thrown.includes(i))].map((i) => r.dice[i].v);
  if (r.kind === "attack") luck.attack += attackLuck(now, thrown.length, min);
  else luck.damage += damageLuck(now.map((v) => isMatch(g, r, v)), thrown.length, sides(g, r));
}
/** How many sides of a die count in this damage roll. */
const sides = (g: Game, r: Roll) => [1, 2, 3, 4, 5, 6].filter((v) => isMatch(g, r, v)).length;
function* throwDice(g: Game, r: Roll): Gen {
  const free = freeIdx(r);
  for (const i of free) r.dice[i] = { v: d6(g), held: false, hit: false };
  if (!r.throws) { const { luck } = g.tally[r.seat]; if (r.kind === "attack") luck.attacks++; else luck.damages[sides(g, r) - 1]++; }
  lucky(g, r, free, minSetAside(g, r.seat, free.length));
  r.throws++;
  r.cook = false;
  g.moment = { k: "none" };
  yield* beat(g, 900);
  yield* rolled(g, r.seat, free.map((i) => r.dice[i].v));
  g.moment = { k: "throw", kind: r.kind, seat: r.seat };
}
function* reroll(g: Game, r: Roll, idx: number[], why: string): Gen {
  for (const i of idx) r.dice[i].v = d6(g);
  lucky(g, r, idx, minSetAside(g, r.seat, freeIdx(r).length));
  r.throws++;
  say(g, `${why}: ${idx.length} dice are rerolled: ${idx.map((i) => r.dice[i].v).join(", ")}.`);
  yield* beat(g, 800);
  yield* rolled(g, r.seat, idx.map((i) => r.dice[i].v));
}
function flipDice(g: Game, r: Roll, idx: number[], why: string) {
  for (const i of idx) {
    say(g, `${why}: a ${r.dice[i].v} is flipped to a ${7 - r.dice[i].v}.`);
    r.dice[i].v = 7 - r.dice[i].v;
  }
}
/** Effects that care about dice being set aside. */
function* setAside(g: Game, r: Roll, idx: number[]): Gen {
  for (const i of idx) { r.dice[i].held = true; r.dice[i].hit = r.kind === "damage"; }
  for (const i of idx) {
    const v = r.dice[i].v;
    for (const c of working(g)) {
      if (r.kind === "attack" && c.id === "shaman" && v <= 2 && !g.usedTurn.includes(`s${c.uid}`)) { g.usedTurn.push(`s${c.uid}`); used(g, c); yield* draw(g, c.owner, 1, "Shaman"); }
      if (r.kind === "damage" && c.id === "wizard" && c.owner === r.seat) { c.bank++; used(g, c); }
      if (c.id === "witch" && c.owner === r.seat && v === 5) {
        if (r.kind === "attack") { c.fives++; used(g, c); }
        used(g, c, 1);
        yield* selfDamage(g, r.seat, 1, "Witch");
      }
    }
  }
}
const warlockAct: Act = { id: "warlock", label: "Warlock: reroll", min: 1, max: 3, hint: "Take 2 self-inflicted damage, then reroll up to 3 free dice." };
function* warlock(g: Game, r: Roll, dice: number[]): Gen {
  r.warlock = true;
  credit(g, "warlock", 0, r.seat);
  yield* selfDamage(g, r.seat, 2, "Warlock");
  if (alive(g.players[r.seat])) yield* reroll(g, r, dice, "Warlock");
}

/** Witch: the 5's of one attack roll count for the next attack-score. */
function saveFives(c: ClassInst) { c.bank += 2 * c.fives; c.fives = 0; }
/** Returns true when the turn ends at once (Medusa). */
function* attack(g: Game, seat: number): Gen {
  const me = g.players[seat];
  const r = (g.roll = newRoll("attack", seat));
  // Left over when Witch's player died in the middle of an attack roll.
  for (const c of me.classes) saveFives(c);
  while (freeIdx(r).length && alive(me)) {
    yield* throwDice(g, r);
    for (;;) {
      const a = yield* ask(g, () => {
        const free = freeIdx(r).length;
        if (!alive(me)) return null;
        const min = minSetAside(g, seat, free);
        const acts: Act[] = [{ id: "set", label: "Set aside", min, max: free, main: true }];
        if (!r.warlock && has(g, seat, "warlock")) acts.push(warlockAct);
        return {
          kind: "act", seats: [seat], safe: true, acts, title: "Attack roll",
          text: min > 1 ? `Set aside at least ${min} dice.` : "Set aside at least 1 die.",
          bot: () => {
            const best = attackDice(g, seat, acts.length > 1);
            if (acts.length > 1 && best.reroll.gain > warlockCost(g, seat)) return { seat, act: "warlock", dice: best.reroll.dice };
            return botPlay(g, seat, playable(g, seat, false)) ?? { seat, act: "set", dice: best.dice };
          },
        };
      });
      if (!a) break;
      if (a.act === "warlock") { yield* warlock(g, r, a.dice!); continue; }
      const free = freeIdx(r).length, target = mainTarget(g, seat);
      for (const c of working(g)) if ((c.id === "joker" && c.owner === target && (free === 3 || free === 2)) || (c.id === "sergeant" && !sameTeam(g, c.owner, seat) && free === 6)) used(g, c);
      r.sum += a.dice!.reduce((n, i) => n + r.dice[i].v, 0);
      yield* setAside(g, r, a.dice!);
      yield* beat(g, 350);
      break;
    }
  }
  if (!alive(me)) return;

  const bonus = scoreBonus(g, seat);
  for (const c of working(g)) {
    const mine = c.owner === seat;
    if (c.id === "general" ? isAlly(g, c.owner, seat) : c.id === "devil" ? mine && me.max - me.hp >= 5 : c.id === "berserker" && mine && g.players.some((p) => !alive(p))) used(g, c);
    if (c.id === "emo" && !sameTeam(g, c.owner, seat)) used(g, c, 1);
  }
  for (const c of me.classes) if ((c.id === "wizard" || c.id === "witch") && active(g, c)) { c.bank = 0; saveFives(c); }
  r.score = Math.max(0, r.sum + bonus.reduce((n, b) => n + b.n, 0));
  say(g, `${me.name} rolls an attack-score of ${r.score}${bonus.length ? ` (${r.sum}${bonus.map((b) => ` ${b.n < 0 ? "−" : "+"}${Math.abs(b.n)} ${b.from}`).join("")})` : ""}.`);
  yield* beat(g, 900);
  g.moment = { k: "score", seat };
  yield* window(g, () => `${me.name} has an attack-score of ${r.score}`, () => working(g, "elf").filter((c) => sameTeam(g, c.owner, seat) && !g.usedRound.includes(`${c.uid}`)).flatMap((c) => [1, 2].map((n) => ({
    id: `elf${c.uid}-${n}`, seat: c.owner, label: `Elf: reduce it by ${n}`, min: 0, max: 0, bot: () => scoreCut(g, seat, r.score!) === n,
    run: function* (): Gen { g.usedRound.push(`${c.uid}`); used(g, c, 1); r.score! = Math.max(0, r.score! - n); say(g, `Elf: the attack-score is now ${r.score}.`); },
  }))));
  g.moment = { k: "none" };
  const score = r.score;
  record(g, seat, "best", score);
  record(g, seat, "miss", 30 - score);
  deed(g, seat, score < 30 ? "fails" : score === 30 ? "exact" : "good");
  for (const c of working(g)) {
    if (c.owner !== seat) continue;
    if (c.id === "bard" && score >= 29 && score <= 31) used(g, c);
    if (c.id === "bard" && score >= 29 && score <= 31) for (const p of g.players) if (sameTeam(g, p.seat, seat)) yield* draw(g, p.seat, 1, "Bard");
    if (c.id === "monk" && score === 31) { used(g, c, 1); yield* draw(g, seat, 1, "Monk"); }
  }
  if (score >= 37 && has(g, seat, "medusa")) {
    credit(g, "medusa", 1, seat);
    say(g, `Medusa: all enemy classes are deactivated.`);
    for (const p of g.players) if (!sameTeam(g, p.seat, seat)) p.classes.forEach((c) => (c.inactive = true));
    yield* beat(g, 1200);
    for (const s of enemies(g, seat)) yield* deal(g, seat, s, 5 * g.players[s].classes.filter((c) => c.inactive).length, "Medusa");
    return;
  }
  if (score < 30) yield* selfDamage(g, seat, 30 - score, "a low attack-score");
  else if (score === 30) yield* draw(g, seat, 1, "attack-score 30");
  else yield* damage(g, seat, score - 30);
}

function* damage(g: Game, seat: number, tn: number): Gen {
  const me = g.players[seat];
  const r = (g.roll = newRoll("damage", seat, tn));
  say(g, `${me.name} makes a damage roll with target number ${tn}${tn > 6 ? " (Overcharge: 6's count)" : ""}.`);
  g.moment = { k: "start", seat };
  yield* window(g, () => `Your damage roll starts with target number ${r.tn}`);
  g.moment = { k: "none" };

  while (alive(me)) {
    yield* throwDice(g, r);
    let aside = 0;
    yield* window(g, () => `${me.name}'s damage roll, target number ${r.tn}`, undefined, (s) => s !== seat);
    for (;;) {
      const options = () => {
        const n = freeIdx(r).length;
        const acts: Act[] = [];
        const add = (ok: boolean, id: string, label: string, min: number, max: number, hint: string) => ok && n >= min && acts.push({ id, label, min, max, hint });
        const v = freeIdx(r).map((i) => r.dice[i].v);
        add(has(g, seat, "cook") && !r.cook, "cook", "Cook: flip", 1, 1, "Flip 1 die before setting aside.");
        add(teamHas(g, me.team, "goblin") && v.includes(6), "goblin", "Goblin: flip 6's", 1, n, "Flip 6's to 1's.");
        add(has(g, seat, "medusa") && r.tn > 1, "medusa", "Medusa: set aside", 2, n, `Dice which add up to ${r.tn}.`);
        add(has(g, seat, "ranger") && v.includes(1) && v.includes(2) && v.includes(3), "ranger", "Ranger: staircase", 3, n, "1,2,3 or 1-4 or 1-5 or 1-6, for 6, 10, 15 or 21 damage.");
        add(has(g, seat, "beast-master") && me.hand.length > 0, "beast", "Beast-Master: any die", 1, 1, "Discard 1 ability card, then set aside any 1 die.");
        add(has(g, seat, "warlock") && !r.warlock, "warlock", warlockAct.label, 1, 3, warlockAct.hint!);
        return acts;
      };
      const a = !freeIdx(r).length ? null : yield* ask(g, () => {
        const acts = options();
        const cards = playable(g, seat, false);
        const hits = freeIdx(r).filter((i) => isMatch(g, r, r.dice[i].v)).length;
        // At least one die which matches is set aside in every throw. With only that one there is nothing to choose.
        if (!alive(me) || (!acts.length && !cards.length && hits < (aside ? 1 : 2))) return null;
        const go: Act = { id: "go", label: hits > 1 ? `Set aside all ${hits}` : hits ? "Set aside 1" : aside ? "Roll on" : "Done", min: 0, max: hits, main: true };
        if (aside && hits) acts.unshift({ id: "on", label: "Roll on without them", min: 0, max: 0 });
        return {
          kind: "act", seats: [seat], safe: true, title: "Damage roll", text: hits > 1 ? "Set aside all that match, or tap those you want." : `Target number ${r.tn}`, acts: [go, ...acts],
          bot: () => botPlay(g, seat, cards) ?? { seat, ...damageAct(g, seat, acts, aside > 0) },
        };
      });
      if (!alive(me)) return;
      const dice = a?.dice ?? [];
      if (a?.act === "on") break;
      if (!a || a.act === "go") {
        const hits = dice.length ? dice : freeIdx(r).filter((i) => isMatch(g, r, r.dice[i].v));
        const ones = hits.filter((i) => r.dice[i].v === 1).length;
        if (r.tn !== 1) credit(g, "monk", 0, seat, ones);
        credit(g, "druid", 1, (c) => sameTeam(g, c.owner, seat), ones);
        for (const i of hits) r.sum += dieDamage(g, r, r.dice[i].v);
        r.count += hits.length;
        aside += hits.length;
        yield* setAside(g, r, hits);
        break;
      }
      if (a.act === "warlock") { yield* warlock(g, r, dice); continue; }
      if (a.act === "cook") { r.cook = true; credit(g, "cook", 0, seat); flipDice(g, r, dice, "Cook"); yield* beat(g, 400); continue; }
      if (a.act === "goblin") { credit(g, "goblin", 1, (c) => sameTeam(g, c.owner, seat)); flipDice(g, r, dice, "Goblin"); yield* beat(g, 400); continue; }
      if (a.act === "beast" && !(yield* discardAbility(g, seat, "Beast-Master: discard 1 ability card"))) continue;
      const ones = teamHas(g, me.team, "druid") ? dice.filter((i) => r.dice[i].v === 1).length : 0;
      credit(g, "druid", 1, (c) => sameTeam(g, c.owner, seat), ones);
      credit(g, a.act === "beast" ? "beast-master" : a.act!, a.act === "beast" ? 1 : 0, seat);
      const value = a.act === "ranger" ? [0, 0, 0, 6, 10, 15, 21][dice.length] : r.tn;
      r.sum += value + (a.act === "beast" ? ones * r.tn : ones);
      r.count += dice.length;
      aside += dice.length;
      say(g, `${CLASSES[a.act === "beast" ? "beast-master" : a.act!].name}: ${dice.length} dice are set aside for ${value}.`);
      yield* setAside(g, r, dice);
      yield* beat(g, 500);
    }
    if (!alive(me)) return;
    yield* beat(g, aside ? 700 : 400);
    if (!freeIdx(r).length && r.rollovers < 20) {
      r.rollovers++;
      deed(g, seat, "rollovers");
      say(g, `Rollover! ${me.name} rolls 6 fresh dice.`);
      float(g, seat, "info", "Rollover!");
      for (const c of working(g, "elf")) { c.perm += 2; used(g, c); float(g, c.owner, "info", "Elf +2"); }
      yield* beat(g, 900);
      r.dice = newRoll("damage", seat).dice;
      continue;
    }
    if (!aside || !freeIdx(r).length) break;
  }
  g.moment = { k: "none" };
  if (!alive(me)) return;
  if (!r.sum) { r.total = 0; say(g, `${me.name} sets aside no dice: no damage.`); yield* beat(g, 900); return; }

  const total = () => Math.max(0, r.sum + r.perDie * r.count) * r.times;
  g.moment = { k: "rolled", seat };
  yield* window(g, () => `${me.name}'s damage roll is ${total()} (${r.count} dice)`);
  g.moment = { k: "none" };
  r.total = total();
  g.tally[seat].roll = Math.max(g.tally[seat].roll, r.total);
  deed(g, seat, "dice", r.count);
  const human = r.count * working(g, "human").filter((c) => sameTeam(g, c.owner, seat)).length;
  const target = mainTarget(g, seat);
  if (target === null) return;
  for (const c of working(g, "human")) if (sameTeam(g, c.owner, seat)) { used(g, c); deed(g, c.owner, "extra", r.count); }
  say(g, `${me.name}'s damage roll: ${r.count} dice for ${r.total} damage to ${name(g, target)}.`);
  yield* beat(g, 1000);
  yield* deal(g, seat, target, r.total, "", { extra: human });

  // Dragon and Monster: additional targets, after the damage to the main target.
  const dragon = has(g, seat, "dragon"), monster = has(g, seat, "monster");
  const extra = g.players.filter((p) => alive(p) && p.seat !== target && !sameTeam(g, p.seat, seat) && (dragon || (monster && p.classes.some((c) => c.shared))));
  for (const p of extra) {
    if (monster) credit(g, "monster", 1, seat);
    if (monster) yield* deal(g, seat, p.seat, r.total, "Monster", { extra: human });
    if (dragon && r.total >= 4) credit(g, "dragon", 1, seat);
    if (dragon && has(g, seat, "dragon")) yield* deal(g, seat, p.seat, Math.floor(r.total / 4), "Dragon");
  }
}

/* ------------------------------------------------------------------- turns */

export const wiped = (g: Game) => [0, 1].map((t) => g.players.every((p) => p.team !== t || !alive(p)));
const decided = (g: Game) => wiped(g).some(Boolean);

function* turnStart(g: Game, seat: number): Gen {
  const me = g.players[seat];
  unshare(g, (s) => s.until === "turn" && s.by === seat);
  if (g.classesOn) {
    const off = me.classes.filter((c) => c.inactive);
    const c = yield* pickClass(g, seat, "You may reactivate one inactive class", off, () => byWorth(off, g)[0], { min: 0 });
    if (c) { c.inactive = false; say(g, `${me.name} reactivates ${CLASSES[c.id].name}.`); }
  }
  if (me.front.length) {
    const [uid] = yield* pick(g, seat, "You may pick up 1 ability card in front of you", handOpts(me.front), () => [String(worst(me.front).at(-1)!.uid)], { min: 0 });
    const card = me.front.find((c) => String(c.uid) === uid);
    if (card) { me.front = me.front.filter((c) => c !== card); me.hand.push(card); say(g, `${me.name} picks up ${ABILITIES[card.id].name}.`); }
  }
  for (const c of working(g)) {
    if (c.owner !== seat || !active(g, c)) continue;
    if (c.id === "tinker" || c.id === "emo") used(g, c);
    if (c.id === "tinker") yield* draw(g, seat, 1, "Tinker");
    if (c.id === "emo") for (const p of g.players) if (sameTeam(g, p.seat, seat)) yield* selfDamage(g, p.seat, 1, "Emo");
    if (c.id === "psychic") yield* psychicLook(g, seat);
  }
}
function* psychicLook(g: Game, seat: number): Gen {
  const [deck] = yield* pick(g, seat, "Psychic: look at the top 3 cards of any deck?", [{ id: "class", label: "Class deck" }, { id: "ability", label: "Ability deck" }], () => [], { min: 0 });
  if (!deck) return;
  const opts: Opt[] = deck === "class" ? g.classDeck.slice(0, 3).map((id, i) => ({ id: String(i), label: CLASSES[id].name, cls: id })) : g.abilityDeck.slice(0, 3).map((c, i) => ({ id: String(i), label: ABILITIES[c.id].name, ability: c.id }));
  if (opts.length < 2) return;
  const a = yield* ask(g, () => ({ kind: "pick", seats: [seat], title: "Psychic: rearrange them, top card first", options: opts, min: opts.length, max: opts.length, ordered: true, bot: () => ({ seat, pick: opts.map((o) => o.id) }) }));
  const order = a!.pick!.map(Number);
  if (deck === "class") g.classDeck.splice(0, opts.length, ...order.map((i) => g.classDeck[i]));
  else g.abilityDeck.splice(0, opts.length, ...order.map((i) => g.abilityDeck[i]));
  credit(g, "psychic", 1, seat);
  say(g, `Psychic: ${name(g, seat)} rearranges the top of the ${deck} deck.`);
}

function* turnEnd(g: Game, seat: number): Gen {
  const me = g.players[seat];
  g.moment = { k: "none" };
  for (const c of working(g)) {
    if (c.owner !== seat || !active(g, c)) continue;
    const mates = g.players.filter((p) => isAlly(g, p.seat, seat) && alive(p));
    if (c.id === "paladin") {
      const t = yield* pickPlayer(g, seat, `Paladin: heal any player ${2 + c.permHeal}`, living(g), (s) => healTarget(g, seat, s, 2 + c.permHeal), { min: 0 });
      if (t !== null) { used(g, c, 1); yield* heal(g, seat, t, 2, "Paladin"); }
    }
    if (c.id === "priest") yield* mayRevive(g, c, "Priest");
    if (c.id === "demon-hunter") {
      const t = mainTarget(g, seat);
      const good = () => t !== null && enemies(g, seat).length === 1 && me.hp >= g.players[t].hp && mates.length > 0;
      if (yield* may(g, c, `Demon-hunter: take your current health (${me.hp}) as self-inflicted damage?`, good)) { used(g, c, 2); yield* selfDamage(g, seat, me.hp, "Demon-hunter"); }
    }
    if (c.id === "werewolf") {
      const mine = owned(me);
      const x = yield* pickClass(g, seat, "Werewolf: replace 1 class", mine, () => replaceable(g, seat), { min: 0 });
      if (x) { used(g, c); discardClass(g, x); say(g, `Werewolf: ${me.name} replaces ${CLASSES[x.id].name}.`); const id = drawnClass(g, seat); if (id) yield* gainClass(g, seat, id); }
    }
    if (c.id === "enchanter") {
      const mine = owned(me).filter((x) => x !== c && mates.some((p) => shareable(g, seat, p.seat).includes(x)));
      const x = mates.length ? yield* pickClass(g, seat, "Enchanter: players on your team share 1 of your other classes", mine, () => (sharingHurts(g, seat) ? undefined : byShared(mine)[0]), { min: 0 }) : null;
      if (x) { used(g, c); mates.forEach((p) => shareClass(g, x, p.seat, { until: "turn", by: seat })); say(g, `Enchanter: ${me.name}'s team shares ${CLASSES[x.id].name}.`); yield* beat(g, 600); }
    }
    if (c.id === "pirate") {
      const theirs = mates.flatMap(owned), mine = owned(me);
      const give = byWorth(mine, g).at(-1), take = byWorth(theirs, g, seat)[0];
      const x = mine.length ? yield* pickClass(g, seat, "Pirate: swap for which class of a player on your team?", theirs, () => (give && take && worth(take.id) + fit(g, take.id, seat, give.uid) > worth(give.id) + fit(g, give.id, seat) + 2 ? take : undefined), { min: 0 }) : null;
      const y = x ? yield* pickClass(g, seat, "Pirate: which class do you give?", mine, () => give) : null;
      if (x && y) { used(g, c); const to = x.owner; moveClass(g, x, seat); moveClass(g, y, to); say(g, `Pirate: ${me.name} swaps ${CLASSES[y.id].name} for ${name(g, to)}'s ${CLASSES[x.id].name}.`); yield* received(g, x, y); }
    }
    if (c.id === "mentor") {
      used(g, c);
      const had = new Set(me.hand);
      yield* draw(g, seat, 1, "Mentor");
      const card = me.hand.find((x) => !had.has(x));
      const fewer = g.players.filter((p) => alive(p) && p.classes.length < me.classes.length).map((p) => p.seat);
      if (card && fewer.length) {
        const t = yield* pickPlayer(g, seat, `Mentor: give ${ABILITIES[card.id].name} to a player with less classes than you`, fewer, (s) => s.find((x) => sameTeam(g, x, seat)) ?? s[0]);
        if (t !== null) { me.hand = me.hand.filter((x) => x !== card); g.players[t].hand.push(card); say(g, `Mentor: ${me.name} gives 1 ability card to ${name(g, t)}.`); say(g, `You got ${ABILITIES[card.id].name}.`, t); }
      }
      const shared = enemies(g, seat).reduce((n, s) => n + g.players[s].classes.filter((x) => x.shared).length, 0);
      if (shared) used(g, c, 1);
      if (shared) for (const s of enemies(g, seat)) yield* deal(g, seat, s, shared, "Mentor");
    }
  }
  if (decided(g)) return;
  g.moment = { k: "end", seat };
  yield* window(g, () => `End of ${me.name}'s turn`);
  // It is still the end of the turn, so instead of discarding, cards for that moment and any-time cards may be played.
  const over = () => alive(me) && !decided(g) && me.hand.length > handLimit(g);
  while (over()) {
    const a = yield* ask(g, () => (over() ? {
      kind: "pick", seats: [seat], safe: true, title: `Hand-limit ${handLimit(g)}: play or discard an ability card`, options: handOpts(me.hand),
      bot: () => lastChance(g, seat) ?? { seat, pick: [String(worst(me.hand)[0].uid)] },
    } : null));
    const card = me.hand.find((c) => String(c.uid) === a?.pick?.[0]);
    if (!card) break;
    if (me.hand.length <= normalHand(g)) credit(g, "berserker", 1, () => true);
    yield* discarding(g, seat, card);
  }
  if (decided(g)) return;
  g.moment = { k: "none" };
  while (alive(me) && owned(me).length > classLimit(g, seat)) {
    const mine = owned(me);
    const c = yield* pickClass(g, seat, `Class-limit ${classLimit(g, seat)}: discard a class`, mine, () => byWorth(mine, g).at(-1));
    if (!c) return;
    if (mine.length <= g.classMax) credit(g, "goblin", 0, (x) => x.owner !== seat);
    discardClass(g, c);
    say(g, `${me.name} discards ${CLASSES[c.id].name}.`);
  }
}

function* turn(g: Game, seat: number): Gen {
  const me = g.players[seat];
  if (!alive(me)) return unshare(g, (s) => s.until === "turn" && s.by === seat);
  g.turn = seat;
  g.usedTurn = [];
  g.roll = null;
  g.log.push({ n: ++g.n, text: `${me.name}'s turn`, turn: true });
  yield* beat(g, 700, true);
  g.moment = { k: "none" };
  yield* turnStart(g, seat);
  while (alive(me) && !decided(g)) {
    g.moment = { k: "free" };
    const a = yield* ask(g, () => {
      if (!alive(me) || decided(g)) return null;
      const zombie = g.classesOn && has(g, seat, "zombie") && me.classes.length < 4 && me.hand.length > 0 && !g.usedTurn.includes("zombie");
      const acts: Act[] = [g.round ? { id: "attack", label: "Attack roll", min: 0, max: 0, main: true } : { id: "attack", label: "End turn", min: 0, max: 0, main: true }];
      if (zombie) acts.push({ id: "zombie", label: "Zombie", min: 0, max: 0, hint: "Discard 1 ability card, then draw 1 class." });
      return {
        kind: "act", seats: [seat], safe: true, acts, title: g.round ? "Your turn" : "Round 0",
        text: g.round ? "Play ability cards, or make your attack roll." : "All classes are disabled. Only you may play ability cards now.",
        bot: () => botPlay(g, seat, playable(g, seat, true)) ?? { seat, act: zombie ? "zombie" : "attack" },
      };
    });
    if (!a) break;
    if (a.act === "zombie") {
      g.usedTurn.push("zombie");
      credit(g, "zombie", 0, seat);
      g.moment = { k: "none" };
      if (yield* discardAbility(g, seat, "Zombie: discard 1 ability card")) { const id = drawnClass(g, seat); if (id) yield* gainClass(g, seat, id); }
      continue;
    }
    if (g.round) {
      g.moment = { k: "none" };
      for (const c of working(g, "hunter")) {
        if (c.owner !== seat) continue;
        const t = yield* pickPlayer(g, seat, "Hunter: choose any enemy as your target", enemies(g, seat), (s) => weakest(g, seat, s));
        if (t !== null) { used(g, c); aim(g, seat, t); }
      }
      yield* attack(g, seat);
    }
    break;
  }
  g.moment = { k: "none" };
  if (!decided(g)) yield* turnEnd(g, seat);
  g.moment = { k: "none" };
}

/* -------------------------------------------------------------------- game */

export function newGame(seed: number, names: string[], classMax = CLASS_LIMIT, handMax = HAND_LIMIT): Game {
  const g: Game = {
    rng: seed | 0, uid: 0, n: 0, phase: "setup", round: 0, turn: 0, starter: 0, classesOn: false, classMax, handMax,
    players: names.map((n, seat) => ({ seat, team: seat % 2, name: n, hp: 0, max: 0, classes: [], hand: [], front: [], target: null })),
    classDeck: [], classDiscard: [], abilityDeck: [], abilityDiscard: [], piles: [], starterRolls: [], roll: null, hit: null,
    moment: { k: "none" }, usedTurn: [], usedRound: [], fx: [], log: [], tally: names.map(() => ({ dealt: 0, roll: 0, kills: 0, taken: 0, healed: 0, cards: 0, uses: {}, luck: noLuck(), deeds: noDeeds() })), shown: null, winner: null,
  };
  g.classDeck = shuffle(g, CLASS_LIST.map((c) => c.id));
  g.abilityDeck = shuffle(g, ABILITY_LIST.flatMap((c) => c.copies.map((_, copy) => ({ uid: ++g.uid, id: c.id, copy }))));
  return g;
}

/**
 * Who chooses a pile when, counted clockwise from the starting player. By team that is A B B A B A: whoever chooses first has the best
 * cards, and with A B A B A B the starting team won 57% of the games.
 */
export const draftOrder = (g: Pick<Game, "starter">) => [0, 1, 3, 2, 5, 4].map((i) => (g.starter + i) % SEATS);
export function* play(g: Game): Gen {
  // The highest roll chooses a starting player; ties roll again.
  let top: number[] = g.players.map((p) => p.seat);
  while (top.length > 1) {
    const rolls = top.map(() => d6(g));
    g.starterRolls = g.players.map((p) => (top.includes(p.seat) ? rolls[top.indexOf(p.seat)] : 0));
    say(g, `Roll for starting player: ${top.map((s, i) => `${name(g, s)} ${rolls[i]}`).join(", ")}.`);
    top = top.filter((_, i) => rolls[i] === Math.max(...rolls));
    yield* beat(g, 2000);
  }
  const s = yield* pickPlayer(g, top[0], "You rolled highest. Choose a starting player", g.players.map((p) => p.seat), () => top[0]);
  g.starter = g.turn = s!;
  say(g, `${name(g, g.starter)} is the starting player.`);

  g.phase = "draft";
  g.piles = Array.from({ length: SEATS + 1 }, () => ({ cls: takeClass(g)!, ability: takeAbility(g)!, taken: null }));
  const order = g.players.map((_, i) => (g.starter + i) % SEATS);
  for (const seat of draftOrder(g)) {
    g.turn = seat;
    const open = g.piles.flatMap((x, i) => (x.taken === null ? [i] : []));
    const value = (i: number) => pileWorth(g.piles[i].cls, g.piles[i].ability.id) + fitPoints(g, g.piles[i].cls, seat);
    const [i] = yield* pick(g, seat, "Choose one pile", open.map((x) => ({ id: String(x), label: CLASSES[g.piles[x].cls].name, cls: g.piles[x].cls, ability: g.piles[x].ability.id })), () => [String([...open].sort((a, b) => value(b) - value(a))[0])]);
    const pile = g.piles[Number(i)];
    const p = g.players[seat];
    pile.taken = seat;
    p.hp = p.max = CLASSES[pile.cls].hp;
    p.classes.push({ ...newClass(g, pile.cls, seat), pending: true });
    p.hand.push(pile.ability);
    say(g, `${p.name} chooses ${CLASSES[pile.cls].name} and ${ABILITIES[pile.ability.id].name}.`);
    yield* beat(g, 700);
  }
  yield* beat(g, 1200);
  for (const x of g.piles) if (x.taken === null) { g.classDiscard.unshift(x.cls); g.abilityDiscard.unshift(x.ability); }
  g.phase = "play";

  for (g.round = 0; g.round < 200 && !decided(g); g.round++) {
    g.usedRound = [];
    g.turn = g.starter;
    g.roll = null;
    g.log.push({ n: ++g.n, text: `Round ${g.round}`, turn: true });
    if (g.round === 1) {
      say(g, "All classes are now enabled.");
      g.classesOn = true;
      for (const seat of order) for (const c of [...g.players[seat].classes]) if (c.pending) { delete c.pending; if (hasGainEffect(c.id)) yield* gained(g, c, true); }
    }
    yield* beat(g, 900);
    for (const seat of order) if (!decided(g)) yield* turn(g, seat);
    if (decided(g)) break;
    g.roll = null;
    for (const c of working(g, "fishkin")) if (yield* may(g, c, "Fishkin: deal 2 damage to all enemies?", () => true, true)) { used(g, c); for (const e of enemies(g, c.owner)) yield* deal(g, c.owner, e, 2, "Fishkin"); }
  }
  const [a, b] = wiped(g);
  g.winner = a === b ? "draw" : a ? 1 : 0;
  g.phase = "over";
  g.moment = { k: "none" };
  say(g, g.winner === "draw" ? "The game ends in a draw." : `${g.players.filter((p) => p.team === g.winner).map((p) => p.name).join(", ")} win!`);
}
/** Classes gained before round 1 only resolve their own "when this class is gained" then. */
const hasGainEffect = (id: string) => ["mage", "halfling", "psychic", "druid"].includes(id);

/** For the rule tests. */
export const internals = { deal, selfDamage, heal, revive, draw, attack, damage, turn, turnEnd, turnStart, playCard, gainClass, discardClass };
