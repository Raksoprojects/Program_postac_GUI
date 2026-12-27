import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadTestGameData } from "./loadData";
import * as gameData from "../gameData";
import { DataManager } from "../character";
import { resolveKit, weaponChoices, type KitItem } from "../creationCareer";

/** Tresc opcjonalna (Nacje Ludzkosci), warianty krasnoludzkie i Status domowy. */
beforeAll(() => loadTestGameData());
afterAll(() => gameData.setRuleset("core"));

describe("Nacje Ludzkosci sa oznaczone jako opcjonalne", () => {
  it("profesje, talenty, bostwa i tradycje", () => {
    expect(gameData.professionOptional("Rycerz Bretonii")).toBe("nacje");
    expect(gameData.professionOptional("Rycerz")).toBe("");
    expect(gameData.specializationOptional("Inwokacja", "Dazh")).toBe("nacje");
    expect(gameData.specializationOptional("Inwokacja", "Sigmar")).toBe("");
    expect(gameData.specializationOptional("Magia Tajemna", "Lodu")).toBe("nacje");
  });

  it("specjalizacje spotykane tylko w Nacjach tez, a wspolne nie", () => {
    expect(gameData.specializationOptional("Wiedza", "Pani Jeziora")).toBe("nacje");
    expect(gameData.specializationOptional("Wiedza", "Teologia")).toBe("");
    expect(gameData.talentOptional("Etykieta (Szlachta)")).toBe("");
  });
});

describe("bron i pancerze z Nacji Ludzkosci", () => {
  const all = () => {
    const c = gameData.getWeaponsData();
    return [...Object.entries(c.melee), ...Object.entries(c.ranged), ...Object.entries(c.armour)].filter(([, d]) => d.optional);
  };
  const item = (raw: string): KitItem => ({ from: "profesja", raw, options: [raw], option: 0, weapon: "" });
  const everything = () => true;

  it("sa opcjonalne, maja strone i opisy wszystkich Cech", () => {
    expect(all()).toHaveLength(93);
    for (const [name, d] of all()) {
      expect(d.optional, name).toBe("nacje");
      expect(d.source, name).toBe("Nacje Ludzkości");
      expect(d.page, name).toBeGreaterThanOrEqual(52);
      for (const q of [...d.qualities, ...("flaws" in d ? d.flaws : [])]) expect(gameData.equipmentQualityDescription(q), `${name}: ${q}`).toBeTruthy();
    }
  });

  it("wartosci zgodne z tabela, zwykle wpisy o tej samej nazwie zostaja", () => {
    const c = gameData.getWeaponsData();
    expect(c.melee["Katana"]).toMatchObject({ group: "Podstawowa", damage: 4, sb: true, reach: "Średnia", qualities: ["Szybka"], price: "3 ZK" });
    expect(c.melee["Buzdygan dwuręczny"]).toMatchObject({ damage: 6, twoHanded: true, flaws: ["Ciężka"] });
    expect(c.melee["Bułat"].optional).toBeUndefined();
    expect(c.melee["Bułat (Nacje)"].qualities).toEqual(["Parująca"]);
    expect(c.ranged["Dżezail"]).toMatchObject({ damage: 9, sb: false, range: "150", flaws: ["Niebezpieczna", "Przeładowanie 4"] });
    expect(c.ranged["Wiatrówka"].qualities).toEqual(["Wytłumiona"]);
    expect(c.armour["Hełm stechzeug"]).toMatchObject({ ap: 4, locations: ["głowa"], penalty: "-30 do Percepcji" });
    expect(gameData.equipmentQualityDescription("Salwa (Nacje)")).not.toBe(gameData.equipmentQualityDescription("Salwa 2"));
  });

  it("w tworzeniu postaci tylko po wlaczeniu Nacji", () => {
    expect(resolveKit([item("Katana")]).trappings).toEqual(["Katana"]);
    expect(resolveKit([item("Katana")], everything).weapons.map((w) => w.name)).toEqual(["Katana"]);
    expect(resolveKit([item("Rogaty hełm")]).armour).toEqual([]);
    expect(resolveKit([item("Rogaty hełm")], everything).armour).toHaveLength(1);
    expect(weaponChoices("broń ręczna", "Człowiek")).not.toContain("Katana");
    expect(weaponChoices("broń ręczna", "Człowiek", everything)).toContain("Katana");
  });
});

