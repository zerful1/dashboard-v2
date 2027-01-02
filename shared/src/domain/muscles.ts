import { daysBetweenISO, shiftISO } from "./date";
import { emptyDaysOff, type OffSpan } from "./timeOff";

/** The muscles the map can show. Saved corrections name these, so an id is never reused or renamed. */
export const MUSCLES = [
  "chest", "front-delts", "side-delts", "rear-delts", "biceps", "triceps", "forearms",
  "traps", "upper-back", "lats", "lower-back", "abs", "obliques",
  "glutes", "quads", "hamstrings", "adductors", "abductors", "calves",
] as const;

export type Muscle = (typeof MUSCLES)[number];

/** Each muscle in the words a lifter would use. */
export const MUSCLE_NAMES: Record<Muscle, string> = {
  chest: "Chest",
  "front-delts": "Front shoulder",
  "side-delts": "Side shoulder",
  "rear-delts": "Rear shoulder",
  biceps: "Biceps",
  triceps: "Triceps",
  forearms: "Forearms",
  traps: "Traps",
  "upper-back": "Upper back",
  lats: "Lats",
  "lower-back": "Lower back",
  abs: "Abs",
  obliques: "Obliques",
  glutes: "Glutes",
  quads: "Quads",
  hamstrings: "Hamstrings",
  adductors: "Inner thigh",
  abductors: "Outer hip",
  calves: "Calves",
};

/** What an exercise works: a set counts whole for each of `main` and half for each of `also`. */
export interface Worked {
  main: Muscle[];
  also: Muscle[];
}

/** The user's own answer for an exercise, in place of the app's guess. Both empty keeps it off the map. */
export interface ExerciseMuscles extends Worked {
  exercise_name: string;
}

/** How many sets of one exercise a day holds. */
export interface SetCount {
  date: string;
  exercise_name: string;
  sets: number;
}

/** GET /api/workouts/set-counts: each day's sets since a date, and the first day the user ever logged one. */
export interface SetCounts {
  first: string | null;
  days: SetCount[];
}

const works = (main: string, also = ""): Worked => ({
  main: main.split(" ").filter(Boolean) as Muscle[],
  also: also.split(" ").filter(Boolean) as Muscle[],
});

/** What makes a name a lift, whatever cardio or swing stands beside it: "long walking lunges", "kipping swing pull up". */
const LIFT = String.raw`\b(curls?|extensions?|pull ?(downs?|overs?|aparts?|ups?|throughs?)|chin ?ups?|(push|press) ?downs?|face ?pulls?|pec ?decks?|cable cross ?overs?|preachers?|fl[yi]e?s?|press(es)?|rows?|raises?|shrugs?|squats?|lunges?|rdls?|dead ?lifts?|good ?mornings?|thrusts?|bridges?|kick ?backs?|(push|step) ?ups?|dips?|(skull ?)?crushers?|crunch(es)?|sit ?ups?|hyper ?extensions?|hanging)\b`;
const unlessLift = (rule: RegExp) => new RegExp(`^(?!.*${LIFT}).*(${rule.source})`);

/** A stretch, unless the next word makes it a way of lifting: "stretch position curl", "fly stretch partials". */
const STRETCH = String.raw`\bstretch(es|ing)?\b(?! (position|partials?|focus(ed)?|bias(ed)?|mediated)\b)`;

/** Cardio's own words, and words that only go with them. A name of nothing else is cardio, but "rowing" alone may be a row. */
const CARDIO = String.raw`cardio|hiit|liss|warm ?ups?|walk(s|ing)?|runs?|jogs?|sprints?|intervals?|hik(es?|ing)|bikes?|rides?|stairs|steps|rowers?|(row|ski|bike)?erg(s|ometers?)?( rows)?|(shadow|kick)?boxing|yoga|pilates|spin(ning)?`;
const WITH_CARDIO = String.raw`\d\w*|k|kms?|m|miles?|min(ute)?s?|sec(ond)?s?|zone|concept|c2|incline|hill|stair|trail|brisk|outdoor|indoor|power|easy|long|short|fast|slow|light|steady|state|recovery|dynamic|general|shadow|kick|ski|row(ing)?|machine|flow|sessions?|workouts?|class(es)?|circuits?|training`;
/** A distance or a time, "5x500m" too. A comma or a point is a space by now, so "2,000 m" is "2 000 m". Under 10 seconds is how slow a lift is. */
const AMOUNT = String.raw`(\d+ (x )?)?(\d+x)?(\d+ ?(k|k?m|met(er|re)s?|miles?|min(ute)?s?)|\d\d+ ?s(ec(ond)?s?)?)`;

