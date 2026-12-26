/**
 * Scenariusz z karty Thorriego na przykladowych kartach (zwykla, MAGIA):
 * krasnolud z Bronia Biala (Podstawowa) i (Dwureczna), kolczuga z runa.
 */

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { loadTestGameData } from "./loadData";
import { DataManager } from "../character";
import * as gd from "../gameData";
import { armourFromDef, weaponFromDef } from "../equipment";

const dataDir = resolve(dirname(fileURLToPath(import.meta.url)), "../../../public/data");
const CARDS = ["Zaawansowana_karta_postaci_zwykła.pdf", "Zaawansowana_karta_postaci_MAGIA.pdf"].filter((f) =>
  existsSync(resolve(dataDir, f))
);

beforeAll(loadTestGameData);

/** Profesja z wyborem "albo" dla Broni Bialej na poziomie 1. */
function careerWithMeleeChoice(): { name: string; scheme: string } | null {
  for (const name of gd.allProfessionNames()) {
    const s = gd.getProfession(name)!.levels[0].skills.find((x) => /^Broń Biała \([^)]*albo[^)]*\)$/.test(x));
    if (s) return { name, scheme: s };
  }
  return null;
}

describe.each(CARDS)("Thorri na karcie %s", (card) => {
  it("zapis i wczytanie: opis, magia kolczugi, pytanie o wybor 'albo'", async () => {
    const career = careerWithMeleeChoice();
    expect(career).not.toBeNull();
    const info = (await import("../specialization")).parseSpecialization(career!.scheme);

    const dm = new DataManager();
    expect(await dm.loadFromPdf(new Uint8Array(readFileSync(resolve(dataDir, card))))).toBe(true);
    dm.characterName = "Thorri";
    dm.characterSpecies = "Krasnolud";
    dm.details = { age: "87", ambitionShort: "Odzyskać topór dziadka" };
    dm.setCurrentCareer(career!.name, 1);
    for (const opt of info.options) dm.addSkill(`${info.base} (${opt})`, "WW", 30, 5);
    dm.weapons.push(weaponFromDef("Młot bojowy", gd.getWeaponsData().melee["Młot bojowy"], "melee"));
    dm.armour.push({ ...armourFromDef("Kolczuga", gd.getWeaponsData().armour["Kolczuga"]), magic: "Runa Kamienia" });
    const bytes = await dm.exportToPdf();

    const back = new DataManager();
    expect(await back.loadFromPdf(bytes)).toBe(true);
    expect(back.characterName).toBe("Thorri");
    expect(back.details).toMatchObject({ age: "87", ambitionShort: "Odzyskać topór dziadka" });
    expect(back.armour[0]).toMatchObject({ name: "Kolczuga", magic: "Runa Kamienia", qualities: ["Giętka"] });
    expect(back.weapons[0].qualities).toEqual(["Ogłuszający albo Przebijający"]);
    // Obie opcje posiadane - wybor nie jest zgadywany.
    const dev = gd.getCareerDevelopable(back.currentCareer, back.currentCareerLevel, back.talents, back.professionChoices, back.skills);
    expect(back.currentCareer).toBe(career!.name);
    expect(back.careerPath.map((s) => [s.profession, s.level])).toEqual([[career!.name, 1]]);
    expect(dev.skillSlots.map((s) => s.scheme)).toContain(career!.scheme);
    // Nic spoza bazy do sprostowania.
    expect(back.unmatchedPdfItems()).toEqual([]);
  }, 60000);
});