describe("warianty krasnoludzkie", () => {
  it("tylko dla krasnoludow", () => {
    expect(gameData.professionAllowsRace("Krasnoludzki Inżynier", "Krasnolud")).toBe(true);
    expect(gameData.professionAllowsRace("Krasnoludzki Inżynier", "Człowiek")).toBe(false);
    expect(gameData.professionAllowsRace("Inżynier", "Człowiek")).toBe(true);
    expect(gameData.professionListsRace("Mag", "Wysoki elf")).toBe(true);
    expect(gameData.professionListsRace("Mag", "Człowiek")).toBe(false);
  });

  it("niezmieniony poziom dziedziczy Status domowy profesji bazowej, zamienny nie", () => {
    gameData.setRuleset("domowe");
    const base = gameData.getProfession("Inżynier")!.levels;
    const own = gameData.getProfession("Krasnoludzki Inżynier")!.levels;
    expect(base[0]).toMatchObject({ status: "Brąz 4", income: "Brąz 1" });
    expect(own[0]).toMatchObject({ status: "Brąz 4", income: "Brąz 1" });
    gameData.setRuleset("core");
    expect(gameData.getProfession("Krasnoludzki Inżynier")!.levels[0].income).toBeUndefined();
  });
});

describe("Status domowy poziomu z tytulem w innym rodzaju", () => {
  it("Student Prawa ma Dochod Studentki Prawa, a Kamieniarz (poziom zamienny) nie dziedziczy", () => {
    gameData.setRuleset("domowe");
    const of = (n: string, level: number) => gameData.getProfession(n)!.levels[level - 1];
    expect(of("Krasnoludzki Prawnik", 1)).toMatchObject({ status: "Brąz 4", income: "Brąz 1" });
    const craft = gameData.getProfession("Krasnoludzki Rzemieślnik")!;
    for (const l of [1, 3, 4]) expect(of("Krasnoludzki Rzemieślnik", l).income, `${l}`).toBe(of(craft.variantOf!, l).income);
    expect(of("Krasnoludzki Rzemieślnik", 2).income).toBeUndefined();
    gameData.setRuleset("core");
  });
});

describe("dawna nazwa talentu", () => {
  it("Szczur Kanałowy to teraz Szczur Tunelowy", () => {
    expect(gameData.renamedTalent("Szczur Kanałowy")).toBe("Szczur Tunelowy");
    expect(gameData.canonicalTalentName("Szczur Kanałowy")).toBe("Szczur Tunelowy");
    expect(gameData.renamedTalent("Rybak")).toBe("Rybak");
  });
});

describe("dawne nazwy umiejetnosci", () => {
  const load = (skills: Record<string, unknown>) => {
    const dm = new DataManager();
    dm.createNewCharacter();
    const data = JSON.parse(dm.toJson());
    data.skills = skills;
    expect(dm.loadFromJson(JSON.stringify(data))).toBe(true);
    return Object.keys(dm.skills);
  };
  const entry = { advanced: 5, base_advanced: 5, is_new: false, profession_available: false };

  it("Przekonywanie staje sie Charyzma, chyba ze postac ma juz Charyzme", () => {
    expect(load({ Przekonywanie: entry })).toEqual(["Charyzma"]);
    expect(load({ Przekonywanie: entry, Charyzma: entry })).toEqual(["Przekonywanie", "Charyzma"]);
  });

  it("Wiedza (Bestie) staje sie Wiedza (Zwierzeta)", () => {
    expect(load({ "Wiedza (Bestie)": entry })).toEqual(["Wiedza (Zwierzęta)"]);
    expect(gameData.canonicalSkillName("Wiedza (Bestie)")).toBe("Wiedza (Zwierzęta)");
    expect(load({ "Wiedza (Nieumarli)": entry })).toEqual(["Wiedza (Ożywieńcy)"]);
    expect(load({ "Wiedza (Historia)": entry })).toEqual(["Wiedza (Historia)"]);
  });

  it("samo Zeglarstwo nadal liczy sie do wpisu (Dowolne) i ma ceche Zw", () => {
    expect(gameData.skillBaseAttr("Żeglarstwo")).toBe("Zw");
    expect(gameData.resolveSchemeEntry("Żeglarz", 1, "Żeglarstwo (Dowolne)", {}, { Żeglarstwo: entry }).name).toBe("Żeglarstwo");
    expect(gameData.resolveSchemeEntry("Żeglarz", 1, "Żeglarstwo (Dowolne)", {}, {}).slot).toBeTruthy();
  });

  it("Cechy umiejetnosci wg podstawki s. 124, 129, 130", () => {
    expect(gameData.skillBaseAttr("Wycena")).toBe("Int");
    expect(gameData.skillBaseAttr("Tresura (Psy)")).toBe("Int");
    expect(gameData.skillBaseAttr("Muzyka (Lutnia)")).toBe("Zr");
  });
});
