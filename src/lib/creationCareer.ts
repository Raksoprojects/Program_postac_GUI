/**
 * Kreator postaci: krok profesji (podrecznik podstawowy, s. 30-31 i 35-37).
 *
 *  - losowanie profesji k100 z tabeli rasy albo pochodzenia i premie PD,
 *  - 5 Rozwiniec Cech, 40 Rozwiniec Umiejetnosci (do 10 na jedna), 1 Talent,
 *  - wyposazenie klasy i 1. poziomu profesji, pieniadze wg Statusu.
 *
 * Funkcje sa czyste: rzuty przyjmuja RNG, stan trzyma komponent kreatora.
 */

import * as gameData from "./gameData";
import { rollDie, rollK100, type Rng } from "./creation";
import { armourFromDef, weaponFromDef } from "./equipment";
import { needsSpecialization, parseSpecialization } from "./specialization";
import type {
  CareerCreationInput,
  CharArmour,
  CharWeapon,
  Money,
  Origin,
  ProfessionLevel,
  SecondCareerRoll,
  SourceFilter,
  StartingCareerRow,
  StartingCareerTable
} from "./types";

// ---------------------------------------------------------------------------
// Losowanie profesji
// ---------------------------------------------------------------------------

/** Premie PD (s. 30), gdy brak pliku starting_careers.json. */
const DEFAULT_BONUS = { first: 50, choiceOfThree: 25, choose: 0 };

export type CareerBonus = typeof DEFAULT_BONUS;

export function careerBonusRules(): CareerBonus {
  return gameData.getStartingCareers().rules?.bonus ?? DEFAULT_BONUS;
}

/**
 * Tabele losowania dla rasy i pochodzenia: najpierw tabela pochodzenia (domyslna),
 * potem podrecznik podstawowy, potem pozostale dodatki.
 */
export function careerTables(race: string, origin?: Origin): StartingCareerTable[] {
  const isCore = (t: StartingCareerTable) => gameData.sourceGroup(t.source) === "podstawka";
  const own: StartingCareerTable[] = gameData.getStartingCareers().tables.filter((t) => t.race === race);
  const rows = origin?.startingCareers;
  if (!origin || !rows?.length) return [...own.filter(isCore), ...own.filter((t) => !isCore(t))];
  // Ta sama tabela stoi zwykle takze w starting_careers.json: wtedy bez powtorki na liscie.
  const same = own.find((t) => sameRows(t.rows, rows));
  const first: StartingCareerTable = {
    id: `pochodzenie:${origin.name}`,
    race,
    name: origin.name,
    source: same?.source ?? origin.source ?? "",
    rows
  };
  const rest = own.filter((t) => t !== same);
  return [first, ...rest.filter(isCore), ...rest.filter((t) => !isCore(t))];
}

const rowKey = (r: StartingCareerRow) => [r.max, r.profession, r.choices ?? []];
const sameRows = (a: StartingCareerRow[], b: StartingCareerRow[]): boolean =>
  JSON.stringify(a.map(rowKey)) === JSON.stringify(b.map(rowKey));

export interface CareerRoll {
  roll: number;
  /** Kanoniczna nazwa profesji; null = wiersz bez profesji w bazie. */
  profession: string | null;
  label: string;
  /** Profesje do wyboru w ramach wyniku (wylosowana i dozwolone zamienniki). */
  options: string[];
  /** Uwaga z tabeli: odmiana profesji, profesja zwykle niedostepna, drugi rzut. */
  note: string;
  /** Wykonano juz opcjonalny drugi rzut. */
  second: boolean;
}

