/**
 * Logika tworzenia postaci WFRP 4ed (Krok 1 i 3): losowanie rasy,
 * rzuty na cechy wg tabeli atrybutow, wyliczanie Zywotnosci i ruchu.
 *
 * Funkcje sa czyste i przyjmuja generator liczb losowych (RNG), dzieki czemu
 * sa w pelni testowalne.
 */

import { ATTRIBUTES, type Attribute } from "./rules";
import type { AgeOption, RaceDef } from "./types";

/** Generator liczb losowych w zakresie [0, 1). Domyslnie Math.random. */
export type Rng = () => number;

const defaultRng: Rng = Math.random;

/** Rzut koscia o podanej liczbie scian (1..sides). */
export function rollDie(sides: number, rng: Rng = defaultRng): number {
  return Math.floor(rng() * sides) + 1;
}

/** Rzut 2k10 (suma dwoch k10), zakres 2..20. */
export function roll2k10(rng: Rng = defaultRng): number {
  return rollDie(10, rng) + rollDie(10, rng);
}

/** Rzut k100 (1..100). */
export function rollK100(rng: Rng = defaultRng): number {
  return rollDie(100, rng);
}

/** Wynik rzutu na pojedyncza ceche. */
export interface CharacteristicRoll {
  /** Bazowa wartosc rasowa (np. +20). */
  base: number;
  /** Wynik rzutu 2k10 (2..20). */
  roll: number;
  /** Suma base + roll. */
  total: number;
}

/** Komplet rzutow na cechy danej rasy (w kolejnosci ATTRIBUTES). */
export type CharacteristicRolls = Record<Attribute, CharacteristicRoll>;

/** Wykonuje rzuty 2k10+baza dla wszystkich cech zgodnie z definicja rasy. */
export function rollRaceCharacteristics(
  race: RaceDef,
  rng: Rng = defaultRng
): CharacteristicRolls {
  const out = {} as CharacteristicRolls;
  for (const attr of ATTRIBUTES) {
    const base = race.characteristics[attr] ?? 0;
    const roll = roll2k10(rng);
    out[attr] = { base, roll, total: base + roll };
  }
  return out;
}

/** Bonus z cechy = cyfra dziesiatek (np. 37 -> 3). */
export function characteristicBonus(value: number): number {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n / 10);
}

/**
 * Oblicza Zywotnosc na podstawie bonusow.
 * Standardowo BS + 2xBWt + BSW; dla Niziolka (includeStrength=false) bez BS.
 */
export function computeWounds(
  strengthBonus: number,
  toughnessBonus: number,
  willpowerBonus: number,
  includeStrength: boolean
): number {
  const strPart = includeStrength ? strengthBonus : 0;
  return strPart + 2 * toughnessBonus + willpowerBonus;
}

/** Wyliczone tempo poruszania (Chod / Bieg) na podstawie Szybkosci. */
export interface MovementSteps {
  walk: number;
  run: number;
}

/** Chod = 2x Szybkosc, Bieg = 4x Szybkosc (Sz3=6/12, Sz4=8/16, Sz5=10/20). */
export function movementSteps(movement: number): MovementSteps {
  return { walk: movement * 2, run: movement * 4 };
}

// ---------------------------------------------------------------------------
// Wiek i wyglad (podrecznik podstawowy, s. 39-40)
// ---------------------------------------------------------------------------

/** Suma n kosci k10; `explode` = za kazda "10" dorzuca sie kolejna kosc (wzrost ludzi). */
export function rollK10s(count: number, rng: Rng = defaultRng, explode = false): number {
  let sum = 0;
  for (let left = count; left > 0; left--) {
    const r = rollDie(10, rng);
    sum += r;
    if (explode && r === 10) left++;
  }
  return sum;
}

/** Wzor "baza + Nk10". */
export interface DiceFormula {
  base: number;
  dice: number;
  /** Za kazda "10" dorzuc kolejna kosc. */
  explode?: boolean;
}

/** Wiek (s. 39) i wzrost w cm (s. 40) wg rasy. */
const APPEARANCE: Record<string, { age: DiceFormula; height: DiceFormula }> = {
  "Człowiek": { age: { base: 15, dice: 1 }, height: { base: 150, dice: 4, explode: true } },
  "Krasnolud": { age: { base: 15, dice: 10 }, height: { base: 130, dice: 2 } },
  "Wysoki elf": { age: { base: 30, dice: 10 }, height: { base: 180, dice: 3 } },
  "Leśny elf": { age: { base: 30, dice: 10 }, height: { base: 180, dice: 3 } },
  "Niziołek": { age: { base: 15, dice: 5 }, height: { base: 95, dice: 2 } }
};

export function ageFormula(race: string): DiceFormula | undefined {
  return APPEARANCE[race]?.age;
}

export function heightFormula(race: string): DiceFormula | undefined {
  return APPEARANCE[race]?.height;
}

