/**
 * A title for everybody at the end of a game, from how they played.
 *
 * Every title measures one thing. `titles.json` says from which value it has rank 1, 2 and 3, by how often that happens in games
 * between bots (`npm run titles`). That makes titles comparable: whoever stands out most in anything gets that title, then the
 * next, until everybody has one. Nobody gets the same title as somebody else. The fourth number is a head start for titles which
 * would otherwise always lose to another one that comes with it, or the opposite for those that would be in every game.
 */
import { CLASSES } from "@/game/cards";
import { estimate } from "@/game/luck";
import type { Game, Tally } from "@/game/types";
import { COMBOS, COUNTERS } from "./pair-titles";
import { usesOf } from "./story";
import RANKS from "./titles.json";

/** What a finished game has to tell. The view of a player and the game itself both fit. */
export interface Ended { players: { seat: number; name: string; team: number; hp: number; max: number; classes: { shared?: unknown }[]; cards: number }[]; tally: Tally[]; round: number; winner: Game["winner"] }
interface Facts { p: Ended["players"][number]; t: Tally; d: Tally["deeds"]; g: Ended; won: boolean; lost: boolean; alive: boolean; mates: Ended["players"]; luck: ReturnType<typeof estimate> }
export interface Title {
  id: string;
  name: string;
  /** `{p}` is the player, `{n}` the number; `{a|b|c}` differs by rank. */
  quote: string;
  /** What the number is, for one and for more. Without it no number is shown. */
  unit?: [string, string];
  value: (f: Facts) => number;
  /** Instead of the number with its unit. */
  why?: (f: Facts) => string;
}
export interface Award { seat: number; title: Title; rank: 1 | 2 | 3; quote: string; why: string }

const times: [string, string] = ["time", "times"];
const of = (one: string, more = `${one}s`): [string, string] => [one, more];