/** Wiersz tabeli dla rzutu k100. */
export function careerForRoll(rows: StartingCareerRow[], roll: number): CareerRoll {
  const row = rows.find((r) => roll >= r.min && roll <= r.max);
  const known = (name: string | null | undefined) => (name ? (gameData.resolveProfessionName(name) ?? null) : null);
  const profession = known(row?.profession);
  // Odmiany krasnoludzkie sa osobnymi profesjami z `variantOf`; uzycie dobrowolne.
  const variants =
    row?.variant && profession
      ? gameData.allProfessionNames().filter((n) => gameData.getProfession(n)?.variantOf === profession)
      : [];
  const others = [...(row?.choices ?? []).map(known), ...variants].filter((n): n is string => n !== null);
  const notes = [
    row?.variant ? "Możesz wziąć krasnoludzką odmianę tej profesji (Podręcznik Gracza: Krasnoludy, s. 54–61)." : "",
    row?.usuallyClosed ? "Zwykle niedostępna dla tej rasy, ale ta tabela na nią pozwala." : ""
  ];
  return {
    roll,
    profession,
    label: row?.label ?? row?.profession ?? "brak wyniku w tabeli",
    options: profession ? [profession, ...others] : [],
    note: notes.filter(Boolean).join(" "),
    second: false
  };
}

export function rollCareer(rows: StartingCareerRow[], rng?: Rng): CareerRoll {
  return careerForRoll(rows, rollK100(rng));
}

/** Zasada drugiego rzutu dla wyniku tabeli (null = nie ma albo juz wykonany). */
export function secondRollRule(tableId: string, r: CareerRoll): SecondCareerRoll | null {
  if (r.second || !r.profession) return null;
  return gameData.getStartingCareers().secondRolls?.find((s) => s.appliesTo.includes(tableId) && s.profession === r.options[0]) ?? null;
}

/** Drugi rzut: wariant profesji; wynik niedostepny dla rasy zostawia pierwsza profesje. */
export function rollSecond(r: CareerRoll, rule: SecondCareerRoll, race: string, rng?: Rng): CareerRoll {
  const roll = rollK100(rng);
  const row = rule.rows.find((x) => roll >= x.min && roll <= x.max);
  const next = careerForRoll(rule.rows, roll);
  const head = `Drugi rzut: ${roll}`;
  if (!next.profession || row?.notForRaces?.includes(race)) {
    return { ...r, second: true, note: `${head} — ${next.label} (nie dla tej rasy), zostaje pierwsza profesja.` };
  }
  // Lista do wyboru (np. osiem Tradycji Magii) tez zalezy od rasy; wylosowana profesja zostaje.
  const options = next.options.filter((n) => n === next.profession || gameData.professionListsRace(n, race));
  return { ...next, options, roll: r.roll, second: true, note: `${head} (${rule.source}).` };
}

/** Jak wybrano profesje: pierwszy rzut, jeden z trzech rzutow, swobodnie. */
export type CareerMethod = "first" | "three" | "free";

export interface CareerPick {
  tableId: string;
  rolls: CareerRoll[];
  /** Wybrana profesja ("" = brak). */
  name: string;
  method: CareerMethod;
  /** Postac bez profesji (krok pominiety). */
  skipped: boolean;
  /** Zmiana tabeli po rzucie: kolejne rzuty sa juz bez premii. */
  forfeited: boolean;
}

export function emptyCareerPick(): CareerPick {
  return { tableId: "", rolls: [], name: "", method: "free", skipped: false, forfeited: false };
}

/** Sposob wyboru dla wyniku o danym numerze rzutu (premia zalezy od liczby rzutow). */
export function methodForRoll(pick: CareerPick, index: number): CareerMethod {
  if (pick.forfeited || index > 2) return "free";
  return pick.rolls.length === 1 ? "first" : "three";
}

/** Premia PD za profesje. W piaskownicy caly proces daje 0 PD. */
export function careerBonusPd(pick: CareerPick, sandbox: boolean, rules: CareerBonus = careerBonusRules()): number {
  if (sandbox || pick.skipped || !pick.name) return 0;
  return pick.method === "first" ? rules.first : pick.method === "three" ? rules.choiceOfThree : rules.choose;
}

export interface CareerFilter {
  sourceFilter: SourceFilter;
  showEvil: boolean;
  optionalVisible: (optional: string) => boolean;
}