export function rollFormula(f: DiceFormula, rng: Rng = defaultRng): number {
  return f.base + rollK10s(f.dice, rng, f.explode);
}

/** Zapis z danych: "120 + 9k10"; inny tekst -> undefined. */
export function parseFormula(text: string | undefined): DiceFormula | undefined {
  const m = /^(\d+) \+ (\d+)k10$/.exec((text ?? "").trim());
  return m ? { base: Number(m[1]), dice: Number(m[2]) } : undefined;
}

/** Zapis wzoru do pokazania, np. "15 + 5k10". */
export function formulaLabel(f: DiceFormula): string {
  return `${f.base} + ${f.dice}k10`;
}

type ColorRow = [number, number, string[]];

/** Kolejnosc kolumn w tabelach kolorow. */
const COLOR_COLUMNS = ["Człowiek", "Krasnolud", "Niziołek", "Wysoki elf", "Leśny elf"];

/** Kolor oczu, 2k10 (podrecznik podstawowy, s. 40). Kolumny jak COLOR_COLUMNS. */
const EYE_TABLE: ColorRow[] = [
  [2, 2, ["Dowolny wybór", "Czarny jak węgiel", "Jasnoszary", "Czarny jak smoła", "Koloru kości słoniowej"]],
  [3, 3, ["Zielony", "Szary jak ołów", "Szary", "Ametystowy", "Antracyt"]],
  [4, 4, ["Błękitny", "Stalowoszary", "Błękitny", "Akwamaryna", "Zielony jak bluszcz"]],
  [5, 7, ["Niebieski", "Niebieski", "Niebieski", "Szafirowy", "Zielony jak mech"]],
  [8, 11, ["Blady szary", "Brązowy jak ziemia", "Zielony", "Turkusowy", "Kasztanowy"]],
  [12, 14, ["Szary", "Ciemnobrązowy", "Orzechowy", "Szmaragdowy", "Kasztanowy"]],
  [15, 17, ["Brązowy", "Orzechowy", "Brązowy", "Bursztynowy", "Ciemnobrązowy"]],
  [18, 18, ["Orzechowy", "Zielony", "Miedziany", "Miedziany", "Jasnobrązowy"]],
  [19, 19, ["Ciemnobrązowy", "Ciemny miedziany", "Ciemnobrązowy", "Cytrynowożółty", "Złotobrązowy"]],
  [20, 20, ["Czarny", "Złoty", "Ciemnobrązowy", "Złoty", "Fiołkowy"]]
];

/** Kolor wlosow, 2k10 (podrecznik podstawowy, s. 40). Kolumny jak COLOR_COLUMNS. */
const HAIR_TABLE: ColorRow[] = [
  [2, 2, ["Biały", "Blond", "Biały", "Srebrnosiwy", "Brzozowobiały"]],
  [3, 3, ["Złoty blond", "Siwy", "Lniany", "Popielaty", "Blond"]],
  [4, 4, ["Rudoblond", "Jasny blond", "Rudawy", "Jasny blond", "Różowe złoto"]],
  [5, 7, ["Złoty", "Brązowy", "Złoty", "Miodowoblond", "Miodowoblond"]],
  [8, 11, ["Jasny brąz", "Miedziany", "Kasztanowy", "Żółty", "Brązowy"]],
  [12, 14, ["Ciemny brąz", "Brąz", "Rudy", "Miedziany blond", "Mahoniowy"]],
  [15, 17, ["Czarny", "Brąz", "Musztardowy", "Blond", "Ciemny brąz"]],
  [18, 18, ["Kasztanowy", "Ciemny brąz", "Migdałowy", "Migdałowy", "Sjena"]],
  [19, 19, ["Rudy", "Rudy brąz", "Czekoladowy", "Czerwony", "Hebanowy"]],
  [20, 20, ["Siwy", "Czarny", "Lukrecjowy", "Czarny", "Niebiesko-czarny"]]
];

/** Wynik tabeli oczu ludzi, przy ktorym kolor wymysla gracz. */
const ANY_COLOR = "Dowolny wybór";

function colorFor(table: ColorRow[], race: string, roll: number): string {
  const col = COLOR_COLUMNS.indexOf(race);
  return table.find(([min, max]) => roll >= min && roll <= max)?.[2][col] ?? "";
}

export const eyeColorFor = (race: string, roll: number): string => colorFor(EYE_TABLE, race, roll);
export const hairColorFor = (race: string, roll: number): string => colorFor(HAIR_TABLE, race, roll);

export interface ColorRoll {
  rolls: number[];
  /** Gotowy opis; "" = dowolny wybor gracza. */
  text: string;
}