/** For using the abilities of one class. */
const BY_CLASS: Record<string, [name: string, quote: string]> = {
  mage: ["Archmage", "{p} {bent some magic|bent a lot of magic|tore reality open} to make every blow hurt more."],
  rogue: ["Shadow blade", "{p} was {a|a very|a terrifyingly} sneaky knife in somebody else's fight."],
  barbarian: ["Berserk fury", "{p} {got a little angry|got really angry|was pure, unfiltered rage}."],
  paladin: ["Holy light", "{p} was {a light|a bright light|the blinding light} in dark times."],
  "death-knight": ["Vengeance", "{p} {hit back|always hit back|made everybody regret every single punch}."],
  vampire: ["Blood drinker", "{p} had {a sip|a good meal|an all-you-can-drink buffet}. It wasn't wine."],
  shaman: ["Spirit talker", "The spirits {whispered to|talked to|would not shut up around} {p}."],
  thief: ["Master thief", "{p} was {a handy|a very skilled|a legendary} thief. Check your pockets."],
  bard: ["Rock star", "{p} played {a nice tune|a great concert|a sold-out world tour}."],
  demon: ["Hell on earth", "{p} was {bad|terrible|apocalyptic} news for everybody standing nearby."],
  priest: ["High priest", "{p}'s prayers were {heard|answered|answered by express delivery}."],
  monk: ["Inner peace", "{p} found {calm|harmony|full enlightenment} in rolling 1's."],
  "beast-master": ["Leader of the pack", "{p} had {a loyal pet|a whole pack|an entire zoo} on call."],
  cleric: ["Miracle worker", "{p} worked {a small miracle|real miracles|miracles before breakfast}."],
  warlock: ["Dark bargain", "{p} {signed a contract|signed many contracts|sold their soul, twice} for better dice."],
  druid: ["One with nature", "{p} was {friends|best friends|one} with nature."],
  warrior: ["Front line", "{p} {stood in front|always stood in front|was a one-person front line} when it mattered."],
  "demon-hunter": ["Hunter of demons", "{p} {met|chased|became} the demons."],
  hunter: ["Hunter", "{p} was {a skilled|a very skilled|an extremely skilled} hunter."],
  mystic: ["Fortune teller", "{p} left {a gift|plenty of gifts|a trail of mysterious gifts} in the mist."],
  psychic: ["Mind reader", "{p} {had a feeling|saw it coming|knew you were going to read this}."],
  ghost: ["Untouchable", "{p} {felt a breeze|barely noticed the attacks|walked straight through the attacks}."],
  zombie: ["Undead", "{p} {got up again|kept getting up|simply did not accept being dead}."],
  orc: ["Orc rage", "{p} was {tough|very tough|far too stubborn} to go down."],
  human: ["Only human", "{p} proved that {being human helps|humans hit hard|humanity is a superpower}."],
  gnome: ["Matching set", "{p} rolled {a matching set|matching sets|so many matching sets that somebody should check the dice}."],
  tinker: ["Inventor", "{p} {built something|kept building things|had a workshop full of tricks}."],
  fishkin: ["Terror of the deep", "{p} made {a splash|big waves|a tidal wave} at the end of the round."],
  ooze: ["Sticky situation", "{p} was {a bit sticky|really sticky|everywhere, and it won't wash out}."],
  enchanter: ["Enchanting", "{p} {shared a spell|shared spell after spell|turned the team into a magic show}."],
  mentor: ["Wise teacher", "{p} {taught a lesson|taught many lessons|deserves a university}."],
  necromancer: ["Pain collector", "{p} found {some|a lot of|endless} use for the pain of friends."],
  evoker: ["Painfully inspired", "{p} {learned from pain|learned a lot from pain|has a doctorate in pain}."],
  dwarf: ["Rock solid", "{p} was {solid|solid as a rock|an actual mountain}."],
  werewolf: ["Shapeshifter", "{p} {changed|kept changing|never looked the same twice}. It was the full moon."],
  goblin: ["Troublemaker", "{p} caused {some trouble|a lot of trouble|nothing but trouble}."],
  elf: ["Elven grace", "{p} was {graceful|very graceful|unbearably graceful} under pressure."],
  dragon: ["Dragon's breath", "{p} {warmed the room|set the room on fire|left nothing but ashes}."],
  berserker: ["Battle frenzy", "Every death made {p} {angrier|much angrier|unstoppable}."],
  halfling: ["Second breakfast", "{p} went for {another|yet another|a truly heroic number of} helping of cards."],
  angel: ["Heaven sent", "{p} had {a halo|wings and a halo|a direct line upstairs}."],
  devil: ["Devil's advocate", "The worse it got, the {better|much better|more frightening} {p} became."],
  emo: ["Nobody understands", "{p} {sighed|sighed deeply|sighed so hard that the enemies missed}."],
  medusa: ["Stone cold", "{p} had {a hard|a petrifying|the most petrifying} look."],
  imp: ["Mischief maker", "{p} {pinched somebody|pinched everybody|could not stop pinching everybody}."],
  monster: ["Under your bed", "{p} was {scary|very scary|the reason for the night light}."],
  ranger: ["Stairway to heaven", "{p} {climbed the stairs|took the stairs again and again|built a staircase to the moon}."],
  "shield-master": ["Wall of shields", "{p} hid behind {a shield|many shields|a fortress of shields}."],
  pirate: ["Captain", "{p} {plundered a little|plundered a lot|ruled the seven seas}. Arrr."],
  wizard: ["Grand wizard of dice", "{p} {prepared|prepared well|had this planned for years}. It was all in the book."],
  witch: ["Witch's brew", "{p} stirred {a small|a bubbling|an overflowing} cauldron of 5's."],
  joker: ["Class clown", "{p} {told a joke|told all the jokes|is the only one laughing}."],
  general: ["Commander", "{p} {gave orders|led the troops|commanded like a legend}."],
  sergeant: ["Drill instructor", "{p} {shouted|shouted a lot|is still shouting}. Drop and give me six!"],
  cook: ["Master chef", "{p} {flipped a pancake|flipped a stack of pancakes|deserves three stars for flipping}."],
};
/** For playing one ability card more than once. */
const BY_CARD: Record<string, [name: string, quote: string]> = {
  shield: ["Shield bearer", "{p} {raised a shield|raised shield after shield|was a shield with legs}."],
  heal: ["First aid", "{p} {carried bandages|carried a first-aid kit|ran a small hospital}."],
  backstab: ["Backstabber", "Never {trust|turn your back on|be in the same room as} {p}."],
  dagger: ["Knife collector", "{p} brought {a dagger|daggers|an entire cutlery drawer}."],
  "critical-hit": ["Critical thinker", "{p} hit {where it hurts|exactly where it hurts|so hard that the maths gave up}."],
  curse: ["Cursed", "{p} {muttered a curse|cursed a lot|swears like a sailor}."],
  bless: ["Blessed", "{p} was {blessed|very blessed|blessed beyond reason}."],
  luck: ["Do-over", "{p} asked for {a second|a third|just one more} chance. And got it."],
  stealth: ["Now you see me", "{p} {hid somebody|hid somebody again|made the whole team vanish}."],
  scope: ["Sniper", "{p} had {somebody|everybody|the entire tavern} in the crosshairs."],
  demote: ["You're fired!", "{p} {fired somebody|fired several people|is the worst boss ever}."],
  "level-up": ["Level 99", "{p} {levelled up|kept levelling up|reached the final level}."],
};