/** Czy profesje mozna wybrac z listy jako poczatkowa dla rasy (od 1. poziomu, wg filtrow). */
export function careerSelectable(name: string, race: string, filter: CareerFilter): boolean {
  if (gameData.professionLevels(name)[0] !== 1) return false;
  if (!gameData.professionListsRace(name, race)) return false;
  if (!filter.optionalVisible(gameData.professionOptional(name))) return false;
  if (gameData.isEvilProfession(name)) return filter.showEvil;
  return gameData.matchesSourceFilter(gameData.professionSourceGroup(name), filter.sourceFilter);
}

/** Zawezenie rasy z listy profesji, np. "człowiek (Norska)"; "" = bez zawezenia. */
export function careerRaceNote(name: string, race: string): string {
  const own = (gameData.getProfession(name)?.races ?? []).filter((r) => gameData.sameRace(r, race));
  return own.length && own.every((r) => r.includes("(")) ? own.join(", ") : "";
}

/** Dane 1. poziomu profesji (tylko od niego mozna zaczac gre, s. 37 i 47). */
export function startingLevel(profession: string): ProfessionLevel | undefined {
  return gameData.getProfession(profession)?.levels.find((l) => l.level === 1);
}

// ---------------------------------------------------------------------------
// Rozwiniecia i talent
// ---------------------------------------------------------------------------

/** Rozwiniecia Cech (s. 35). */
export const CHARACTERISTIC_ADVANCES = 5;
/** Rozwiniecia Umiejetnosci (s. 37) i najwyzej tyle na jedna. */
export const SKILL_ADVANCES = 40;
export const SKILL_MAX = 10;
/** Tyle Umiejetnosci wystarcza do ukonczenia poziomu (s. 48; Pod Bronia, s. 9). */
export const SKILLS_TO_COMPLETE = 8;

export interface AdvancePick {
  /** Kod cechy -> rozwiniecia. */
  characteristics: Record<string, number>;
  /** Rozwiniecia w kolejnosci umiejetnosci 1. poziomu. */
  skills: number[];
  /** Wybrane specjalizacje (pelna nazwa) dla wpisow "(Dowolna)"/"albo"; "" = brak. */
  skillSpecs: string[];
  /** Numer talentu na liscie poziomu; -1 = brak wyboru. */
  talent: number;
  talentSpec: string;
}

export function emptyAdvancePick(level?: ProfessionLevel): AdvancePick {
  const n = level?.skills.length ?? 0;
  return {
    characteristics: {},
    skills: new Array<number>(n).fill(0),
    skillSpecs: new Array<string>(n).fill(""),
    talent: -1,
    talentSpec: ""
  };
}

/** Nazwa wpisu schematu po wyborze gracza; "" = wybor jeszcze przed graczem. */
export function resolvedEntry(scheme: string, spec: string): string {
  return needsSpecialization(parseSpecialization(scheme)) ? spec : scheme;
}

export function characteristicCodes(level: ProfessionLevel): string[] {
  return level.characteristics.map(gameData.characteristicToCode).filter(Boolean);
}

const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0);

/** Ile rozwiniec umiejetnosci trzeba rozdac (mniej niz 4 umiejetnosci nie pomieszcza 40). */
export function skillAdvancesTotal(level: ProfessionLevel): number {
  return Math.min(SKILL_ADVANCES, SKILL_MAX * level.skills.length);
}

export function characteristicsLeft(pick: AdvancePick): number {
  return CHARACTERISTIC_ADVANCES - sum(Object.values(pick.characteristics));
}

export function skillsLeft(level: ProfessionLevel, pick: AdvancePick): number {
  return skillAdvancesTotal(level) - sum(pick.skills);
}

/** Wartosc przycieta do puli i limitu 0..max. */
export function clampAdvance(value: number, current: number, left: number, max: number): number {
  const v = Math.trunc(Number(value));
  if (!Number.isFinite(v)) return current;
  return Math.max(0, Math.min(v, max, current + Math.max(0, left)));
}

/**
 * "Po 5 w kazda": przy 8 umiejetnosciach dokladnie 40. Przy dluzszej liscie 5 dostaje
 * osiem pierwszych, zawsze razem z zarobkowa (potrzebna do ukonczenia poziomu).
 */
