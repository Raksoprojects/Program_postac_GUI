/**
 * Pule Przeznaczenia i Bohatera w wariantach zasad.
 *
 *  - Podrecznik i Pod Bronia ("osobne"): Przeznaczenie/Szczescie oraz Bohater/Determinacja.
 *  - Zasady domowe ("wspolne"): Bohatera i Determinacji nie ma. Przeznaczenie =
 *    Przeznaczenie + Bohater - 1; Szczescie przejmuje Determinacje w ten sam sposob
 *    (Szczescie + Determinacja - 1, najwyzej do maksimum). Na ich miejscu jest Stres.
 *
 * Funkcje sa czyste: dostaja statystyki i zwracaja nowe wraz z notka do historii.
 */

import type { CharacterStats } from "./types";

/** Co postac ma w danej chwili (zapisane w `stats.luckMode`). */
export type LuckMode = "osobne" | "wspolne";

/** Dane postaci potrzebne do przeliczenia puli. */
export interface LuckContext {
  /** Suma Punktow Bohatera z aktywnych modyfikatorow (np. przemiana w wampira). */
  heroFromModifiers: number;
  /** Wykupienia talentu Szczescie (podnosza maksimum Punktow Szczescia). */
  luckTalent: number;
}

export interface LuckChange {
  stats: CharacterStats;
  /** Opis przeliczenia do historii postaci ("" = nic sie nie zmienilo). */
  note: string;
}

const atLeast0 = (n: number): number => Math.max(0, n);

/** Prog Stresu: Bonus z Sily Woli + Bonus z Inteligencji (HR-003). */
export function stressLimit(willpowerBonus: number, intelligenceBonus: number): number {
  return atLeast0(willpowerBonus) + atLeast0(intelligenceBonus);
}

/** Osobne pule -> wspolna (zasady domowe). Zapamietuje podzial, zeby dalo sie wrocic. */
export function mergeLuck(stats: CharacterStats, ctx: LuckContext): LuckChange {
  if (stats.luckMode === "wspolne") return { stats, note: "" };
  const { fate, fortune, resilience, resolve } = stats;
  // Zapis sprzed wprowadzenia `luckMode`: bez wlasnych Punktow Bohatera pula jest juz wspolna
  // (tak zapisywal ja kreator w zasadach domowych), wiec nie odejmujemy 1 drugi raz.
  const separate = stats.luckMode === "osobne" || resilience - ctx.heroFromModifiers > 0;
  const minus = separate && fate + resilience > 0 ? 1 : 0;
  const newFate = atLeast0(fate + resilience - minus);
  const newFortune = Math.min(atLeast0(fortune + resolve - minus), newFate + ctx.luckTalent);
  const out: CharacterStats = {
    ...stats,
    fate: newFate,
    fortune: separate || resolve ? newFortune : fortune,
    resilience: 0,
    resolve: 0,
    luckMode: "wspolne"
  };
  if (separate) {
    out.luckSplit = { fate, fortune, resilience, resolve, mergedFate: out.fate, mergedFortune: out.fortune, heroMods: ctx.heroFromModifiers };
  }
  const changed = minus > 0 || resilience > 0 || resolve > 0;
  return {
    stats: out,
    note: changed
      ? `Przeznaczenie ${fate}, Bohater ${resilience} → Przeznaczenie ${out.fate}; ` +
        `Szczęście ${fortune}, Determinacja ${resolve} → Szczęście ${out.fortune}`
      : ""
  };
}

/** Odejmuje/dodaje zmiane do pary pul: najpierw pierwsza, niedobor z drugiej. */
function shift(first: number, second: number, delta: number): [number, number] {
  const a = first + delta;
  return a >= 0 ? [a, second] : [0, atLeast0(second + a)];
}

/** Wspolna pula -> osobne (powrot do zasad podrecznika). */
export function splitLuck(stats: CharacterStats, ctx: LuckContext): LuckChange {
  if (stats.luckMode !== "wspolne") return { stats, note: "" };
  const { luckSplit, ...rest } = stats;
  if (luckSplit) {
    // Modyfikator z Punktami Bohatera wlaczony (wylaczony) po polaczeniu pul zmienia Bohatera
    // i Determinacje; pozostale zmiany przechodza na Przeznaczenie i Szczescie.
    const hero = ctx.heroFromModifiers - (luckSplit.heroMods ?? ctx.heroFromModifiers);
    const [fate, resilience] = shift(luckSplit.fate, atLeast0(luckSplit.resilience + hero), stats.fate - luckSplit.mergedFate - hero);
    const [fortune, resolve] = shift(luckSplit.fortune, atLeast0(luckSplit.resolve + hero), stats.fortune - luckSplit.mergedFortune - hero);
    return {
      stats: { ...rest, fate, fortune, resilience, resolve, luckMode: "osobne" },
      note: `Przywrócono Przeznaczenie ${fate}, Bohater ${resilience}, Szczęście ${fortune}, Determinacja ${resolve}`
    };
  }
  // Postac stworzona w zasadach domowych: podzial wybiera gracz, tu tylko suma pul (+1).
  const total = stats.fate > 0 ? stats.fate + 1 : 0;
  const resilience = Math.min(atLeast0(ctx.heroFromModifiers), total);
  const fate = total - resilience;
  const fortune = Math.min(stats.fortune + (total ? 1 : 0), fate + ctx.luckTalent);
  return {
    stats: { ...rest, fate, fortune, resilience, resolve: resilience, luckMode: "osobne" },
    note: total
      ? `Przeznaczenie ${stats.fate} → ${total} punktów do podziału między Przeznaczenie i Bohatera (zakładka Cechy)`
      : ""
  };
}

/** Dopasowuje pule postaci do wariantu zasad. */
export function adaptLuck(stats: CharacterStats, merged: boolean, ctx: LuckContext): LuckChange {
  return merged ? mergeLuck(stats, ctx) : splitLuck(stats, ctx);
}
