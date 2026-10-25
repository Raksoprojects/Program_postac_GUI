/**
 * Poprawki: dopasowanie nazw bez polskich znakow, awans profesji jako zmiana
 * oczekujaca (cofniecie), blokada awansu na ta sama profesje, zatwierdzanie
 * po autozapisie, zasady testu broni, import broni i pancerza z karty PDF.
 */

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { loadTestGameData } from "./loadData";
import { DataManager } from "../character";
import * as gd from "../gameData";
import { PendingEngine } from "../pending";
import { advanceCareer } from "../career";
import { armourFromDef, weaponFromDef, weaponFromPdfRow, armourFromPdfRow, weaponTestFor } from "../equipment";

const here = dirname(fileURLToPath(import.meta.url));
const emptyPdf = resolve(here, "../../../public/data/empty_card.pdf");

beforeAll(loadTestGameData);

describe("nazwy: wielkosc liter i polskie znaki", () => {
  it("talenty i umiejetnosci w zapisie z bazy", () => {
    expect(gd.canonicalTalentName("odpornosc na magie")).toBe("Odporność na Magię");
    expect(gd.canonicalTalentName("magia tajemna (ognia)")).toBe("Magia Tajemna (Ognia)");
    expect(gd.canonicalTalentName("Wyczulony zmysl (wzrok)")).toBe("Wyczulony Zmysł (Wzrok)");
    expect(gd.canonicalSkillName("jezyk (bretonski)")).toBe("Język (Bretoński)");
    expect(gd.canonicalSkillName("WIEDZA (medycyna)")).toBe("Wiedza (Medycyna)");
    expect(gd.canonicalSkillName("Atletyka")).toBe("Atletyka");
    expect(gd.canonicalTalentName("Zupełnie Nowy Talent")).toBe("Zupełnie Nowy Talent");
    expect(gd.getTalent("twardziel")?.description).toBeTruthy();
    expect(gd.skillBaseAttr("wiedza (medycyna)")).toBe("Int");
  });

  it("stara nazwa profesji z literowka nadal sie wczytuje", () => {
    expect(gd.resolveProfessionName("Łucznicza")).toBe("Łuczniczka");
  });
});

describe("awans profesji i cofniecie zmian", () => {
  const setup = () => {
    const dm = new DataManager();
    dm.createNewCharacter("Test");
    dm.setCurrentCareer("Inżynier", 1);
    const engine = new PendingEngine(dm);
    return { dm, engine };
  };

  it("cofniecie przywraca profesje i PD (bez ujemnych PD)", () => {
    const { dm, engine } = setup();
    // Scenariusz zgloszenia: PD ustawione (zmiana oczekujaca) -> awans -> Cofnij.
    engine.changeExperience(300);
    const r = advanceCareer(dm, engine, "Żołnierz", 1);
    expect(r.ok).toBe(true);
    expect(dm.currentCareer).toBe("Żołnierz");
    engine.revert();
    expect(dm.currentCareer).toBe("Inżynier");
    expect(dm.careerPath.map((s) => s.profession)).toEqual(["Inżynier"]);
    expect(dm.experience.available).toBe(0);
  });

  it("zatwierdzenie awansu przenosi koszt do wydanych", () => {
    const { dm, engine } = setup();
    dm.experience = { available: 500, spent: 0, total: 500 };
    const r = advanceCareer(dm, engine, "Żołnierz", 1);
    engine.confirm();
    expect(dm.experience).toEqual({ available: 500 - r.cost, spent: r.cost, total: 500 });
  });

  it("nie da sie awansowac na te sama profesje na tym samym poziomie", () => {
    const { dm, engine } = setup();
    dm.experience = { available: 500, spent: 0, total: 500 };
    expect(advanceCareer(dm, engine, "Inżynier", 1)).toMatchObject({ ok: false, reason: "same" });
    expect(advanceCareer(dm, engine, "inzynier", 1)).toMatchObject({ ok: false, reason: "same" });
    expect(dm.experience.available).toBe(500);
    expect(advanceCareer(dm, engine, "Inżynier", 2).ok).toBe(true);
  });

  it("zatwierdzenie po autozapisie: wydane PD i brak znacznikow 'nowa'", () => {
    const dm = new DataManager();
    dm.createNewCharacter("A");
    dm.experience = { available: 50, spent: 0, total: 100 };
    dm.addSkill("Atletyka", "Zw", 30, 0, true);
    dm.finalizePending(50);
    expect(dm.experience).toEqual({ available: 50, spent: 50, total: 100 });
    expect(dm.skills["Atletyka"].is_new).toBe(false);
  });
});