export function fiveInEach(level: ProfessionLevel): number[] {
  const n = level.skills.length;
  const chosen = new Set<number>();
  const earning = level.skills.findIndex((s) => level.earning_skills?.includes(s));
  if (earning >= 0) chosen.add(earning);
  for (let i = 0; i < n && chosen.size < SKILLS_TO_COMPLETE; i++) chosen.add(i);
  return level.skills.map((_, i) => (chosen.has(i) ? 5 : 0));
}

/** Limit wykupien talentu dla podanych wartosci cech; null = bez limitu albo limit opisowy. */
export function talentLimit(name: string, attributes: Record<string, number>): number | null {
  const max = gameData.findTalentDef(name)?.max;
  if (max?.type === "fixed") return max.value ?? null;
  if (max?.type === "characteristic" && max.attr) {
    const bonus = gameData.attributeBonus(attributes[max.attr] ?? 0);
    return Math.max(1, max.half ? Math.ceil(bonus / 2) : bonus);
  }
  return null;
}

/** Ile razy postac ma juz talent (lista nazw, takze z powtorzeniami). */
export function ownedTimes(name: string, owned: string[]): number {
  const target = gameData.normalize(name);
  return owned.filter((o) => gameData.normalize(o) === target).length;
}

/** Czy talent mozna jeszcze wykupic (nie osiagnal maksimum). */
export function talentAvailable(name: string, owned: string[], attributes: Record<string, number>): boolean {
  const limit = talentLimit(name, attributes);
  return limit === null || ownedTimes(name, owned) < limit;
}

/** Cechy razem z rozwinieciami z profesji. */
export function withCareerAdvances(attributes: Record<string, number>, pick: AdvancePick): Record<string, number> {
  return Object.fromEntries(Object.entries(attributes).map(([c, v]) => [c, v + (pick.characteristics[c] ?? 0)]));
}

/**
 * Czego brakuje w kroku rozwiniec; "" = komplet. `owned` i `attributes` (przed
 * rozwinieciami) pilnuja maksimum talentu, ktory postac ma juz z rasy.
 */
export function advancesProblem(
  level: ProfessionLevel,
  pick: AdvancePick,
  owned: string[] = [],
  attributes: Record<string, number> = {}
): string {
  const chars = characteristicsLeft(pick);
  if (chars > 0) return `Rozdaj jeszcze ${chars} rozw. cech.`;
  const skills = skillsLeft(level, pick);
  if (skills > 0) return `Rozdaj jeszcze ${skills} rozw. umiejętności.`;
  if (chars < 0 || skills < 0 || pick.skills.some((v) => v > SKILL_MAX)) return "Rozdano za dużo rozwinięć.";
  const open = level.skills.find((s, i) => pick.skills[i] > 0 && !resolvedEntry(s, pick.skillSpecs[i]));
  if (open) return `Wybierz specjalizację: ${open}.`;
  const talent = level.talents[pick.talent];
  if (!talent) return "Wybierz talent.";
  const name = resolvedEntry(talent, pick.talentSpec);
  if (!name) return `Wybierz specjalizację talentu: ${talent}.`;
  if (!talentAvailable(name, owned, withCareerAdvances(attributes, pick))) return `${name}: talent ma już maksimum, wybierz inny.`;
  return "";
}

/** Dane profesji do zapisu postaci (rozwiniecia, talent, wybory specjalizacji). */
export function buildCareerInput(profession: string, level: ProfessionLevel, pick: AdvancePick): CareerCreationInput {
  const choices: Record<string, string> = {};
  const skills: Record<string, number> = {};
  level.skills.forEach((scheme, i) => {
    const name = resolvedEntry(scheme, pick.skillSpecs[i]);
    if (!name) return;
    if (name !== scheme) choices[gameData.choiceSlotKey(profession, 1, scheme)] = name;
    // Wybrana specjalizacja bez rozwiniec tez trafia na karte (jak wybor w zakladce Umiejetnosci).
    if (pick.skills[i] > 0 || name !== scheme) skills[name] = (skills[name] ?? 0) + pick.skills[i];
  });
  const scheme = level.talents[pick.talent] ?? "";
  const talent = scheme ? resolvedEntry(scheme, pick.talentSpec) : "";
  if (talent && talent !== scheme) choices[gameData.choiceSlotKey(profession, 1, scheme)] = talent;
  const characteristics = Object.fromEntries(Object.entries(pick.characteristics).filter(([, v]) => v > 0));
  return { profession, characteristics, skills, talent, choices };
}