const LUCK = (key: "attack" | "damage" | "total", good: boolean) => ({ luck, t }: Facts) => {
  const rolls = key === "damage" ? t.luck.damages[0] + t.luck.damages[1] : t.luck.attacks, x = luck[key];
  return x === null || rolls < 3 ? 0 : Math.max(0, Math.round((good ? x : 1 - x) * 100) - 50);
};
/** How often the abilities of a class, or only one of them (`class.1`), did something for this player. */
const usesBy = (t: Tally, key: string) => {
  const [id, k] = key.split(".");
  return k ? t.uses[id]?.[Number(k)] ?? 0 : t.uses[id] ? usesOf({ ...t, uses: { [id]: t.uses[id] } })[0].total : 0;
};
const most = (g: Ended, among: Ended["players"], key: string) => among.map((p) => ({ p, n: usesBy(g.tally[p.seat], key) })).sort((a, b) => b.n - a.n)[0];
const classOf = (key: string) => CLASSES[key.split(".")[0]].name;
/** Two classes that met: `mine` on this player, `other` on one of `among`. As strong as the one that did the least. */
function met({ t, g, p }: Facts, mine: string, other: string, among: Ended["players"]) {
  const n = usesBy(t, mine), x = most(g, among, other);
  return { n: Math.min(n, x.n), why: `${classOf(mine)} ×${n}, ${x.p === p ? "" : `${x.p.name}’s `}${classOf(other)} ×${x.n}` };
}
/** A combo counts from either side, so both allies could get the title. */
const combined = (f: Facts, a: string, b: string) => {
  const us = [f.p, ...f.mates], x = met(f, a, b, us), y = met(f, b, a, us);
  return x.n >= y.n ? x : y;
};
const foes = ({ g, p }: Facts) => g.players.filter((q) => q.team !== p.team);
const PAIRS: Title[] = [
  ...COMBOS.map(([a, b, name, quote]): Title => ({ id: `${a}+${b}`, name, quote, value: (f) => combined(f, a, b).n, why: (f) => combined(f, a, b).why })),
  ...COUNTERS.flatMap(([a, b, up, down]): Title[] => [
    { id: `${a}>${b}`, name: up[0], quote: up[1], value: (f) => met(f, a, b, foes(f)).n, why: (f) => met(f, a, b, foes(f)).why },
    { id: `${b}<${a}`, name: down[0], quote: down[1], value: (f) => met(f, b, a, foes(f)).n, why: (f) => met(f, b, a, foes(f)).why },
  ]),
];
/** What a player was worth to the team. Only used to compare. */
export const worthOf = (t: Tally) => t.dealt + t.healed + t.deeds.blocked + 5 * (t.kills + t.deeds.saves + t.deeds.revived);