describe("bron: zasady testu (s. 297)", () => {
  const w = (name: string) => {
    const c = gd.getWeaponsData();
    return c.melee[name] ? weaponFromDef(name, c.melee[name], "melee") : weaponFromDef(name, c.ranged[name], "ranged");
  };
  it("biala bez specjalizacji - WW bez Zalet; zasiegowa - nie mozna strzelac", () => {
    const dm = new DataManager();
    dm.createNewCharacter("Test");
    const t1 = weaponTestFor(dm, w("Korbacz"));
    expect(t1).toMatchObject({ canUse: true, trained: false, value: dm.attributes.WW.current });
    expect(t1.note).toMatch(/Niebezpieczna/);
    expect(weaponTestFor(dm, w("Kusza"))).toMatchObject({ canUse: false });
    dm.addSkill("Broń Zasięgowa (Prochowa)", "US", 30, 5);
    expect(weaponTestFor(dm, w("Pistolet samopowtarzalny"))).toMatchObject({ canUse: true, trained: false });
    dm.addSkill("broń zasięgowa (kusza)", "US", 30, 5);
    expect(weaponTestFor(dm, w("Kusza"))).toMatchObject({ canUse: true, trained: true });
  });

  it("Obrazenia i Obciazenie wg tabel podstawki", () => {
    expect(w("Kusza")).toMatchObject({ damage: 9, sb: false });
    expect(w("Korbacz")).toMatchObject({ damage: 5, sb: true });
    expect(armourFromDef("Kolczuga", gd.getWeaponsData().armour["Kolczuga"]).enc).toBe("3");
    expect(gd.getWeaponsData().ranged["Kusza"].note ?? "").not.toMatch(/możesz testować/);
  });
});

describe("pdf: import broni i pancerza", () => {
  it("wiersz karty -> bron/pancerz (katalog jako uzupelnienie)", () => {
    const m = weaponFromPdfRow({ name: "miecz", group: "Podstawowa", enc: "1", reach: "Średnia", damage: "+7", qualities: "", carried: true });
    expect(m).toMatchObject({ kind: "melee", damage: 4, sb: true });
    const own = weaponFromPdfRow({ name: "Kij bojowy", group: "Drzewcowa", enc: "2", reach: "Długa", damage: "+BS+4", qualities: "Ogłuszający", carried: false });
    expect(own).toMatchObject({ kind: "melee", damage: 4, sb: true, qualities: ["Ogłuszający"], carried: false });
    const bow = weaponFromPdfRow({ name: "Łuk mój", group: "Łuk", enc: "2", reach: "50", damage: "+BS+3", qualities: "", carried: true });
    expect(bow.kind).toBe("ranged");
    const a = armourFromPdfRow({ name: "Kurta", locations: "Ramiona, Korpus", enc: "1", ap: "1", qualities: "", worn: true });
    expect(a.locations).toEqual(["ramiona", "korpus"]);
  });

  it.runIf(existsSync(emptyPdf))("eksport i ponowne wczytanie karty zachowuje bron i pancerz", async () => {
    const dm = new DataManager();
    dm.createNewCharacter("Wojak");
    dm.weapons.push(w2("Miecz"), w2("Kusza"));
    dm.armour.push(armourFromDef("Kolczuga", gd.getWeaponsData().armour["Kolczuga"]));
    const bytes = await dm.exportToPdf(new Uint8Array(readFileSync(emptyPdf)));
    const back = new DataManager();
    expect(await back.loadFromPdf(bytes)).toBe(true);
    expect(back.weapons.map((x) => x.name)).toEqual(["Miecz", "Kusza"]);
    expect(back.weapons[1]).toMatchObject({ kind: "ranged", damage: 9 });
    expect(back.armour[0]).toMatchObject({ name: "Kolczuga", ap: 2, worn: true, locations: ["ramiona", "korpus"] });
  }, 30000);
});

function w2(name: string) {
  const c = gd.getWeaponsData();
  return c.melee[name] ? weaponFromDef(name, c.melee[name], "melee") : weaponFromDef(name, c.ranged[name], "ranged");
}