/** Nazwa z listy albo z okna wyboru, gdy ktoras umiejetnosc poziomu juz ja zajmuje. */
export function duplicateSkill(level: ProfessionLevel, pick: AdvancePick, index: number, name: string): boolean {
  const target = gameData.normalize(name);
  return level.skills.some(
    (s, i) => i !== index && gameData.normalize(resolvedEntry(s, pick.skillSpecs[i])) === target
  );
}

// ---------------------------------------------------------------------------
// Pieniadze wg Statusu (s. 37)
// ---------------------------------------------------------------------------

export function emptyMoney(): Money {
  return { zk: 0, s: 0, p: 0 };
}

export function addMoney(a: Money, b: Money): Money {
  return { zk: a.zk + b.zk, s: a.s + b.s, p: a.p + b.p };
}

export interface MoneyRule {
  /** Status, wg ktorego liczone sa pieniadze (Dochod, jezeli jest podany). */
  status: string;
  fromIncome: boolean;
  tier: "Brąz" | "Srebro" | "Złoto";
  rank: number;
  /** Zapis rzutu, np. "6k10 p". */
  label: string;
  /** Zloto nie wymaga rzutu. */
  fixed: boolean;
}

/** Zasada pieniedzy poczatkowych dla poziomu profesji (null = Status nierozpoznany). */
export function moneyRule(level: ProfessionLevel | undefined): MoneyRule | null {
  const status = (level?.income || level?.status || "").trim();
  const m = /^(Brąz|Srebro|Złoto)\s*(\d+)/i.exec(status);
  if (!m || !level) return null;
  const tier = (m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()) as MoneyRule["tier"];
  const rank = Number(m[2]);
  const label = tier === "Brąz" ? `${2 * rank}k10 p` : tier === "Srebro" ? `${rank}k10 s` : `${rank} ZK`;
  return {
    status,
    fromIncome: Boolean(level.income && level.income !== level.status),
    tier,
    rank,
    label,
    fixed: tier === "Złoto" || rank === 0
  };
}

function rollTens(count: number, rng?: Rng): number {
  let total = 0;
  for (let i = 0; i < count; i++) total += rollDie(10, rng);
  return total;
}

/** Brąz 2k10 p i Srebro 1k10 s na kazdy poziom Statusu, Zloto 1 ZK na poziom. */
export function rollMoney(rule: MoneyRule, rng?: Rng): Money {
  if (rule.tier === "Brąz") return { ...emptyMoney(), p: rollTens(2 * rule.rank, rng) };
  if (rule.tier === "Srebro") return { ...emptyMoney(), s: rollTens(rule.rank, rng) };
  return { ...emptyMoney(), zk: rule.rank };
}

/** "3 ZK 5 s 12 p"; same zera -> "0 p". */
export function moneyLabel(m: Money): string {
  const parts = [m.zk ? `${m.zk} ZK` : "", m.s ? `${m.s} s` : "", m.p ? `${m.p} p` : ""].filter(Boolean);
  return parts.join(" ") || "0 p";
}

// ---------------------------------------------------------------------------
// Wyposazenie klasy i profesji (s. 37)
// ---------------------------------------------------------------------------

