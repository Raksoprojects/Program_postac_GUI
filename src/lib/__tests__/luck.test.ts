/** Pule Przeznaczenia/Bohatera/Szczescia i Stres w wariantach zasad. */

import { describe, it, expect, beforeAll, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { loadTestGameData } from "./loadData";
import { DataManager, defaultStats } from "../character";
import { adaptLuck, mergeLuck, splitLuck, stressLimit } from "../luck";
import * as gd from "../gameData";
import { readFieldForTest } from "./pdfFields";
import type { CharacterStats } from "../types";

const CTX = { heroFromModifiers: 0, luckTalent: 0 };
const stats = (s: Partial<CharacterStats>): CharacterStats => ({ ...defaultStats(), ...s });

beforeAll(loadTestGameData);
afterEach(() => gd.setRuleset("core"));

describe("laczenie puli (zasady domowe)", () => {
  it("Przeznaczenie + Bohater - 1, Szczescie + Determinacja - 1", () => {
    const { stats: s, note } = mergeLuck(stats({ fate: 3, fortune: 3, resilience: 3, resolve: 3 }), CTX);
    expect(s).toMatchObject({ fate: 5, fortune: 5, resilience: 0, resolve: 0, luckMode: "wspolne" });
    expect(note).toContain("Przeznaczenie 5");
  });

  it("wydane punkty zostaja wydane, talent Szczescie podnosi maksimum", () => {
    expect(mergeLuck(stats({ fate: 2, fortune: 0, resilience: 2, resolve: 1 }), CTX).stats).toMatchObject({ fate: 3, fortune: 0 });
    expect(mergeLuck(stats({ fate: 2, fortune: 4, resilience: 2, resolve: 2 }), { ...CTX, luckTalent: 2 }).stats).toMatchObject({ fate: 3, fortune: 5 });
    expect(mergeLuck(stats({ fate: 2, fortune: 9, resilience: 2, resolve: 2 }), CTX).stats.fortune).toBe(3);
  });

  it("nie odejmuje drugi raz: pula juz wspolna, stary zapis bez Bohatera, pusta karta", () => {
    const once = mergeLuck(stats({ fate: 3, fortune: 3, resilience: 3, resolve: 3 }), CTX).stats;
    expect(mergeLuck(once, CTX)).toEqual({ stats: once, note: "" });
    expect(mergeLuck(stats({ fate: 3, fortune: 2 }), CTX)).toMatchObject({ stats: { fate: 3, fortune: 2 }, note: "" });
    expect(mergeLuck(stats({ luckMode: "osobne" }), CTX)).toMatchObject({ stats: { fate: 0, fortune: 0 }, note: "" });
  });

  it("Bohater tylko z modyfikatora w starym zapisie domowym nie zabiera punktu", () => {
    const { stats: s } = mergeLuck(stats({ fate: 4, fortune: 5, resilience: 1 }), { ...CTX, heroFromModifiers: 1 });
    expect(s).toMatchObject({ fate: 5, fortune: 5 });
  });

  it("elf z zasad podrecznika bez Bohatera tez traci 1 (osobne pule)", () => {
    expect(mergeLuck(stats({ fate: 2, fortune: 2, luckMode: "osobne" }), CTX).stats).toMatchObject({ fate: 1, fortune: 1 });
  });
});

describe("powrot do osobnych puli", () => {
  it("przywraca podzial i przenosi zmiany z zasad domowych", () => {
    const start = stats({ fate: 3, fortune: 2, resilience: 3, resolve: 1, luckMode: "osobne" });
    const merged = mergeLuck(start, CTX).stats;
    expect(splitLuck(merged, CTX).stats).toEqual(start);
    // W zasadach domowych wydano 1 Przeznaczenie i 2 Szczescia.
    const used = { ...merged, fate: merged.fate - 1, fortune: merged.fortune - 2 };
    expect(splitLuck(used, CTX).stats).toMatchObject({ fate: 2, resilience: 3, fortune: 0, resolve: 1 });
  });

  it("modyfikator z Bohaterem zmieniony w zasadach domowych wraca do Bohatera", () => {
    const start = stats({ fate: 3, fortune: 3, resilience: 2, resolve: 2, luckMode: "osobne" });
    const merged = mergeLuck(start, CTX).stats;
    const on = { ...merged, fate: merged.fate + 1, fortune: merged.fortune + 1 };
    expect(splitLuck(on, { ...CTX, heroFromModifiers: 1 }).stats).toMatchObject({ fate: 3, fortune: 3, resilience: 3, resolve: 3 });
    const withMod = mergeLuck({ ...start, resilience: 3, resolve: 3 }, { ...CTX, heroFromModifiers: 1 }).stats;
    const off = { ...withMod, fate: withMod.fate - 1, fortune: withMod.fortune - 1 };
    expect(splitLuck(off, CTX).stats).toMatchObject({ fate: 3, fortune: 3, resilience: 2, resolve: 2 });
  });

  it("postac z zasad domowych: suma puli wraca do rozdania, tam i z powrotem bez strat", () => {
    const home = stats({ fate: 5, fortune: 5, luckMode: "wspolne" });
    const core = splitLuck(home, CTX).stats;
    expect(core).toMatchObject({ fate: 6, resilience: 0, fortune: 6, luckMode: "osobne" });
    expect(adaptLuck(core, true, CTX).stats).toMatchObject({ fate: 5, fortune: 5 });
  });
});

describe("postac w programie", () => {
  const old = (over: Record<string, unknown> = {}) => ({
    character_name: "Stara",
    attributes: Object.fromEntries(
      ["WW", "US", "S", "Wt", "I", "Zw", "Zr", "Int", "SW", "Ogd"].map((c) => [
        c,
        { initial: c === "SW" ? 42 : 35, advanced: 0, current: c === "SW" ? 42 : 35, base_advanced: 0, is_new: false, profession_available: false }
      ])
    ),
    stats: { wounds: 12, movement: 4, fate: 3, fortune: 3, resilience: 3, resolve: 3, motivation: "" },
    ...over
  });

  it("stary JSON: domowe przelicza raz, podstawowe zostawia Bohatera", () => {
    const core = new DataManager();
    core.fromDict(old() as never);
    expect(core.stats).toMatchObject({ fate: 3, fortune: 3, resilience: 3, resolve: 3 });
    expect(core.luckNote).toBe("");

    gd.setRuleset("domowe");
    const dm = new DataManager();
    dm.fromDict(old() as never);
    expect(dm.stats).toMatchObject({ fate: 5, fortune: 5, resilience: 0, resolve: 0 });
    expect(dm.luckNote).not.toBe("");
    const again = new DataManager();
    again.loadFromJson(dm.toJson());
    expect(again.stats).toEqual(dm.stats);
    expect(again.luckNote).toBe("");
  });

  it("prog Stresu = BSW + BInt", () => {
    expect(stressLimit(4, 3)).toBe(7);
    const dm = new DataManager();
    dm.fromDict(old() as never);
    expect(dm.luckStats().stressMax).toBe(7);
    // [dom] Odpornosc Psychiczna podnosi prog o liczbe wykupien.
    const base = { is_new: false, profession_available: false };
    dm.fromDict({ ...(old() as object), talents: { "Odporność Psychiczna": { advances: 2, base_advances: 2, ...base } } } as never);
    expect(dm.luckStats().stressMax).toBe(9);
  });

  it("[dom] talenty z LAWhammera maja zrodlo domowe, a Mistrz Splatania podpowiada Wiatry", () => {
    for (const n of ["Mistrz Splatania (Aqshy)", "Przebłagujący", "Bankier", "Gwiazdor (Śpiewanie)", "Wybawca"]) expect(gd.talentSourceGroup(n), n).toBe("domowe");
    expect(gd.specializationSuggestions("Mistrz Splatania")).toEqual(gd.specializationSuggestions("Splatanie Magii"));
    expect(gd.specializationSuggestions("Mistrz Splatania")).toContain("Aqshy");
    // Talenty na wzor umiejetnosci grupowych podpowiadaja jej specjalizacje.
    expect(gd.specializationSuggestions("Fałszerz")).toEqual(gd.specializationSuggestions("Sztuka"));
    expect(gd.specializationSuggestions("Gwiazdor")).toEqual(gd.specializationSuggestions("Występy"));
    expect(gd.specializationSuggestions("Talent Muzyczny")).toEqual(gd.specializationSuggestions("Muzyka"));
    for (const t of ["Sztuka", "Występy", "Muzyka"]) expect(gd.specializationSuggestions(t).length, t).toBeGreaterThan(2);
  });

  it("karta PDF w zasadach domowych: prog w polu Bohatera, obecny Stres w polu Determinacji", async () => {
    gd.setRuleset("domowe");
    const template = new Uint8Array(
      readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../../public/data/empty_card.pdf"))
    );
    const dm = new DataManager();
    dm.fromDict(old() as never);
    dm.stats.stress = 2;
    const bytes = await dm.exportToPdf(template);
    expect(await readFieldForTest(bytes, "Punkty BohateraRow1")).toBe("7");
    expect(await readFieldForTest(bytes, "Punkty Determinacji")).toBe("2");

    const back = new DataManager();
    expect(await back.loadFromPdf(bytes)).toBe(true);
    expect(back.stats).toMatchObject({ fate: 5, fortune: 5, stress: 2, resilience: 0, resolve: 0 });
    expect(back.luckNote).toBe("");
  }, 30000);

  it("karta z zasad podrecznika wczytana w domowych zostaje przeliczona", async () => {
    const template = new Uint8Array(
      readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../../public/data/empty_card.pdf"))
    );
    const dm = new DataManager();
    dm.fromDict(old() as never);
    const bytes = await dm.exportToPdf(template);
    gd.setRuleset("domowe");
    const back = new DataManager();
    expect(await back.loadFromPdf(bytes)).toBe(true);
    expect(back.stats).toMatchObject({ fate: 5, fortune: 5, stress: 0, resilience: 0, resolve: 0 });
  }, 30000);
});