export const MVP: Title = { id: "mvp", name: "MVP", quote: "{p} {was the most valuable player|carried this game|won this almost single-handedly}.", value: ({ t }) => worthOf(t) };
export const TITLES: Title[] = [
  // Attacking
  { id: "dealt", name: "Heavy hitter", quote: "{p} hit {hard|very hard|like a meteor}.", unit: of("damage", "damage"), value: ({ t }) => t.dealt },
  { id: "carry", name: "One-person army", quote: "{p} did {most of|nearly all|absolutely all} the fighting for the team.", unit: ["% of the team's damage", "% of the team's damage"], value: ({ t, g, mates }) => { const all = t.dealt + mates.reduce((n, m) => n + g.tally[m.seat].dealt, 0); return all < 30 ? 0 : Math.max(0, Math.round((100 * t.dealt) / all) - 33) && Math.round((100 * t.dealt) / all); } },
  { id: "roll", name: "Big bang", quote: "{p} rolled {thunder|an earthquake|the end of the world}.", unit: of("damage in one roll", "damage in one roll"), value: ({ t }) => t.roll },
  { id: "kills", name: "Executioner", quote: "{p} {finished the job|finished job after job|left nobody to tell the tale}.", unit: of("kill"), value: ({ t }) => t.kills },
  { id: "extra", name: "Force multiplier", quote: "{p} {added a little extra|added a lot extra|doesn't know the word enough}.", unit: of("extra-damage", "extra-damage"), value: ({ d }) => d.extra },
  { id: "spill", name: "Collateral damage", quote: "{p} {spilled a little|spilled a lot|hit people who weren't even in this fight}.", unit: of("spillover-damage", "spillover-damage"), value: ({ d }) => d.spill },
  { id: "best", name: "Sharpshooter", quote: "{p} had {a good|a brilliant|an impossible} attack roll.", unit: of("as the best attack-score", "as the best attack-score"), value: ({ d }) => Math.max(0, d.best - 30) && d.best },
  { id: "good", name: "Never misses", quote: "{p} {rarely missed|almost never missed|forgot how to miss}.", unit: of("successful attack"), value: ({ d }) => (d.fails > d.good / 3 ? 0 : d.good) },
  { id: "rollovers", name: "On a roll", quote: "{p} was {on a roll|really on a roll|impossible to stop rolling}.", unit: of("rollover"), value: ({ d }) => d.rollovers },
  { id: "dice", name: "Dice hoarder", quote: "{p} {collected dice|collected a lot of dice|now owns all of the dice}.", unit: of("die in damage rolls", "dice in damage rolls"), value: ({ d }) => d.dice },
  // Protecting
  { id: "blocked", name: "Team protector", quote: "{p} was the {team protector|great team protector|unbreakable wall of the team}.", unit: of("damage prevented", "damage prevented"), value: ({ d }) => d.blocked },
  { id: "saves", name: "Guardian angel", quote: "{p} {saved a friend's life|kept saving lives|did not let anybody die today}.", unit: of("life saved", "lives saved"), value: ({ d }) => d.saves },
  { id: "rescue", name: "Field medic", quote: "{p} {patched up a friend|kept the team on its feet|was a walking hospital}.", unit: of("health given to others", "health given to others"), value: ({ d }) => d.rescue },
  { id: "selfcare", name: "Self-care", quote: "{p} {looked after number one|took very good care of number one|spent the battle in a spa}.", unit: of("health healed on themselves", "health healed on themselves"), value: ({ t, d }) => t.healed - d.rescue },
  { id: "revived", name: "Life giver", quote: "{p} {brought back a friend|kept bringing friends back|put the undertaker out of business}.", unit: of("player revived", "players revived"), value: ({ d }) => d.revived },
  // Suffering
  { id: "taken", name: "Punching bag", quote: "{p} took {a beating|a terrible beating|everything anybody could throw}.", unit: of("damage taken", "damage taken"), value: ({ t }) => t.taken },
  { id: "hits", name: "Target practice", quote: "{p} was {everybody's target|everybody's favourite target|basically a dartboard}.", unit: of("hit"), value: ({ d }) => d.hits },
  { id: "worst", name: "That must have hurt", quote: "{p} took {one nasty blow|one enormous blow|a blow that was felt in the next village}.", unit: of("health lost at once", "health lost at once"), value: ({ d }) => d.worst },
  { id: "tough", name: "Hard to kill", quote: "{p} {took a beating and stood|should have been dead by now|cannot be killed by normal means}.", unit: of("% of the starting health lost, and still alive", "% of the starting health lost, and still alive"), value: ({ p, t, alive, d }) => (alive && !d.deaths && t.taken > p.max ? Math.round((100 * t.taken) / p.max) : 0) },
  { id: "deaths", name: "Frequent flyer", quote: "{p} {visited the afterlife|visited the afterlife more than once|has a loyalty card for the afterlife}.", unit: of("death"), value: ({ d }) => (d.deaths > 1 ? d.deaths : 0) },
  { id: "back", name: "Not dead yet", quote: "{p} {came back|came back again|refused to stay dead}.", unit: of("return from the dead", "returns from the dead"), value: ({ d }) => d.back },
  { id: "self", name: "Own worst enemy", quote: "{p} {tripped|kept tripping|needed no enemies at all}.", unit: of("self-inflicted damage", "self-inflicted damage"), value: ({ d }) => d.self },
  { id: "out", name: "Best seat in the house", quote: "{p} watched the {end|second half|whole thing} from the graveyard.", unit: of("round spent dead", "rounds spent dead"), value: ({ g, d, alive }) => (alive ? 0 : g.round - d.out) },
  { id: "friendly", name: "Friendly fire", quote: "With friends like {p}, {be careful|you need armour|who needs enemies}.", unit: of("damage to the own team", "damage to the own team"), value: ({ d }) => d.friendly },
  // Attack rolls that went wrong
  { id: "miss", name: "Butterfingers", quote: "{p} {dropped the dice|dropped all of the dice|threw the dice at their own foot}.", unit: of("under 30 with one attack-score", "under 30 with one attack-score"), value: ({ d }) => d.miss },
  { id: "fails", name: "Swing and a miss", quote: "{p} {missed|missed a lot|was mostly fighting the air}.", unit: of("failed attack"), value: ({ d }) => d.fails },
  { id: "exact", name: "So close", quote: "{p} was {this close|so very close|cursed to always be one short}.", unit: of("attack-score of exactly 30", "attack-scores of exactly 30"), value: ({ d }) => d.exact },
  // Luck
  { id: "lucky", name: "Child of fortune", quote: "{p} was {lucky|very lucky|suspiciously lucky}.", value: LUCK("total", true) },
  { id: "unlucky", name: "Black cat", quote: "{p} was {unlucky|very unlucky|extremely unlucky}.", value: LUCK("total", false) },
  { id: "luckyAttack", name: "Loaded dice", quote: "{p}'s attack rolls were {lucky|very lucky|worth an investigation}.", value: LUCK("attack", true) },
  { id: "unluckyAttack", name: "Wrong side of bed", quote: "{p}'s attack rolls were {unlucky|painful to watch|a tragedy in many acts}.", value: LUCK("attack", false) },
  { id: "luckyDamage", name: "Golden touch", quote: "{p}'s damage rolls were {lucky|very lucky|pure gold}.", value: LUCK("damage", true) },
  { id: "unluckyDamage", name: "Wet noodle", quote: "{p} {tickled the enemy|barely tickled the enemy|hit like a wet noodle}. Blame the dice.", value: LUCK("damage", false) },
  // Cards and classes
  { id: "cards", name: "Card master", quote: "{p} showed {remarkable|extraordinary|supernatural} abilities.", unit: of("ability card played", "ability cards played"), value: ({ t }) => t.cards },
  { id: "drawn", name: "Bookworm", quote: "{p} {kept drawing cards|drew card after card|read the entire library}.", unit: of("card drawn", "cards drawn"), value: ({ d }) => d.drawn },
  { id: "stolen", name: "Pickpocket", quote: "{p} {borrowed a card|borrowed many cards|cleaned everybody out}.", unit: of("card stolen", "cards stolen"), value: ({ d }) => d.stolen },
  { id: "robbed", name: "Easy pickings", quote: "{p} should {watch those pockets|really watch those pockets|just hand over the wallet}.", unit: of("card lost to thieves", "cards lost to thieves"), value: ({ d }) => d.robbed },
  { id: "saving", name: "Saving it for later", quote: "{p} was {saving the best for last|still waiting for the right moment|never going to play those cards}.", unit: of("card left in hand", "cards left in hand"), value: ({ p }) => p.cards },
  { id: "purist", name: "No tricks needed", quote: "{p} {hardly needed cards|fought without any tricks|thinks that cards are for cowards}.", unit: of("round without playing an ability card", "rounds without playing an ability card"), value: ({ t, g, d, alive }) => (t.cards ? 0 : alive ? g.round : d.out) },
  { id: "gained", name: "Jack of all trades", quote: "{p} tried {a few|many|all of the} jobs.", unit: of("class gained", "classes gained"), value: ({ d }) => d.gained },
  { id: "lostClasses", name: "Short attention span", quote: "{p} {got bored|got bored quickly|never finished anything}.", unit: of("class discarded", "classes discarded"), value: ({ d }) => d.lost },
  { id: "wardrobe", name: "Many hats", quote: "{p} wore {many hats|too many hats|every hat in the shop} at once.", unit: of("class at the end", "classes at the end"), value: ({ p }) => (p.classes.length > 2 ? p.classes.length : 0) },
  { id: "sharing", name: "Sharing is caring", quote: "{p} {borrowed a friend's class|borrowed from every friend|has nothing of their own}.", unit: of("shared class at the end", "shared classes at the end"), value: ({ p }) => p.classes.filter((c) => c.shared).length },
  { id: "combo", name: "Combo machine", quote: "{p} was {a combo machine|a well-oiled combo machine|too complicated to explain}.", unit: of("ability used", "abilities used"), value: ({ t }) => usesOf(t).reduce((n, u) => n + (u.abilities ? u.total : 0), 0) },
  // How it ended
  { id: "last", name: "Last one standing", quote: "{p} {was the last one standing|stood alone and won|won with everybody else in the grave}.", unit: of("health left", "health left"), value: ({ p, won, alive, mates }) => (won && alive && mates.every((m) => m.hp <= 0) ? p.hp : 0) },
  { id: "hair", name: "By a hair", quote: "{p} survived by {a whisker|a hair|half a hair}.", value: ({ p, won, alive }) => (won && alive ? Math.max(0, 8 - p.hp) : 0) },
  { id: "scratch", name: "Barely a scratch", quote: "{p} {left in good health|barely had a scratch|did not even get dirty}.", unit: of("% health left", "% health left"), value: ({ p, won }) => (won && p.hp >= p.max / 2 ? Math.round((100 * p.hp) / p.max) : 0) },
  { id: "valiant", name: "Valiant effort", quote: "{p} deserved {better|much better|a statue, not a defeat}.", unit: of("damage in a lost game", "damage in a lost game"), value: ({ t, lost }) => (lost ? t.dealt : 0) },
  { id: "peace", name: "Pacifist", quote: "{p} {didn't want to hurt anybody|came in peace|brought flowers to a dice fight}.", unit: of("round without dealing damage", "rounds without dealing damage"), value: ({ t, g, d, alive }) => (t.dealt ? 0 : alive ? g.round : d.out) },
  { id: "allround", name: "Swiss army knife", quote: "{p} could do {a bit of everything|everything|everything at once}: hit, heal and protect.", value: ({ t, d }) => Math.min(t.dealt, t.healed, d.blocked) },
  // One for every class, and for some ability cards.
  ...Object.entries(BY_CLASS).map(([id, [name, quote]]): Title => ({ id, name, quote, unit: [`${CLASSES[id].name} ability used`, `${CLASSES[id].name} abilities used`], value: ({ t }) => usesBy(t, id) })),
  ...Object.entries(BY_CARD).map(([id, [name, quote]]): Title => ({ id, name, quote, unit: times, value: ({ t }) => t.uses[id]?.[0] ?? 0 })),
  ...PAIRS,
];