/** Wyposazenie klasowe (podrecznik podstawowy, s. 37). */
export const CLASS_TRAPPINGS: Record<string, string[]> = {
  Uczeni: ["sakwa", "sztylet", "torba na ramię z zestawem do pisania oraz 1k10 kart pergaminu", "ubranie"],
  Mieszczanie: ["kapelusz", "płaszcz", "sakwa", "sztylet", "torba na ramię z posiłkiem", "ubranie"],
  Dworzanie: [
    "sakiewka z niezbędnikiem (grzebień, patyczek do czyszczenia uszu, pęseta)",
    "wyśmienite ubranie",
    "sztylet"
  ],
  "Pospólstwo": ["płaszcz", "sakwa", "sztylet", "torba na ramię z racjami żywnościowymi (1 dzień)", "ubranie"],
  "Wędrowcy": [
    "plecak z hubką i krzesiwem, kocem i racjami żywnościowymi (1 dzień)",
    "płaszcz",
    "sakwa",
    "sztylet",
    "ubranie"
  ],
  Wodniacy: ["płaszcz", "sakwa", "sztylet", "torba na ramię z butelką alkoholu", "ubranie"],
  "Łotry": ["kaptur lub maska", "sakwa", "sztylet", "ubranie", "torba na ramię z 2 świecami", "1k10 zapałek"],
  Wojownicy: ["broń biała", "sakwa", "sztylet", "ubranie"]
};

export interface KitItem {
  from: "klasa" | "profesja";
  /** Wpis z podrecznika (z zapisem kosci). */
  raw: string;
  /** Opcje "albo" z rozstrzygnietymi rzutami; jedna = nic do wyboru. */
  options: string[];
  option: number;
  /** Bron z katalogu wybrana dla wpisu ogolnego ("broń ręczna"); "" = zostaje tekst. */
  weapon: string;
}

/** "1k10 bandaży" -> "7 bandaży" (rzuty w opisie przedmiotu). */
export function rollDiceInText(text: string, rng?: Rng): string {
  return text.replace(/\b(\d*)k(\d+)\b/gi, (_, count: string, sides: string) => {
    let total = 0;
    for (let i = 0; i < (Number(count) || 1); i++) total += rollDie(Number(sides), rng);
    return String(total);
  });
}

function kitItem(from: KitItem["from"], raw: string, rng?: Rng): KitItem {
  // "albo"/"lub" poza nawiasem = wybor gracza; dzieli to samo miejsce co wpisy umiejetnosci.
  const info = parseSpecialization(raw);
  const parts = info.kind === "choice" && !info.base ? info.options.map((o) => o.replace(/,$/, "").trim()) : [raw];
  return { from, raw, options: parts.map((p) => rollDiceInText(p, rng)), option: 0, weapon: "" };
}

/** Cale wyposazenie klasy i 1. poziomu profesji z rzutami. */
export function startingKit(profession: string, rng?: Rng): KitItem[] {
  const cls = gameData.classOfCareer(profession) ?? "";
  const own = (startingLevel(profession)?.trappings ?? []).filter((t) => !/^brak$/i.test(t.trim()));
  return [
    ...(CLASS_TRAPPINGS[cls] ?? []).map((t) => kitItem("klasa", t, rng)),
    ...own.map((t) => kitItem("profesja", t, rng))
  ];
}

/** Zwykle przedmioty o nazwie takiej jak bron z katalogu. */
const NOT_A_WEAPON = new Set(["płaszcz", "kamień"]);

/** Nazwy z wyposazenia profesji -> nazwa z katalogu. */
const CATALOG_ALIASES: Record<string, string> = {
  "helm plytowy otwarty": "Hełm otwarty",
  "helm plytowy (otwarty)": "Hełm otwarty",
  "krasnoludzki mlot": "Krasnoludzki młot bojowy"
};

type CatalogHit = { weapon: CharWeapon; armour?: undefined } | { armour: CharArmour; weapon?: undefined };

/** Czy brac z katalogu pozycje opcjonalne ("nacje"); domyslnie tylko zwykle. */
type OptionalFilter = (optional: string | undefined) => boolean;
const regularOnly: OptionalFilter = (optional) => !optional;

/** Pozycja katalogu o dokladnie takiej nazwie (tylko jednoznaczne trafienie). */
function catalogItem(text: string, visible: OptionalFilter): CatalogHit | null {
  if (NOT_A_WEAPON.has(text.trim().toLowerCase())) return null;
  const c = gameData.getWeaponsData();
  const target = gameData.normalize(CATALOG_ALIASES[gameData.normalize(text)] ?? text);
  const hits: CatalogHit[] = [];
  for (const kind of ["melee", "ranged"] as const) {
    for (const [name, def] of Object.entries(c[kind])) {
      if (visible(def.optional) && gameData.normalize(name) === target) hits.push({ weapon: weaponFromDef(name, def, kind) });
    }
  }
  for (const [name, def] of Object.entries(c.armour)) {
    if (visible(def.optional) && gameData.normalize(name) === target) hits.push({ armour: armourFromDef(name, def) });
  }
  return hits.length === 1 ? hits[0] : null;
}

