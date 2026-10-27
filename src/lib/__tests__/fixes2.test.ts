/**
 * Wybory "albo" przy kilku posiadanych opcjach, magia i cechy broni/pancerza
 * z karty, opis postaci w PDF.
 */

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { loadTestGameData } from "./loadData";
import { DataManager } from "../character";
import * as gd from "../gameData";
import { armourFromPdfRow, weaponFromPdfRow, canonicalQuality } from "../equipment";

const here = dirname(fileURLToPath(import.meta.url));
const emptyPdf = resolve(here, "../../../public/data/empty_card.pdf");

beforeAll(loadTestGameData);

describe("wybor 'albo' przy kilku posiadanych opcjach", () => {
  it("jedna posiadana opcja - rozstrzygniete; obie - slot do decyzji", () => {
    const scheme = "Broń Biała (Podstawowa albo Dwuręczna)";
    const one = gd.resolveSchemeEntry("Żołnierz", 1, scheme, {}, { "Broń Biała (Dwuręczna)": {} });
    expect(one).toEqual({ name: "Broń Biała (Dwuręczna)" });
    const both = gd.resolveSchemeEntry("Żołnierz", 1, scheme, {}, { "Broń Biała (Dwuręczna)": {}, "Broń Biała (Podstawowa)": {} });
    expect(both.slot?.scheme).toBe(scheme);
    // Zapamietany wybor gracza ma pierwszenstwo.
    const key = gd.choiceSlotKey("Żołnierz", 1, scheme);
    expect(gd.resolveSchemeEntry("Żołnierz", 1, scheme, { [key]: "Broń Biała (Dwuręczna)" }, {}).name).toBe("Broń Biała (Dwuręczna)");
  });
});

describe("bron i pancerz z karty: magia i cechy", () => {
  it("runa w nazwie albo w cechach -> magia; cechy w zapisie z katalogu", () => {
    const a = armourFromPdfRow({ name: "Kolczuga z Runą Kamienia", locations: "", enc: "", ap: "", qualities: "giętka", worn: true });
    expect(a).toMatchObject({ ap: 2, locations: ["ramiona", "korpus"], magic: "Runą Kamienia", qualities: ["Giętka"], enc: "3" });
    const b = armourFromPdfRow({ name: "Kolczuga", locations: "ramiona, korpus", enc: "3", ap: "2", qualities: "Giętka, Runa Kamienia", worn: true });
    expect(b).toMatchObject({ magic: "Runa Kamienia", qualities: ["Giętka"] });
    const m = weaponFromPdfRow({ name: "Młot bojowy", group: "Dwuręczna", enc: "3", reach: "Średnia", damage: "+9", qualities: "ogluszajacy, powolny", carried: true });
    expect(m.qualities).toEqual(["Ogłuszający"]);
    expect(m.flaws).toEqual(["Powolny"]);
    expect(canonicalQuality("tarcza 2")).toBe("Tarcza 2");
    expect(canonicalQuality("Nieznana Cecha")).toBe("Nieznana Cecha");
  });

  it("nierozpoznana cecha trafia do sprostowania i daje sie dopasowac", () => {
    const dm = new DataManager();
    dm.createNewCharacter("A");
    dm.weapons.push(weaponFromPdfRow({ name: "Miecz", group: "Podstawowa", enc: "1", reach: "", damage: "+7", qualities: "Szybkki", carried: true }));
    const items = dm.unmatchedPdfItems().filter((i) => i.kind === "quality");
    expect(items).toEqual([{ kind: "quality", name: "Szybkki", index: 0, owner: "weapon" }]);
    expect(gd.suggestMatches("quality", "Szybkki")[0]).toBe("Szybka");
    expect(dm.matchPdfItem(items[0], "Szybka")).toBe(true);
    expect(dm.weapons[0].qualities).toEqual(["Szybka"]);
  });
});

describe("dane z dodatkow: Zaklinanie Run, pancerze i bron", () => {
  it("Kowal Run ma Zaklinanie Run (SW); Wykuwanie Run = Kowalstwo Run", () => {
    expect(gd.getProfession("Kowal Run")!.levels[0].skills).toContain("Zaklinanie Run");
    expect(gd.skillBaseAttr("Zaklinanie Run")).toBe("SW");
    expect(gd.canonicalSkillName("wykuwanie run")).toBe("Kowalstwo Run");
    expect(gd.skillBaseAttr("Runotwórstwo")).toBe("Zr");
  });

  it("kolczy fartuch, gromril, ithilmar, bron inzynieryjna", () => {
    const c = gd.getWeaponsData();
    expect(c.armour["Spódnica Kolcza"]).toMatchObject({ locations: ["nogi"], ap: 2, enc: "2" });
    expect(c.armour["Gromrilowy napierśnik"].qualities).toContain("Wytrzymały 4");
    expect(c.armour["Ithilmarowy hełm"].ap).toBe(2);
    expect(c.melee["Topór zębaty"].group).toBe("Inżynieryjna");
    expect(c.ranged["Bomba"].qualities).toContain("Odłamkowa 5");
    const a = armourFromPdfRow({ name: "Kolczy Fartuch", locations: "", enc: "", ap: "", qualities: "", worn: true });
    expect(a).toMatchObject({ locations: ["nogi"], ap: 2, enc: "2" });
  });
});

describe("opis postaci", () => {
  it.runIf(existsSync(emptyPdf))("wiek, wyglad, ambicje: zapis na karte i odczyt", async () => {
    const dm = new DataManager();
    dm.createNewCharacter("Thorri");
    dm.characterSpecies = "Krasnolud";
    dm.details = { age: "87", hair: "Rude", ambitionShort: "Pomścić brata" };
    const out = await dm.exportToPdf(new Uint8Array(readFileSync(emptyPdf)));
    const back = new DataManager();
    expect(await back.loadFromPdf(out)).toBe(true);
    expect(back.details).toMatchObject({ age: "87", hair: "Rude", ambitionShort: "Pomścić brata" });
    expect(back.characterSpecies).toBe("Krasnolud");
    const json = new DataManager();
    json.fromDict(JSON.parse(JSON.stringify(back.toDict())));
    expect(json.details.age).toBe("87");
  }, 60000);
});