/**
 * What a name says it works. The first match wins, so a particular name stands above the general word inside it:
 * "leg curl" above "curl", "lat raise" above "lat". Null is for a name that could be two things: better asked about than guessed.
 */
const RULES: [RegExp, Worked | null][] = [
  // Nothing on the map. A stretch isn't a set for what it stretches, nor for the lift it borrows its position from.
  [new RegExp(String.raw`\b(lunges?|squats?|hanging( \w+)?|(press|push) ?ups?|(back|wrist) extensions?|leg raises?) ${STRETCH}`), works("")],
  [unlessLift(new RegExp(STRETCH)), works("")],
  [/\b(foam roll\w*|mobility|thoracic|t ?spine|cat (cows?|camels?)|thread the needle|forward (folds?|bends?)|dislocat(es?|ions?)|sun salutations?|tai chi)\b|\bposes?$|\bdownward (facing )?dogs?\b(?!.*\bpush ?ups?\b)/, works("")],
  [/^neck$|^(?!.*\bbehind\b).*\bneck (\w+ )?(curls?|extensions?|flexions?|harness|bridges?|raises?|rotations?|resistance|exercises?|bends?|tilts?|holds?|machines?)\b|\bhip flex(ors?|ions?)\b|\btib(ialis)?( anterior)? raises?\b|\btibialis\b|^shins?$|\bshin (raises?|curls?|extensions?|flexions?)\b|^(?!.*\bcal(f|ves)\b).*\bdorsi ?flexions?\b|\binternal (\w+ )?rotations?\b/, works("")],
  // After any other lift it may be that lift held long, or a stretch named after it. Nobody stretches in a curl.
  [new RegExp(`^(?!.*\\bcurls?\\b).*${STRETCH}(?!.*${LIFT})`), null],
  // The machine, or a first light set of the lift.
  [/^(warm ?ups? row|row warm ?ups?)$/, null],
  // Cardio, or an "incline walk" would count as an incline press.
  [unlessLift(/\b(treadmills?|(incline|hill|brisk|outdoor|indoor|power|easy|long) (walk|run|jog|sprint)\w*|stairs? ?(masters?|machines?|steppers?|climb(s|ers?|ing)?)|steppers?|step ?(mills?|machines?)|jacobs? ladders?|(versa|vertical) ?climbers?|ellipticals?|(arc|cross) ?trainers?|(air|assault|exercise|fan|recumbent|spin|stationary|upright) bikes?|airdynes?|rowing machines?|ski ?ergs?|cycling|jogging|running|swimming|skipping|jump ropes?|rope jumping)\b/), works("")],
  [new RegExp(`^(?=.*\\b(${CARDIO})\\b)((${CARDIO}|${WITH_CARDIO})( |$))+$`), works("")],
  // A row with a distance or a time is the rowing machine's: "2k row", "rowing 20 min".
  [new RegExp(`^(${AMOUNT} row(s|ing)?|row(s|ing)? ${AMOUNT})$`), works("")],
  // Moving about before or after. A one-arm swing is the kettlebell's, and a "hip circle glute bridge" is done in a band of that name.
  [unlessLift(/\b(cool ?downs?|jumping jacks?|high knees|knee hugs?|butt kick(s|ers?)|(arm|shoulder|hip|ankle|wrist|leg) circles?$|(leg|hip) swings?)\b/), works("")],
  [/^(?!.*\b(single|one|1|two|2|double|alternat\w+|(kettle|dumb) ?bells?)\b).*\barm swings?\b/, works("")],

  // Leaning over, a shrug pulls the shoulder blades together as a row does. Standing up, it only lifts them.
  [/\bkelsos?\b|\b(incline|bent ?over|chest supported|prone|seal) (\w+ )*shrugs?\b/, works("traps upper-back")],
  [/\bshrugs?\b/, works("traps")],
  // The "trap 3" is the lower part of it, in the middle of the back.
  [/\b(trap (3|three)|lower traps?|traps?) raises?\b/, works("upper-back", "traps")],
  [/\b(external (\w+ )?rotations?|cuban)\b/, works("rear-delts")],
  [/\bcopenhagens?\b/, works("adductors", "obliques")],
  [/\b(russians?(?!.*\b(swings?|squats?|curls?|dead ?lifts?|dips?|(push|step) ?ups?)\b)|wood ?chop\w*|side bends?|obliques?|side (planks?|bridges?|crunch(es)?)|(torso|trunk|cable|landmine|seated|plate) (twists?|rotations?)|rotary torso|landmine 180s?|pallof|windmills?|windshield wipers?)\b/, works("obliques", "abs")],
  [/\bsuitcase (carr(y|ies)|walks?|holds?)\b/, works("obliques", "forearms traps")],
  [/\b(crunch(es)?|sit ?ups?|planks?|abs?|abdominals?|roll ?outs?|hollow|dead ?bugs?|cores?|curl ?ups?|heel (taps?|touch(es|ers?)?)|jack ?kni(fe|ves)|fall ?outs?|candle ?sticks?)\b/, works("abs", "obliques")],
  [/\b(ball )?slams?\b|\bsledge ?hammers?\b/, works("abs", "lats obliques")],
  [/\b(turkish|get ?ups?)\b/, works("abs front-delts", "glutes")],
  [/\bbear (crawls?|holds?|walks?)\b/, works("abs", "front-delts")],
  [/\bbird ?dogs?\b/, works("lower-back", "glutes abs")],

  // Legs and hips
  [/\bjumps?\b(?! ropes?\b)/, works("quads glutes", "calves")],
  [/\b(ad+uct(ion|or)s?|inner thighs?)\b/, works("adductors")],
  [/\b(ab+d?uct(ion|or)s?|outer thighs?|clam ?shells?|fire hydrants?|(monster|crab|lateral|banded|band) walks?|side (lying )?leg (lifts?|raises?))\b/, works("abductors", "glutes")],
  [/\b(cal(f|ves?|fs)|soleus|toe (press(es)?|raises?)|(heel|donkey) raises?)\b/, works("calves")],
  [/\breverse nordics?\b/, works("quads")],
  [/\b(nordics?|(leg|knee|hams?|hamstrings?|hamm(y|ies)) curls?|ham(string)? raises?|glute ham|ghr|ghd raises?|(slid(er|ing)|(swiss|stability|exercise) ball) curls?)\b/, works("hamstrings")],
  // The machine that curls one leg up behind you. A kickback for the glutes says so, or is done on a cable.
  [/^(?=.*\bmachine\b)(?!.*\b(glutes?|hips?|cable|donkey|smith|tri(s|ceps?)?)\b).*\bkick ?backs?\b/, works("hamstrings")],
  [/\b((leg|knee) extensions?|quads?|sissy|wall sits?)\b/, works("quads")],
  [/\btri(s|ceps?)?\b.*\b(dips?|push ?ups?)\b|\b(bench|diamond|(close|narrow) grip) (dips?|push ?ups?)\b/, works("triceps", "chest front-delts")],
  [/\btri(s|ceps?)?\b/, works("triceps")],
  [/\b(wrists?|forearms?|finger curls?|pronations?|supinations?|grip(pers?| (trainer|strength|crush\w*))|(dead|bar) hangs?|plate pinch(es)?|cat ?boys?|meows?)\b/, works("forearms")],
  [/\b(waiters?|over ?head) ((\w+ )?carr(y|ies)|((plate|(kettle|dumb|bar) ?bell) )?(walks?|holds?))\b/, works("front-delts", "traps forearms")],
  // Held in the hands. What is hugged to the chest or lies on the shoulders is hardly the grip's work, and is asked about.
  [/\bfarmers?\b|\b(loaded|(trap|hex) ?bar) (walks?|holds?)\b|^((static|weighted|\d\w*) )?plates? holds?( \d\w*)?$|^(?!.*\b(racks?|racked|zercher|hug|yokes?|sand ?bags?|stones?|kegs?|logs?)\b).*\bcarr(y|ies)\b/, works("forearms", "traps")],
  [/\b(step ?(ups?|downs?)|split squats?|lunges?|bulgarians?|bss)\b/, works("quads glutes", "hamstrings")],
  [/\b(rear|reverse|prone) leg (raises?|lifts?)\b/, works("glutes", "hamstrings")],
  [/\b((legs?|knees?) (hip )?(raises?|ups?|tucks?|lifts?|pull ins?)|(knees?|toes?|elbows?) to (bar|elbows?|chest|knees?)|toe touch(es)?|captains? chair|(flutter|scissor) kicks?|v ?ups?|v ?sits?|l ?sits?(?! (pull|chin))|mountain climbers?|dragon flags?|hanging (\w+ )?(raises?|pikes?|knees))\b/, works("abs")],
  [/\b(rdls?|sldls?|romanians?|stiff ?leg(ged)?|straight ?leg(ged)? dead|good ?mornings?|hip hinges?)\b/, works("hamstrings", "glutes lower-back adductors")],
  [/\bjefferson curls?\b/, works("lower-back hamstrings", "glutes")],
  [/\breverse hyper/, works("glutes hamstrings", "lower-back")],
  [/^(?=.*\bglutes?\b).*\b(back (extensions?|raises?)|hyper ?extensions?|hypers?)\b/, works("glutes", "hamstrings lower-back")],
  // "45 Extension" is the 45 degree back extension bench.
  [/\b((back|lumbar|spinal|trunk|torso) (extensions?|raises?)|hyper ?extensions?|hypers?|supermans?)\b|^swimmers?( raises?)?$|\b45\b.*\bextensions?\b/, works("lower-back", "glutes hamstrings")],
  [/\b(glute|butt|leg|legged|cable|donkey|hip|smith|banded|stair ?(master|climber)) (\w+ )?kick ?backs?\b|\bdonkey kicks?\b/, works("glutes", "hamstrings")],
  [/\b(hip (thrusts?|extensions?|lifts?|raises?|press(es)?)|glutes?|bridg(es?|ing)|pull ?throughs?|frog pumps?)\b/, works("glutes", "hamstrings")],
  [/\bsumo dead/, works("glutes hamstrings", "quads adductors lower-back")],
  [/\bhex deads?\b|\b(trap|hex) ?bar\b(?!.*\b(rows?|press|holds?|walks?|carr(y|ies))\b)/, works("quads glutes", "hamstrings lower-back traps")],
  [/\b(rack|block) pulls?\b/, works("hamstrings glutes lower-back", "traps forearms")],
  [/\b(dead ?lifts?|deads)\b/, works("hamstrings glutes lower-back", "quads adductors traps forearms")],
  [unlessLift(/\bswings?\b|\b(kettle|dumb) ?bell pendulums?\b/), works("glutes hamstrings", "lower-back")],
  [/\bt[iy]re flips?\b/, works("glutes hamstrings", "quads lower-back")],
  [/\bsled (pulls?|drags?)\b/, works("quads", "glutes hamstrings")],
  [/\b(squats?|leg press(es)?|pendulums?|pistols?|hacks?|sled push(es)?|hip sleds?|prowler)\b/, works("quads", "glutes adductors")],

  // Shoulders
  [/\bhand ?stands?\b|\bpike push/, works("front-delts", "side-delts triceps")],
  [/\bplanches?\b/, works("front-delts", "chest triceps abs")],
  [/\brear (delts?|deltoids?|laterals?|(\w+ )?(fl[yi]e?s?|raises?|pecs?|butterfl(y|ies)))\b|\b(back|reverse) (\w+ )?(fl[yi]e?s?|pecs?|butterfl(y|ies)|cross ?overs?)\b|\b(fl[yi]e?s?|pec decks?|butterfl(y|ies)) reverse\b(?! grip)|\bface ?pulls?\b|\bbent ?over (\w+ )?(laterals?|raises?|fl[yi]e?s?)\b|\bpull ?aparts?\b|\b([tw]|powell) raises?\b/, works("rear-delts", "upper-back")],
  [/\b(upright (\w+ )?rows?|high pulls?)\b/, works("side-delts traps")],
  [/\bfront(al(?! plane))?\b.*\braises?\b|\bfront (delts?|deltoids?)\b|\bplate raises?\b/, works("front-delts")],
  // Some people write "lateral pulldown", and mean the lats.
  [/\blaterals?\b(?! (pull|row|bounds?\b|(cone )?hops?\b|shuffles?\b))|\bside (delts?|deltoids?)\b|\b(lats?|side|shoulder|delts?) (\w+ )?raises?\b|\bshoulder fl[yi]e?s?\b|\blu raises?\b|\bscaptions?\b/, works("side-delts")],
  [/\bdelts? fl[yi]e?s?\b/, works("rear-delts", "upper-back")],
  [/\by raises?\b/, works("side-delts rear-delts", "upper-back")],
  [/\bhalos?\b/, works("front-delts", "side-delts")],
  [/\bthrusters?\b|\bwall ?balls?\b/, works("quads glutes", "front-delts triceps")],
  [/\bcleans? (and )?(push )?press\b/, works("front-delts", "glutes hamstrings quads traps triceps")],
  [/\b(cleans?|snatch(es)?)\b/, works("glutes hamstrings", "quads traps front-delts")],
  [/\bjerks?\b/, works("front-delts", "side-delts triceps quads")],

  // Arms and back
  [/\b(straight|stiff) ?arms?\b|\bshoulder extensions?\b|\blats? ((\w+ )?(push|press) ?downs?|prayers?)\b/, works("lats")],
  [/\b(pjr|katanas?|push ?downs?|press ?downs?|skulls?|skull ?overs?|(skull ?)?crushers?|kick ?backs?|(french|tate) press|frenchies(?! pull ?ups?)|extensions?)\b/, works("triceps")],
  [/\bjm\b/, works("triceps", "chest front-delts")],
  [/\b(close|narrow) ?grip\b.*\b(bench|press|push)\b|\b(bench|press|push ?ups?)\b.*\b(close|narrow) ?grip\b|\b(pin|board) press(es)?\b/, works("triceps chest", "front-delts")],
  [/\bpull ?overs?\b/, works("lats", "chest")],
  [/\bscap(ular?)? (pull ?ups?|pulls?|retractions?|depressions?|rows?)\b/, works("upper-back", "lats")],
  [/\bmuscle ?ups?\b/, works("lats", "chest triceps")],
  [/\bfront levers?\b/, works("lats", "abs upper-back")],
  [/\bhuman flags?\b/, works("obliques lats", "abs")],
  [/\b(pull ?downs?|pull ?ups?|chin ?ups?|chins?|lats?|rope climb(s|ing)?|climbing ropes?)\b/, works("lats", "biceps upper-back")],
  [/\bupper back\b/, works("upper-back", "traps rear-delts lats biceps")],
  [/\b(rows?|rowing|bench pulls?|t ?bars?)\b/, works("lats upper-back", "biceps rear-delts")],
  // Palms down, the forearm bends the elbow and the biceps only help.
  [/\b(reverse|pronated|overhand) (\w+ )*curls?\b|\bcurls? (\w+ )*reverse\b/, works("forearms", "biceps")],
  [/\b(hammer|zottman) (\w+ )*curls?\b|\bhammers?\b(?!.*\b(grip|press|bench)\b)/, works("biceps forearms")],
  [/\b(curls?|biceps?|preachers?|21s)\b/, works("biceps", "forearms")],

  // Chest, then whatever is left that says "press"
  [/\b(fl[yi]e?s?|pecs?|cross ?overs?|butterfl(y|ies)|svend)\b/, works("chest", "front-delts")],
  [/\bdips?\b/, works("chest triceps", "front-delts")],
  [/\b(ohp|military|arn(olds?|ies?)|(push|strict|[yz]|bradford|viking|landmine|log|axle|jammer) press|behind (the )?neck|(shoulders?|over ?head) (\w+ )*press(es)?|shoulders? machine)\b/, works("front-delts", "side-delts triceps")],
  [/\b(bench|chest|incline|decline|flat|floor press|push ?ups?|press ?ups?)\b/, works("chest", "front-delts triceps")],
  [/\b(standing|seated|alternating|kettlebell|kb) (\w+ )*press(es)?\b/, works("front-delts", "side-delts triceps")],
  [/\bpress(es)?\b/, works("chest", "front-delts triceps")],
  [/\braises?\b/, works("side-delts")],
  [/\btwists?\b/, works("obliques", "abs")],
  [/\btraps?\b(?! bar)/, works("traps")],
  [/\bhamstrings?\b/, works("hamstrings")],
  [/\blower back\b/, works("lower-back")],
  [/\broman chairs?\b/, works("lower-back", "glutes hamstrings")],
];

