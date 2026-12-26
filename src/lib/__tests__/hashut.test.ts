import { beforeAll, describe, expect, it } from "vitest";
import { loadTestGameData } from "./loadData";
import { getPrayersData, getSpellsData } from "../gameData";
import { magicProfile, spellAvailability } from "../magic";

/** Warriors of Chaos s. 46: co obejmuje Magia Chaosu (Hashut). */
describe("Magia Chaosu (Hashut)", () => {
  beforeAll(() => loadTestGameData());
  const allowed = (talents: string[], lore: string) => {
    const spells = getSpellsData();
    const spell = spells.spells.find((s) => s.lore === lore)!;
    return spellAvailability(spell, magicProfile(talents, spells, getPrayersData()), spells).allowed;
  };

  it("daje zaklecia Tradycji, proste zaklecia Hashuta, Tajemne i Tajemne Chaosu", () => {
    for (const lore of ["Hashuta", "Prosta (Hashut)", "Tajemna", "Tajemna Chaosu"]) {
      expect(allowed(["Magia Chaosu (Hashut)"], lore), lore).toBe(true);
    }
  });

  it("nie daje zwyklej Magii Prostej ani innych Tradycji", () => {
    for (const lore of ["Prosta", "Nurgla", "Ognia"]) {
      expect(allowed(["Magia Chaosu (Hashut)"], lore), lore).toBe(false);
    }
  });

  it("znani patroni nie trafiaja do nierozpoznanych, nieznany trafia", () => {
    const un = (t: string) => magicProfile([t], getSpellsData(), getPrayersData()).unresolved;
    for (const g of ["Nurgle", "Slaanesh", "Tzeentch", "Hashut"]) expect(un(`Magia Chaosu (${g})`), g).toEqual([]);
    expect(un("Magia Chaosu (Nikt)")).toEqual(["Magia Chaosu (Nikt)"]);
  });

  it("inny patron nie daje zaklec Hashuta", () => {
    expect(allowed(["Magia Chaosu (Nurgle)"], "Hashuta")).toBe(false);
    expect(allowed(["Magia Prosta"], "Prosta (Hashut)")).toBe(false);
  });
});