/** Kolor oczu: elfy rzucaja dwa razy i lacza wyniki (s. 40). */
export function rollEyeColor(race: string, rng: Rng = defaultRng): ColorRoll {
  const rolls = race.endsWith("elf") ? [roll2k10(rng), roll2k10(rng)] : [roll2k10(rng)];
  const colors = [...new Set(rolls.map((r) => eyeColorFor(race, r)))];
  const text = colors.map((c, i) => (i ? c.toLowerCase() : c)).join(" i ");
  return { rolls, text: colors.includes(ANY_COLOR) ? "" : text };
}

export function rollHairColor(race: string, rng: Rng = defaultRng): ColorRoll {
  const roll = roll2k10(rng);
  return { rolls: [roll], text: hairColorFor(race, roll) };
}

// ---------------------------------------------------------------------------
// Opcje wieku (Dlugobrody, Starsi Asurow): wplyw na Przeznaczenie i Bohatera
// ---------------------------------------------------------------------------

export type AgeEffects = NonNullable<AgeOption["effects"]>;

/** Czy opcja zmienia wiek (dziedzictwo, np. Krew Aenariona, laczy sie z kazdym wiekiem). */
export const isAgeChoice = (o: AgeOption): boolean => o.kind !== "dziedzictwo";

/** Laczne efekty liczbowe wybranych opcji. */
export function mergeAgeEffects(options: AgeOption[]): AgeEffects {
  const out: AgeEffects = {};
  const addAll = (key: "characteristics" | "skills", values: Record<string, number> | undefined) => {
    for (const [k, v] of Object.entries(values ?? {})) out[key] = { ...out[key], [k]: (out[key]?.[k] ?? 0) + v };
  };
  for (const { effects: e } of options) {
    if (!e) continue;
    for (const key of ["fate", "resilience", "extraPoints", "xp"] as const) {
      if (e[key]) out[key] = (out[key] ?? 0) + e[key]!;
    }
    addAll("characteristics", e.characteristics);
    addAll("skills", e.skills);
    if (e.talents?.length) out.talents = [...(out.talents ?? []), ...e.talents];
  }
  return out;
}

const signed = (n: number): string => (n > 0 ? `+${n}` : `−${-n}`);

/** Co program policzyl z efektow opcji, np. ["Przeznaczenie −1", "talent Krew Aenariona"]. */
export function ageEffectLabels(e: AgeEffects): string[] {
  const named = (label: string, n: number | undefined) => (n ? [`${label} ${signed(n)}`] : []);
  return [
    ...named("Przeznaczenie", e.fate),
    ...named("Punkty Bohatera", e.resilience),
    ...named("Punkty Dodatkowe", e.extraPoints),
    ...Object.entries(e.characteristics ?? {}).flatMap(([c, n]) => named(c, n)),
    ...Object.entries(e.skills ?? {}).flatMap(([s, n]) => named(s, n)),
    ...[...new Set(e.talents ?? [])].map((t) => {
      const count = e.talents!.filter((x) => x === t).length;
      return `talent ${t}${count > 1 ? ` ×${count}` : ""}`;
    }),
    ...named("PD", e.xp)
  ];
}

/** Rasa po zmianie Punktow Dodatkowych z opcji wieku (pozostale wartosci bez zmian). */
export function raceWithAge(race: RaceDef, effects: AgeEffects | undefined): RaceDef {
  const extra = effects?.extraPoints ?? 0;
  if (!extra) return race;
  return { ...race, extraPoints: Math.max(0, race.extraPoints + extra) };
}

/**
 * Przeznaczenie i Bohater po rozdaniu puli: zmiana z opcji wieku. Brakujace
 * Przeznaczenie zabiera sie z Punktow Bohatera (Dlugobrodzi: przy 0 Przeznaczenia
 * obniza sie zamiast niego Punkty Bohatera).
 */
export function applyAgeLuck(
  fate: number,
  resilience: number,
  effects: AgeEffects | undefined
): { fate: number; resilience: number } {
  let f = fate + (effects?.fate ?? 0);
  let r = resilience + (effects?.resilience ?? 0);
  if (f < 0) {
    r += f;
    f = 0;
  }
  return { fate: f, resilience: Math.max(0, r) };
}

const luckChange = (effects: AgeEffects | undefined): number =>
  (effects?.fate ?? 0) + (effects?.resilience ?? 0) + (effects?.extraPoints ?? 0);

/** Opcje zmieniaja wspolna pule domowa: podreczniki tego nie rozstrzygaja (decyzja MG). */
export const homePoolNeedsRuling = (o: Pick<AgeOption, "effects" | "ruled">): boolean => !o.ruled && luckChange(o.effects) !== 0;

/** Zasady domowe: startowa pula Przeznaczenia po zmianach z opcji wieku (nie mniej niz 0). */
export function homeLuckPool(race: RaceDef, effects: AgeEffects | undefined): number {
  const change = luckChange(effects);
  const base = race.luckPool ?? race.fate + race.resilience + race.extraPoints - 1;
  return Math.max(0, base + change);
}