/** Shorthand for a word that changes the answer: "OH press" is not a chest press, nor a "rev fly" a chest fly. */
const SHORT: Record<string, string> = {
  bp: "bench press", btn: "behind the neck", cgbp: "close grip bench press", db: "dumbbell", dl: "deadlift", dls: "deadlift", ext: "extension", exts: "extension",
  hlr: "hanging leg raise", kb: "kettlebell", lpd: "lat pulldown", mil: "military", oh: "overhead", peck: "pec", pres: "press", rev: "reverse", rfess: "split squat", shldr: "shoulder", t2b: "toes to bar", ttb: "toes to bar",
};

/**
 * Words that are read even with one slip in them, or "hamstirng curl" would count as biceps. Only long ones that are
 * near no other: "chains" is one letter from "chins", "jammer" from "hammer", and "adductor" from "abductor".
 */
const SPELT = [
  "shoulder", "hamstring", "extension", "overhead", "reverse", "upright", "pulldown", "pushdown", "pullover", "kickback", "deadlift", "romanian",
  "bulgarian", "military", "preacher", "lateral", "crusher", "crunch", "thrust", "tricep", "bicep", "squat", "lunge", "shrug", "glute", "front",
].flatMap((word) => [word, word.endsWith("ch") ? `${word}es` : `${word}s`]);

