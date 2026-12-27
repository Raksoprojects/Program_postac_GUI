/**
 * Klatwa Kamienia czarnoksieznikow Hashuta (Warriors of Chaos, s. 46).
 * Kazde poznane zaklecie Hashuta zapamietuje swoja kare (SpellEntry.curse),
 * a modyfikator postaci jest ich suma - cofniecie zaklecia oddaje dokladnie to,
 * co zabralo. Funkcje czyste - bez stanu.
 */

import type { CharacterModifier, SpellCurse, SpellEntry } from "./types";

/** Staly identyfikator modyfikatora liczonego z zaklec. */
export const STONE_CURSE_ID = "klatwa-kamienia";

/** Kara do Zwinnosci za zaklecie: Tradycja Hashuta 5, proste Hashuta 1. */
const AGILITY_COST: Record<string, number> = { Hashuta: 5, "Prosta (Hashut)": 1 };

/** Czy zaklecia tej tradycji podlegaja Klatwie Kamienia. */
export function isCursedLore(lore: string): boolean {
  return lore in AGILITY_COST;
}

/** Kara za nowe zaklecie przy danej Zwinnosci (bez obciecia do 0). */
export function spellCurse(lore: string, agility: number): SpellCurse | null {
  if (!isCursedLore(lore)) return null;
  return { agility: AGILITY_COST[lore], movement: agility <= 0 ? 1 : 0 };
}

/** Czy nastepne zaklecie obrociloby postac w kamien (Szybkosc ponizej 0). */
export function wouldTurnToStone(lore: string, agility: number, movement: number): boolean {
  return isCursedLore(lore) && agility <= 0 && movement <= 0;
}

/** PP kamiennej skory: Zw 0 - etap 1, kazda utrata Szybkosci - etap wyzej (najwyzej 4). */
export function stoneArmour(stage: number): Record<string, number> {
  const s = Math.min(4, stage);
  const out: Record<string, number> = {};
  ["nogi", "korpus", "ramiona", "głowa"].forEach((loc, i) => {
    if (s - i > 0) out[loc] = s - i;
  });
  return out;
}

/**
 * Modyfikator z zaklec z zapisana kara; null, gdy takich nie ma.
 * `agility` = Zwinnosc postaci bez Klatwy.
 */
export function stoneCurseModifier(
  spells: SpellEntry[],
  agility: number,
  prev?: CharacterModifier
): CharacterModifier | null {
  const cursed = spells.filter((s) => s.curse);
  if (!cursed.length) return null;
  const lost = cursed.reduce((n, s) => n + (s.curse?.agility ?? 0), 0);
  const slowed = cursed.reduce((n, s) => n + (s.curse?.movement ?? 0), 0);
  const stage = slowed > 0 ? slowed + 1 : agility - lost <= 0 ? 1 : 0;
  return {
    id: STONE_CURSE_ID,
    name: "Klątwa Kamienia",
    category: "Klątwa",
    description:
      "Liczona z poznanych zaklęć Hashuta: zaklęcie Tradycji −5 Zw, proste −1 Zw. Gdy Zw spadnie do 0, każde kolejne zaklęcie dodatkowo obniża Szybkość o 1, a kamienna skóra daje PP. Szybkość poniżej 0 oznacza przemianę w posąg.",
    source: "Warriors of Chaos (nieoficjalny) s. 46",
    active: prev?.active ?? true,
    characteristics: { Zw: -lost },
    ...(slowed ? { movement: -slowed } : {}),
    ...(stage ? { locationArmour: stoneArmour(stage) } : {})
  };
}