/** "broń ręczna (bosak)" -> "bosak"; wpis bez takiego nawiasu -> null. */
function namedHandWeapon(text: string): string | null {
  return /^broń (?:ręczna|biała) \((?!dowoln)([^)]+)\)$/i.exec(text.trim())?.[1] ?? null;
}

/** Grupa broni dla wpisu ogolnego ("broń ręczna", "Broń Dwuręczna (dowolna jedna)"); "" = wpis konkretny. */
function genericWeaponGroup(text: string): string {
  const m = /^broń (ręczna|biała|podstawowa|dwuręczna)(?:\s*\(dowoln[^)]*\))?$/i.exec(text.trim());
  if (!m) return "";
  return m[1].toLowerCase() === "dwuręczna" ? "Dwuręczna" : "Podstawowa";
}

/** Bron z katalogu do wyboru dla wpisu ogolnego (krasnoludzka tylko dla krasnoludow, PG: Krasnoludy s. 55). */
export function weaponChoices(text: string, race: string, visible: OptionalFilter = regularOnly): string[] {
  const group = genericWeaponGroup(text);
  if (!group) return [];
  const dwarf = race === "Krasnolud";
  return Object.entries(gameData.getWeaponsData().melee)
    .filter(([name, w]) => {
      if (!visible(w.optional) || w.group !== group || w.shield || /improwizowana/i.test(name)) return false;
      if (/^krasnoludzk/i.test(name)) return dwarf;
      return !/^elfi|hoetha/i.test(name);
    })
    .map(([name]) => name);
}

/** Bron z amunicja: "kusza z 10 bełtami", "Łuk i Strzały (12)". */
const AMMO_RE = /^(.+?) (?:z|i) ((?:\d+ )?(?:\S+ )?(?:bełt|strzał|nabo|amunicj|pocisk).*)$/i;

/** Gotowka wsrod wyposazenia (Kupiec: "3k10 srebrnych szylingów", Kondotier: "K10 zk"). */
const CASH_RE = /^(\d+) (złotych koron|zk|srebrnych szylingów|brązowych pensów)$/i;

export interface ResolvedKit {
  trappings: string[];
  weapons: CharWeapon[];
  armour: CharArmour[];
  money: Money;
}

/**
 * Rozklada wyposazenie na bron i pancerz z katalogu, gotowke i przedmioty jako tekst.
 * Do katalogu trafia tylko nazwa pasujaca dokladnie; amunicja zostaje na liscie rzeczy.
 */
export function resolveKit(items: KitItem[], visible: OptionalFilter = regularOnly): ResolvedKit {
  const out: ResolvedKit = { trappings: [], weapons: [], armour: [], money: emptyMoney() };
  const add = (hit: CatalogHit) => {
    if (hit.weapon) out.weapons.push(hit.weapon);
    else out.armour.push(hit.armour);
  };
  for (const item of items) {
    const text = item.options[item.option] ?? item.raw;
    const cash = CASH_RE.exec(text);
    if (cash) {
      const n = Number(cash[1]);
      const unit = cash[2][0].toLowerCase();
      out.money = addMoney(out.money, { zk: unit === "z" ? n : 0, s: unit === "s" ? n : 0, p: unit === "b" ? n : 0 });
      continue;
    }
    const hit = catalogItem(item.weapon || namedHandWeapon(text) || text, visible);
    if (hit) {
      add(hit);
      continue;
    }
    const ammo = AMMO_RE.exec(text);
    const shooter = ammo ? catalogItem(ammo[1], visible) : null;
    if (shooter?.weapon) {
      add(shooter);
      out.trappings.push(`amunicja (${text})`);
      continue;
    }
    out.trappings.push(text);
  }
  return out;
}