/** Whether two words are one slip apart: a letter wrong, missing or added, or two swapped. */
function slipped(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i + 1), b.slice(i + 1)];
  return x === y || x === b.slice(i) || a.slice(i) === y || (a[i] === b[i + 1] && a[i + 1] === b[i] && x.slice(1) === y.slice(1));
}

/** Kept, because a chart reads the same few names over and over. */
const guesses = new Map<string, Worked | null>();

/** What an exercise's name says it works; null when it says nothing the app knows. */
export function guessMuscles(name: string): Worked | null {
  let guess = guesses.get(name);
  if (guess === undefined) guesses.set(name, (guess = guessFrom(name)));
  return guess;
}

function guessFrom(name: string): Worked | null {
  const said = name
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    // The machine maker, and its split-arm range: neither says which muscle.
    .replace(/\bhammer strength\b|\biso ?lateral\b/g, " ")
    .replace(/(.)\1\1+/g, "$1$1")
    .replace(/\b(bench|calf|chest|hammer|hip|lat|leg|shoulder)(curl|extension|press|pulldown|pull|raise|thrust)/g, "$1 $2")
    .trim()
    .split(/\s+/)
    .map((word) => SHORT[word] ?? (word.length < 5 || SPELT.includes(word) ? word : (SPELT.find((right) => slipped(word, right)) ?? word)))
    .join(" ");
  return RULES.find(([rule]) => rule.test(said))?.[1] ?? null;
}