const numbers = (id: string) => (RANKS as Record<string, number[]>)[id] ?? [2, 4, 7, 0];
/** 0 to 4: below 1 is ordinary, from 1, 2 and 3 on it is rank 1, 2 and 3. Every step is about as rare for one title as for another. */
export function fitOf(id: string, value: number): number {
  const [a, b, c] = numbers(id);
  if (value <= 0) return 0;
  if (value < a) return value / a;
  if (value < b) return 1 + (value - a) / (b - a);
  if (value < c) return 2 + (value - b) / (c - b);
  return 4 - c / value;
}
/** Who has the highest score gets the title. */
export const scoreOf = (fit: number, start: number) => fit + start * Math.min(1, fit);
export function factsOf(g: Ended): Facts[] {
  return g.players.map((p) => {
    const t = g.tally[p.seat];
    return { p, t, d: t.deeds, g, won: g.winner === p.team, lost: g.winner === 1 - p.team, alive: p.hp > 0, mates: g.players.filter((q) => q.team === p.team && q !== p), luck: estimate(t.luck) };
  });
}
function award(f: Facts, title: Title, value: number): Award {
  const rank = Math.min(3, Math.max(1, Math.floor(fitOf(title.id, value)))) as Award["rank"];
  const quote = title.quote.replace(/\{([^{}]*\|[^{}]*)\}/g, (_, all: string) => all.split("|")[rank - 1]).replaceAll("{p}", f.p.name);
  const unit = title.unit?.[value === 1 ? 0 : 1];
  return { seat: f.p.seat, title, rank, quote, why: title.why ? title.why(f) : unit ? `${value}${unit.startsWith("%") ? "" : " "}${unit}` : "" };
}
/** One title for every player, by seat. */
export function titles(g: Ended): Award[] {
  const facts = factsOf(g), out: Award[] = [];
  // The winning team always has an MVP.
  const best = facts.filter((f) => f.won).sort((a, b) => MVP.value(b) - MVP.value(a))[0];
  if (best) out.push(award(best, MVP, MVP.value(best)));
  const all = facts.filter((f) => f !== best).flatMap((f) => TITLES.map((title) => { const value = title.value(f); return { f, title, value, score: scoreOf(fitOf(title.id, value), numbers(title.id)[3]) }; })).sort((a, b) => b.score - a.score);
  for (const x of all) if (!out.some((o) => o.seat === x.f.p.seat || o.title === x.title)) out.push(award(x.f, x.title, x.value));
  return out.sort((a, b) => a.seat - b.seat);
}
