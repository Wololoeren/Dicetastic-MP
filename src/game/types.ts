/** Everything in Game is plain data; the running rules live in the generator in engine.ts. */
import type { Luck } from "./luck";

export interface ClassInst {
  uid: number;
  id: string;
  owner: number;
  /** Turned upside down. One may be reactivated at the start of its owner's turn. */
  inactive: boolean;
  /** "This class gains a permanent +X to attack-score." */
  perm: number;
  /** Paladin's permanent +X to Healing. */
  permHeal: number;
  /** Wizard: saved for the next attack. */
  bank: number;
  /** Witch: 5's set aside in the attack roll that goes on. They go to `bank`, for the next one. */
  fives: number;
  /** Gained while all classes were disabled: its "when gained" waits for round 1. */
  pending?: boolean;
  /** A shared class: `of` is the card it is shared from, the rest is what ends the sharing. It also ends when that card is discarded. */
  shared?: { of: number; until: "discard" | "turn" | "card"; by: number };
}
export interface AbilityInst { uid: number; id: string; copy: number }
export interface Player {
  seat: number;
  team: number;
  name: string;
  hp: number;
  max: number;
  classes: ClassInst[];
  hand: AbilityInst[];
  /** Ability cards a Mystic put in front of this player. */
  front: AbilityInst[];
  /** Main target picked by an effect; null means the next enemy clockwise. */
  target: number | null;
}
export interface Die { v: number; held: boolean; hit: boolean }
export interface Roll {
  kind: "attack" | "damage";
  seat: number;
  dice: Die[];
  throws: number;
  /** Attack: sum of set-aside dice. Damage: worth of set-aside dice. */
  sum: number;
  /** Final attack-score, once every die is set aside. */
  score?: number;
  tn: number;
  /** Dice set aside in the whole damage roll. */
  count: number;
  perDie: number;
  times: number;
  rollovers: number;
  total?: number;
  warlock: boolean;
  cook: boolean;
}
export interface Hit { from: number | null; to: number; amount: number; base: number; extra: number; spill: boolean }
export type Moment =
  | { k: "none" }
  | { k: "free" }
  | { k: "throw"; kind: "attack" | "damage"; seat: number }
  | { k: "start"; seat: number }
  | { k: "score"; seat: number }
  | { k: "rolled"; seat: number }
  | { k: "hit" }
  | { k: "end"; seat: number };
export interface Fx { n: number; seat: number; kind: "hurt" | "heal" | "block" | "info"; text: string }
export interface LogLine { n: number; text: string; turn?: boolean; only?: number }
/** More of what one player did, for the titles at the end. */
export interface Deeds {
  /** Damage prevented, and how often that saved somebody else's life. */
  blocked: number; saves: number;
  /** Extra-damage added by the classes of this player. */
  extra: number;
  /** Self-inflicted damage taken. */
  self: number;
  /** Health given to others. */
  rescue: number;
  /** Others brought back to life, and own returns. */
  revived: number; back: number;
  /** Deaths, and the round of the last one. */
  deaths: number; out: number;
  /** Ability cards stolen, lost to thieves, and drawn. */
  stolen: number; robbed: number; drawn: number;
  /** Times damaged by somebody, and the most health lost at once. */
  hits: number; worst: number;
  /** The highest attack-score, how far the lowest was under 30, and how many were under, above and exactly 30. */
  best: number; miss: number; fails: number; good: number; exact: number;
  rollovers: number;
  /** Dice set aside in damage rolls. */
  dice: number;
  /** Spillover damage to enemies, and damage to the own team. */
  spill: number; friendly: number;
  /** Classes gained after the draft, and discarded. */
  gained: number; lost: number;
}
/** What one player did in this game. */
export interface Tally {
  /** Health taken from enemies, spillover-damage included. */
  dealt: number;
  /** The highest damage roll. */
  roll: number;
  kills: number;
  /** Health lost, self-inflicted damage included. */
  taken: number;
  healed: number;
  cards: number;
  /** How often each ability of a class did something, for every class this player had, and how often each ability card was played. */
  uses: Record<string, number[]>;
  luck: Luck;
  deeds: Deeds;
}
export interface Shown { n: number; seat: number; ability: string; copy: number; as?: number }
export interface Pile { cls: string; ability: AbilityInst; taken: number | null }
export interface Game {
  rng: number;
  force?: number[];
  uid: number;
  n: number;
  phase: "setup" | "draft" | "play" | "over";
  round: number;
  turn: number;
  starter: number;
  classesOn: boolean;
  /** The class-limit of this game, unless a card says otherwise. */
  classMax: number;
  /** The hand-limit of this game, unless a card says otherwise; 0 is unlimited. */
  handMax: number;
  players: Player[];
  classDeck: string[];
  classDiscard: string[];
  abilityDeck: AbilityInst[];
  abilityDiscard: AbilityInst[];
  piles: Pile[];
  starterRolls: number[];
  roll: Roll | null;
  hit: Hit | null;
  moment: Moment;
  usedTurn: string[];
  usedRound: string[];
  fx: Fx[];
  log: LogLine[];
  /** By seat. */
  tally: Tally[];
  shown: Shown | null;
  /** 0 or 1, or "draw". */
  winner: number | "draw" | null;
  /** Only in simulations: what was drawn unseen and what was played. */
  track?: { seat: number; id: string; how: "drawn" | "played" }[];
}

export interface Opt { id: string; label: string; seat?: number; cls?: string; ability?: string; die?: number; note?: string }
export interface Act { id: string; label: string; min: number; max: number; hint?: string; main?: boolean; seat?: number }
/** `as` lists who the card may be played as: normally only its holder, with Sergeant also the others. */
export interface Play { seat: number; uid: number; id: string; as: number[] }
export interface AskData {
  id: number;
  /** Windows that belong to one event share a clock. */
  group: number;
  seats: number[];
  kind: "pick" | "act" | "window";
  title: string;
  text?: string;
  options: Opt[];
  min: number;
  max: number;
  ordered?: boolean;
  acts: Act[];
  plays: Play[];
  /** Nothing is half resolved, so other players may play an ability card now. */
  safe: boolean;
  /** The damage which the chosen player will get, before their classes and those of the attacker change it. */
  harm?: { from: number; base: number };
  /** The class whose Active this is; its owner may have it answered by itself. */
  auto?: string;
}
export interface Ask extends AskData { bot: (seat: number) => Answer }
export interface Answer {
  seat: number;
  pick?: string[];
  act?: string;
  dice?: number[];
  play?: { uid: number; as?: number };
  order?: number[];
  pass?: boolean;
}
export type Step = { t: "beat"; ms: number; safe: boolean } | { t: "ask"; ask: Ask };
export type Gen<T = void> = Generator<Step, T, Answer | null>;