/** The user's own answer for an exercise if they gave one, else the guess. */
export function musclesOf(name: string, own: readonly ExerciseMuscles[]): Worked | null {
  return own.find((o) => o.exercise_name === name) ?? guessMuscles(name);
}

const listed = (words: string[]) =>
  words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}` : (words[0] ?? "");

/** "Works chest. Front shoulder and triceps help." Empty when it works nothing. */
export function worksText({ main, also }: Worked): string {
  const names = (list: Muscle[]) => listed(list.filter((m) => m in MUSCLE_NAMES).map((m) => MUSCLE_NAMES[m].toLowerCase()));
  const helped = names(also);
  const lead = names(main);
  // "Triceps help" but "the chest helps": only the names already plural take the plural verb.
  const plural = also.length > 1 || /s$/.test(helped);
  return [
    lead && `Works ${lead}.`,
    helped && `${helped[0]!.toUpperCase()}${helped.slice(1)} ${plural ? "help" : "helps"}.`,
  ].filter(Boolean).join(" ");
}

/** To the nearest half: 9½, 12. Anything above none is at least ½. */
export function halves(n: number): string {
  // One set in four weeks is not half a set a week, nor none.
  if (n > 0 && n < 0.5) return "<½";
  const twice = Math.round(n * 2);
  const whole = Math.floor(twice / 2);
  return twice % 2 === 0 ? String(whole) : `${whole || ""}½`;
}

/** The parts of a total as halves shows them, and adding up to what it shows of the total: 2¼ and 2¼ are 2½ and 2, not 5. */
export function halvesOf(total: number, parts: readonly number[]): string[] {
  const down = parts.map((n) => Math.floor(n * 2 + 1e-9));
  const lost = parts.map((n, i) => n * 2 - down[i]!);
  const owed = (total < 0.5 ? 0 : Math.round(total * 2)) - down.reduce((a, b) => a + b, 0);
  // The halves still owed go to the parts that lost the most by rounding down.
  const first = parts.map((_, i) => i).sort((a, b) => lost[b]! - lost[a]! || a - b).slice(0, Math.max(0, owed));
  return parts.map((n, i) => halves((down[i]! + Number(first.includes(i))) / 2 || Math.min(n, 0.25)));
}

/** The word after a figure, which goes by what is shown: 1.1 shows as 1, so "1 set". */
export const setWord = (n: number | string): string => (["<½", "½", "1"].includes(typeof n === "string" ? n : halves(n)) ? "set" : "sets");

/** One lift's part in a muscle's total. */
export interface MuscleLift {
  name: string;
  /** Its sets, not halved: all of them, or an average week's. */
  sets: number;
  /** Whether the muscle is what the lift is for; if not, its sets count half. */
  main: boolean;
}

export interface MuscleTotals {
  /** Sets on each muscle, a helping one counted half. */
  sets: Record<Muscle, number>;
  /** What each total is made of, the most first. */
  lifts: Record<Muscle, MuscleLift[]>;
  /** Lifts that count for no muscle: the name says nothing, or nothing that is on the map, or the user left it off. */
  unplaced: string[];
  /** Whether there was any set at all, on the map or not. */
  logged: boolean;
}

const each = <V>(value: (m: Muscle) => V) => Object.fromEntries(MUSCLES.map((m) => [m, value(m)])) as Record<Muscle, V>;

/** The share of a lift's sets that counts for a muscle. */
export const counted = (l: Pick<MuscleLift, "sets" | "main">): number => (l.main ? l.sets : l.sets / 2);

/** Adds up the sets of every day from `from` to `to`, both included. */
export function muscleTotals(days: readonly SetCount[], own: readonly ExerciseMuscles[], from: string, to: string): MuscleTotals {
  const byLift = new Map<string, number>();
  for (const d of days) {
    if (d.date >= from && d.date <= to) byLift.set(d.exercise_name, (byLift.get(d.exercise_name) ?? 0) + d.sets);
  }
  const sets = each(() => 0);
  const lifts = each((): MuscleLift[] => []);
  const unplaced: string[] = [];
  for (const [name, n] of byLift) {
    const worked = musclesOf(name, own);
    let placed = false;
    for (const main of [true, false]) {
      for (const m of (main ? worked?.main : worked?.also) ?? []) {
        // A restored file could name a muscle this version doesn't have.
        if (!(m in sets)) continue;
        const lift = { name, sets: n, main };
        sets[m] += counted(lift);
        lifts[m].push(lift);
        placed = true;
      }
    }
    if (!placed) unplaced.push(name);
  }
  for (const m of MUSCLES) lifts[m].sort((a, b) => counted(b) - counted(a) || a.name.localeCompare(b.name));
  return { sets, lifts, unplaced: unplaced.sort((a, b) => a.localeCompare(b)), logged: byLift.size > 0 };
}

/** The lifts that work a muscle and the last day up to `today` each was logged, the latest first. */
export function lastWorked(days: readonly SetCount[], own: readonly ExerciseMuscles[], muscle: Muscle, today: string): { name: string; date: string }[] {
  const last = new Map<string, string>();
  // A set logged before flying west can be dated tomorrow, and no other figure counts it yet.
  for (const { exercise_name, date } of days) if (date <= today && date > (last.get(exercise_name) ?? "")) last.set(exercise_name, date);
  return [...last]
    .filter(([name]) => {
      const worked = musclesOf(name, own);
      return worked?.main.includes(muscle) || worked?.also.includes(muscle);
    })
    .map(([name, date]) => ({ name, date }))
    .sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
}

/** The last day up to `today` that worked anything on the map, and which muscles. */
export function lastDay(days: readonly SetCount[], own: readonly ExerciseMuscles[], today: string): { date: string; muscles: Muscle[] } | null {
  for (const date of [...new Set(days.map((d) => d.date))].filter((d) => d <= today).sort().reverse()) {
    const { sets } = muscleTotals(days, own, date, date);
    const muscles = MUSCLES.filter((m) => sets[m] > 0);
    if (muscles.length) return { date, muscles };
  }
  return null;
}

/** A muscle's sets in each of the last weeks: 7 days at a time, the ones ending `today` last. */
export function weeklySets(days: readonly SetCount[], own: readonly ExerciseMuscles[], muscle: Muscle, today: string, weeks: number): number[] {
  return Array.from({ length: weeks }, (_, i) => {
    const to = shiftISO(today, -7 * (weeks - 1 - i));
    return muscleTotals(days, own, shiftISO(to, -6), to).sets[muscle];
  });
}

/** Whole weeks from the first set to `to`, at most 4. Only those are averaged: a lift done weekly is done twice in 8 days. */
export function wholeWeeks(first: string | null, to: string, most = 4): number {
  return first ? Math.max(0, Math.min(most, Math.floor((daysBetweenISO(first, to) + 1) / 7))) : 0;
}

export interface MuscleFigures extends MuscleTotals {
  /** Sets a week on each muscle: the last 7 days as they are, or an average week. `lifts` add up to these, `sets` is the whole span's. */
  perWeek: Record<Muscle, number>;
  /** How many days those are of, the empty days off left out. */
  days: number;
  /** For the last 7 days: an average week of the ones before them. Null with under two of those to go on. */
  usual: Record<Muscle, number> | null;
}

/** Everything the map shows of the last `weeks` weeks, ending `today`. Over 1, it is an average week of them. */
export function muscleFigures(
  counts: SetCounts,
  own: readonly ExerciseMuscles[],
  off: readonly OffSpan[],
  today: string,
  weeks: number,
): MuscleFigures {
  const trained = new Set(counts.days.map((d) => d.date));
  // Days off with nothing logged aren't training weeks.
  const over = (from: string, to: string) => ({
    totals: muscleTotals(counts.days, own, from, to),
    days: daysBetweenISO(from, to) + 1 - emptyDaysOff(off, from, to, trained),
  });
  const { totals, days } = over(shiftISO(today, 1 - weeks * 7), today);
  if (weeks > 1) {
    // Between long spells off there can be a day or two of training, which is a week's and not a third of one.
    const shares = Math.max(1, days / 7);
    return {
      ...totals,
      perWeek: each((m) => totals.sets[m] / shares),
      days,
      lifts: each((m) => totals.lifts[m].map((l) => ({ ...l, sets: l.sets / shares }))),
      usual: null,
    };
  }
  const before = shiftISO(today, -7);
  const earlier = over(shiftISO(before, 1 - wholeWeeks(counts.first, before) * 7), before);
  return { ...totals, perWeek: totals.sets, days, usual: earlier.days < 14 ? null : each((m) => (earlier.totals.sets[m] / earlier.days) * 7) };
}
