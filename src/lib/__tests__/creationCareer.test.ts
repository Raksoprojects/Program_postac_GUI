import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import * as gameData from "../gameData";
import { DataManager } from "../character";
import { ATTRIBUTES } from "../rules";
import {
  ageEffectLabels,
  ageFormula,
  applyAgeLuck,
  eyeColorFor,
  hairColorFor,
  heightFormula,
  homeLuckPool,
  homePoolNeedsRuling,
  isAgeChoice,
  mergeAgeEffects,
  parseFormula,
  raceWithAge,
  rollEyeColor,
  rollFormula,
  rollHairColor,
  type Rng
} from "../creation";
import {
  CHARACTERISTIC_ADVANCES,
  SKILL_ADVANCES,
  SKILL_MAX,
  advancesProblem,
  buildCareerInput,
  careerBonusPd,
  careerForRoll,
  careerRaceNote,
  careerSelectable,
  careerTables,
  characteristicCodes,
  characteristicsLeft,
  clampAdvance,
  duplicateSkill,
  emptyAdvancePick,
  emptyCareerPick,
  fiveInEach,
  methodForRoll,
  moneyRule,
  resolveKit,
  resolvedEntry,
  rollCareer,
  rollMoney,
  rollSecond,
  secondRollRule,
  skillAdvancesTotal,
  skillsLeft,
  startingKit,
  startingLevel,
  talentAvailable,
  weaponChoices,
  type AdvancePick,
  type CareerFilter
} from "../creationCareer";
import { buildSpecializedName, needsSpecialization, parseSpecialization } from "../specialization";
import type { ProfessionLevel, RaceCreationInput } from "../types";
import { loadTestGameData } from "./loadData";

/** Powtarzalny RNG do rzutow w testach. */
function seeded(seed: number): Rng {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}
/** Kolejne wyniki kosci k100 / k10 podane wprost. */
const fixed =
  (sides: number, ...values: number[]): Rng =>
  () =>
    (values.shift()! - 1) / sides;

const ALL: CareerFilter = { sourceFilter: "wszystko", showEvil: true, optionalVisible: () => true };

const level = (patch: Partial<ProfessionLevel>): ProfessionLevel =>
  ({ level: 1, title: "Test", characteristics: [], skills: [], talents: [], trappings: [], ...patch }) as ProfessionLevel;

function input(patch: Partial<RaceCreationInput> = {}): RaceCreationInput {
  return {
    name: "Test",
    race: "Człowiek",
    characteristics: Object.fromEntries(ATTRIBUTES.map((a) => [a, 31])),
    fate: 2,
    resilience: 1,
    wounds: 12,
    movement: 4,
    skillsPlus5: [],
    skillsPlus3: [],
    talents: [],
    experience: 0,
    ...patch
  };
}

/** Wpis z wybrana specjalizacja ("Wiedza (Dowolna)" -> "Wiedza (Testowa 3)", "A albo B" -> pierwsza). */
function pickSpec(scheme: string, i: number): string {
  let name = scheme;
  for (let guard = 0; guard < 3; guard++) {
    const info = parseSpecialization(name);
    if (!needsSpecialization(info)) return name;
    name = buildSpecializedName(info.base, info.kind === "choice" ? info.options[0] : `Testowa ${i}`);
  }
  return name;
}

function fullPick(lvl: ProfessionLevel): AdvancePick {
  const pick = emptyAdvancePick(lvl);
  const codes = characteristicCodes(lvl);
  pick.characteristics = { [codes[0]]: 2, [codes[1]]: 2, [codes[2]]: 1 };
  pick.skills = fiveInEach(lvl);
  for (let i = 0; skillsLeft(lvl, pick) > 0; i++) pick.skills[i] = clampAdvance(10, pick.skills[i], skillsLeft(lvl, pick), SKILL_MAX);
  pick.skillSpecs = lvl.skills.map((s, i) => (needsSpecialization(parseSpecialization(s)) ? pickSpec(s, i) : ""));
  return pick;
}

beforeEach(() => {
  loadTestGameData();
});

describe("losowanie profesji i premie PD (podstawka, s. 30)", () => {
  const roll = (roll: number, profession: string | null) => careerForRoll([{ min: 1, max: 100, profession }], roll);

  it("pierwszy wynik +50, jeden z trzech +25, reszta 0", () => {
    const pick = { ...emptyCareerPick(), name: "Szczurołap", rolls: [roll(1, "Szczurołap")] };
    pick.method = methodForRoll(pick, 0);
    expect(careerBonusPd(pick, false)).toBe(50);
    pick.rolls = [pick.rolls[0], roll(2, "Szczurołap"), roll(3, "Szczurołap")];
    for (const i of [0, 1, 2]) {
      pick.method = methodForRoll(pick, i);
      expect(careerBonusPd(pick, false)).toBe(25);
    }
    pick.rolls.push(roll(4, "Szczurołap"));
    pick.method = methodForRoll(pick, 3);
    expect(careerBonusPd(pick, false)).toBe(0);
    expect(careerBonusPd({ ...pick, method: "free" }, false)).toBe(0);
  });

  it("piaskownica, brak profesji i zmiana tabeli po rzucie zeruja premie", () => {
    const pick = { ...emptyCareerPick(), name: "Szczurołap", method: "first" as const, rolls: [roll(1, "Szczurołap")] };
    expect(careerBonusPd(pick, true)).toBe(0);
    expect(careerBonusPd({ ...pick, skipped: true }, false)).toBe(0);
    expect(careerBonusPd({ ...pick, name: "" }, false)).toBe(0);
    expect(methodForRoll({ ...pick, forfeited: true }, 0)).toBe("free");
  });

  it("wiersz bez profesji zwraca opis zamiast nazwy", () => {
    const r = careerForRoll([{ min: 1, max: 100, profession: null, label: "Spoza bazy" }], 50);
    expect(r.profession).toBeNull();
    expect(r.label).toBe("Spoza bazy");
    expect(r.options).toEqual([]);
  });

  it("tabela pochodzenia jest pierwsza, potem podstawka, bez powtorek", () => {
    for (const race of gameData.allRaceNames()) {
      expect(careerTables(race)[0].id).toBe("podstawka");
      for (const origin of gameData.getOrigins(race)) {
        const tables = careerTables(race, origin);
        if (origin.startingCareers?.length) {
          expect(tables[0].rows).toEqual(origin.startingCareers);
          expect(tables[1].id).toBe("podstawka");
          const keys = tables.map((t) => JSON.stringify(t.rows.map((r) => [r.max, r.profession, r.choices])));
          expect(new Set(keys).size).toBe(keys.length);
        } else {
          expect(tables[0].id).toBe("podstawka");
        }
      }
    }
  });

  it("kazda tabela rasy pokrywa 1-100 profesjami z 1. poziomem", () => {
    for (const race of gameData.allRaceNames()) {
      for (const t of careerTables(race)) {
        for (let r = 1; r <= 100; r++) {
          const hit = careerForRoll(t.rows, r);
          expect(hit.profession, `${t.id} ${race} ${r}`).not.toBeNull();
          for (const o of hit.options) expect(startingLevel(o), o).toBeDefined();
        }
      }
    }
  });

  it("wiersz z odmiana krasnoludzka pozwala wziac profesje z variantOf", () => {
    const base = gameData.allProfessionNames().find((n) => gameData.getProfession(n)?.variantOf);
    if (!base) return;
    const parent = gameData.getProfession(base)!.variantOf!;
    expect(careerForRoll([{ min: 1, max: 100, profession: parent, variant: true }], 1).options).toContain(base);
    expect(careerForRoll([{ min: 1, max: 100, profession: parent }], 1).options).toEqual([parent]);
  });

  it("drugi rzut: wariant profesji, a wynik nie dla rasy zostawia pierwsza", () => {
    const rule = {
      profession: "Żołnierz",
      source: "Test",
      appliesTo: ["podstawka"],
      rows: [
        { min: 1, max: 50, profession: "Halabardnik", notForRaces: ["Wysoki elf"] },
        { min: 51, max: 100, profession: "Żołnierz" }
      ]
    };
    const first = roll(97, "Żołnierz");
    const human = rollSecond(first, rule, "Człowiek", fixed(100, 10));
    expect(human.profession).toBe("Halabardnik");
    expect(human.roll).toBe(97);
    const elf = rollSecond(first, rule, "Wysoki elf", fixed(100, 10));
    expect(elf.profession).toBe("Żołnierz");
    expect(secondRollRule("podstawka", human)).toBeNull();
    expect(secondRollRule("inna-tabela", first)).toBeNull();
    expect(secondRollRule("podstawka", first)).not.toBeNull();
  });
});

describe("drugi rzut Czarodzieja (Wiatry Magii s. 35)", () => {
  it("elf nie dostaje do wyboru profesji magicznych ludzi", () => {
    const first = { roll: 1, profession: "Czarodziej", label: "Czarodziej", options: ["Czarodziej"], note: "", second: false };
    const rule = secondRollRule("podstawka", first)!;
    const options = (race: string) => rollSecond(first, rule, race, fixed(100, 10)).options;
    expect(options("Człowiek")).toContain("Hierofant");
    for (const race of ["Wysoki elf", "Leśny elf"]) expect(options(race), race).toEqual(["Czarodziej"]);
  });
});

describe("lista reczna profesji", () => {
  it("tylko profesje rasy od 1. poziomu; zle po wlaczeniu", () => {
    for (const race of gameData.allRaceNames()) {
      const shown = gameData.allProfessionNames().filter((n) => careerSelectable(n, race, ALL));
      expect(shown.length).toBeGreaterThan(0);
      for (const n of shown) {
        expect(gameData.professionLevels(n)[0]).toBe(1);
        expect(gameData.professionListsRace(n, race)).toBe(true);
      }
      expect(shown.filter((n) => gameData.isEvilProfession(n) && careerSelectable(n, race, { ...ALL, showEvil: false }))).toEqual([]);
    }
  });

  it("dopisek zawezenia z pola races", () => {
    const narrow = gameData
      .allProfessionNames()
      .filter((n) => careerSelectable(n, "Człowiek", ALL) && gameData.getProfession(n)!.races?.every((r) => /^człowiek \(/.test(r)));
    for (const n of narrow) expect(careerRaceNote(n, "Człowiek")).toMatch(/^człowiek \(/);
    expect(careerRaceNote("Szczurołap", "Człowiek")).toBe("");
  });
});

describe("rozwiniecia: 5 cech, 40 umiejetnosci, najwyzej 10", () => {
  it("przycina do puli i limitu", () => {
    expect(clampAdvance(12, 0, 40, SKILL_MAX)).toBe(10);
    expect(clampAdvance(8, 2, 3, SKILL_MAX)).toBe(5);
    expect(clampAdvance(-3, 2, 3, SKILL_MAX)).toBe(0);
    expect(clampAdvance(Number.NaN, 2, 3, SKILL_MAX)).toBe(2);
  });

  it("po 5 w kazda daje 40 (przy co najmniej 8 umiejetnosciach) i obejmuje zarobkowa, takze przy dluzszej liscie", () => {
    for (const n of gameData.allProfessionNames()) {
      const lvl = startingLevel(n);
      if (!lvl) continue;
      const five = fiveInEach(lvl);
      // Profesja z krotsza lista (np. 7 umiejetnosci): reszte rozdaje gracz.
      expect(five.reduce((a, b) => a + b, 0), n).toBe(Math.min(SKILL_ADVANCES, 5 * lvl.skills.length));
      const earning = lvl.skills.findIndex((s) => lvl.earning_skills?.includes(s));
      if (earning >= 0) expect(five[earning], n).toBe(5);
    }
  });

  it("mowi, czego brakuje, i nie przepuszcza nadmiaru", () => {
    const lvl = level({ characteristics: ["WW", "S", "Wt"], skills: ["Atletyka", "Unik", "Pływanie", "Wiedza (Dowolna)"], talents: ["Bardzo Silny"] });
    const pick = emptyAdvancePick(lvl);
    expect(advancesProblem(lvl, pick)).toContain("5 rozw. cech");
    pick.characteristics = { WW: CHARACTERISTIC_ADVANCES };
    expect(characteristicsLeft(pick)).toBe(0);
    expect(advancesProblem(lvl, pick)).toContain("40 rozw. umiejętności");
    pick.skills = [10, 10, 10, 10];
    expect(skillsLeft(lvl, pick)).toBe(0);
    expect(advancesProblem(lvl, pick)).toContain("specjalizację: Wiedza (Dowolna)");
    pick.skillSpecs[3] = "Wiedza (Historia)";
    expect(advancesProblem(lvl, pick)).toBe("Wybierz talent.");
    pick.talent = 0;
    expect(advancesProblem(lvl, pick)).toBe("");
    expect(advancesProblem(lvl, pick, ["Bardzo Silny"])).toContain("maksimum");
    pick.skills = [11, 10, 10, 9];
    expect(advancesProblem(lvl, pick)).toContain("za dużo");
  });

  it("ta sama specjalizacja nie moze zajac dwoch wpisow", () => {
    const lvl = level({ skills: ["Wiedza (Historia)", "Wiedza (Dowolna)"] });
    const pick = emptyAdvancePick(lvl);
    expect(duplicateSkill(lvl, pick, 1, "Wiedza (historia)")).toBe(true);
    expect(duplicateSkill(lvl, pick, 1, "Wiedza (Teologia)")).toBe(false);
  });

  it("maksimum talentu zalezy od premii z cechy", () => {
    expect(talentAvailable("Bardzo Silny", ["Bardzo Silny"], {})).toBe(false);
    const wt = gameData.findTalentDef("Twardziel")!.max;
    expect(wt).toMatchObject({ type: "characteristic", attr: "Wt" });
    expect(talentAvailable("Twardziel", ["Twardziel"], { Wt: 29 })).toBe(true);
    expect(talentAvailable("Twardziel", ["Twardziel", "Twardziel"], { Wt: 29 })).toBe(false);
  });
});

describe("pieniadze wg Statusu (s. 37)", () => {
  const ones: Rng = () => 0;

  it("Brąz 2k10 p, Srebro 1k10 s, Złoto 1 ZK na poziom", () => {
    expect(rollMoney(moneyRule(level({ status: "Brąz 3" }))!, ones)).toEqual({ zk: 0, s: 0, p: 6 });
    expect(rollMoney(moneyRule(level({ status: "Srebro 2" }))!, ones)).toEqual({ zk: 0, s: 2, p: 0 });
    expect(rollMoney(moneyRule(level({ status: "Złoto 2" }))!)).toEqual({ zk: 2, s: 0, p: 0 });
    expect(moneyRule(level({ status: "Brąz 3" }))!.label).toBe("6k10 p");
  });

  it("Dochod ma pierwszenstwo przed Pozycja; Brąz 0 daje 0 bez rzutu", () => {
    const rule = moneyRule(level({ status: "Srebro 3", income: "Brąz 1" }))!;
    expect(rule).toMatchObject({ status: "Brąz 1", fromIncome: true, label: "2k10 p" });
    const zero = moneyRule(level({ status: "Brąz 0" }))!;
    expect(zero.fixed).toBe(true);
    expect(rollMoney(zero)).toEqual({ zk: 0, s: 0, p: 0 });
    expect(moneyRule(level({ status: "" }))).toBeNull();
  });
});

describe("wyposazenie", () => {
  const item = (text: string, weapon = "") => ({ from: "profesja" as const, raw: text, options: [text], option: 0, weapon });

  it("bron z katalogu osobno, reszta jako tekst, gotowka do pieniedzy", () => {
    const kit = resolveKit([item("sztylet"), item("Krasnoludzki Młot"), item("lina (10 metrów)"), item("17 srebrnych szylingów"), item("4 zk"), item("broń ręczna", "Topór")]);
    expect(kit.weapons.map((w) => w.name)).toEqual(["Sztylet", "Krasnoludzki młot bojowy", "Topór"]);
    expect(kit.trappings).toEqual(["lina (10 metrów)"]);
    expect(kit.money).toEqual({ zk: 4, s: 17, p: 0 });
  });

  it("wpis ogolny bez wyboru zostaje tekstem; bron krasnoludzka tylko dla krasnoluda", () => {
    expect(resolveKit([item("broń ręczna")]).trappings).toEqual(["broń ręczna"]);
    expect(weaponChoices("broń ręczna", "Człowiek").some((n) => /krasnoludzk/i.test(n))).toBe(false);
    expect(weaponChoices("broń ręczna", "Krasnolud").some((n) => /krasnoludzk/i.test(n))).toBe(true);
    expect(weaponChoices("lina", "Krasnolud")).toEqual([]);
  });

  it("zadna profesja nie gubi pozycji wyposazenia ani zapisu kosci", () => {
    for (const n of gameData.allProfessionNames()) {
      if (!startingLevel(n)) continue;
      const items = startingKit(n, seeded(7));
      const own = startingLevel(n)!.trappings.filter((t) => !/^brak$/i.test(t.trim()));
      expect(items.filter((i) => i.from === "profesja").map((i) => i.raw)).toEqual(own);
      expect(items.some((i) => i.from === "klasa"), `${n}: wyposazenie klasy`).toBe(true);
      for (const i of items) for (const o of i.options) expect(o).not.toMatch(/\d*k\d/i);
    }
  });
});

describe("wiek i wyglad (s. 39-40)", () => {
  it("wzory rasowe i zapis z danych", () => {
    expect(rollFormula(ageFormula("Krasnolud")!, () => 0)).toBe(25);
    expect(rollFormula(ageFormula("Niziołek")!, () => 0.999)).toBe(65);
    expect(rollFormula(heightFormula("Wysoki elf")!, () => 0)).toBe(183);
    // Czlowiek: za kazda "10" dodatkowa kosc.
    expect(rollFormula(heightFormula("Człowiek")!, fixed(10, 10, 1, 1, 1, 5))).toBe(168);
    expect(parseFormula("120 + 9k10")).toEqual({ base: 120, dice: 9 });
    expect(parseFormula("bez rzutu")).toBeUndefined();
  });

  it("elfy rzucaja dwa razy na oczy, raz na wlosy", () => {
    const eyes = rollEyeColor("Wysoki elf", fixed(10, 1, 1, 10, 10));
    expect(eyes.rolls).toEqual([2, 20]);
    expect(eyes.text).toBe("Czarny jak smoła i złoty");
    expect(rollHairColor("Leśny elf").rolls).toHaveLength(1);
    expect(rollEyeColor("Krasnolud").rolls).toHaveLength(1);
    expect(rollEyeColor("Człowiek", () => 0).text).toBe("");
  });

  it("kazda rasa ma kolor dla kazdego wyniku 2k10", () => {
    for (const race of gameData.allRaceNames()) {
      for (let r = 2; r <= 20; r++) {
        expect(eyeColorFor(race, r)).not.toBe("");
        expect(hairColorFor(race, r)).not.toBe("");
      }
    }
  });
});

describe("opcje wieku a pula punktow", () => {
  const dwarf = () => gameData.getRace("Krasnolud")!;
  const elf = () => gameData.getRace("Wysoki elf")!;
  const option = (race: string, id: string) => {
    const o = gameData.getAgeOptions(race).find((x) => x.id === id);
    expect(o, id).toBeDefined();
    return o!;
  };

  it("domowe: pula = Przeznaczenie + Bohater + dodatkowe - 1, po zmianach, nie mniej niz 0", () => {
    for (const race of gameData.allRaceNames()) {
      expect(homeLuckPool(gameData.getRace(race)!, undefined)).toBe(gameData.startingLuckPool(gameData.getRace(race)!));
    }
    expect(homeLuckPool(elf(), { extraPoints: -2 })).toBe(0);
    expect(homePoolNeedsRuling({ effects: { extraPoints: -2 } })).toBe(true);
    expect(homePoolNeedsRuling({ effects: { extraPoints: -2 }, ruled: true })).toBe(false);
    expect(homePoolNeedsRuling({})).toBe(false);
  });

  it("podstawka: zmiana puli do rozdania, a brakujace Przeznaczenie schodzi z Bohatera", () => {
    expect(raceWithAge(elf(), { extraPoints: -1 }).extraPoints).toBe(elf().extraPoints - 1);
    expect(applyAgeLuck(2, 2, { fate: -1 })).toEqual({ fate: 1, resilience: 2 });
    expect(applyAgeLuck(0, 4, { fate: -1 })).toEqual({ fate: 0, resilience: 3 });
  });

  it("dane: Długobrody, Czas Cieni i Krew Aenariona (punkt z talentu tylko raz)", () => {
    expect(homeLuckPool(dwarf(), option("Krasnolud", "dlugobrody").effects)).toBe(homeLuckPool(dwarf(), undefined) - 1);
    const shadows = option("Wysoki elf", "starszy-cieni");
    const aged = raceWithAge(elf(), shadows.effects);
    expect(aged.fate + aged.resilience + aged.extraPoints).toBe(0);
    expect(homeLuckPool(elf(), shadows.effects)).toBe(0);
    const blood = option("Wysoki elf", "krew-aenariona");
    expect(isAgeChoice(blood)).toBe(false);
    expect(applyAgeLuck(1, 1, blood.effects)).toEqual({ fate: 2, resilience: 1 });
    const dm = new DataManager();
    dm.createFromRace(input({ race: "Wysoki elf", fate: 2, resilience: 1, age: { talents: blood.effects!.talents } }));
    expect(dm.stats.fate).toBe(2);
    expect(dm.talents["Krew Aenariona"].advances).toBe(1);
  });

  it("[dom] Czas Cieni: pula 0 i Odporność Psychiczna x2; w podstawce bez tego Talentu", () => {
    const before = gameData.getRuleset();
    try {
      gameData.setRuleset("core");
      expect(option("Wysoki elf", "starszy-cieni").effects!.talents).toBeUndefined();
      expect(option("Wysoki elf", "starszy-cieni").text).toContain("Punkty Bohatera");
      gameData.setRuleset("domowe");
      const shadows = option("Wysoki elf", "starszy-cieni");
      expect(homeLuckPool(elf(), shadows.effects)).toBe(0);
      expect(homePoolNeedsRuling(shadows)).toBe(false);
      expect(ageEffectLabels(shadows.effects!)).toContain("talent Odporność Psychiczna ×2");
      const dm = new DataManager();
      dm.createFromRace(input({ race: "Wysoki elf", fate: 0, resilience: 0, age: { talents: shadows.effects!.talents } }));
      expect(dm.talents["Odporność Psychiczna"].advances).toBe(2);
      for (const race of ["Krasnolud", "Wysoki elf"]) {
        for (const o of gameData.getAgeOptions(race)) expect(o.text, o.id).not.toMatch(/Bohater|Determinac/);
      }
    } finally {
      gameData.setRuleset(before);
    }
  });

  it("efekty kilku opcji sumuja sie", () => {
    const e = mergeAgeEffects([
      { id: "a", name: "A", race: "x", source: "", effects: { fate: 1, skills: { Unik: 5 }, talents: ["Tragarz"] } },
      { id: "b", name: "B", race: "x", source: "", effects: { fate: -2, skills: { Unik: 3 }, characteristics: { S: -5 } } }
    ]);
    expect(e).toMatchObject({ fate: -1, skills: { Unik: 8 }, characteristics: { S: -5 }, talents: ["Tragarz"] });
    expect(ageEffectLabels(e)).toEqual(["Przeznaczenie −1", "S −5", "Unik +8", "talent Tragarz"]);
  });
});

describe("zapis postaci z profesja", () => {
  it("sumuje rozwiniecia z rasowymi i dolicza kolejne wykupienie talentu", () => {
    const dm = new DataManager();
    dm.createFromRace(
      input({
        skillsPlus5: ["Broń Biała (Podstawowa)"],
        skillsPlus3: ["Unik"],
        talents: ["Twardziel"],
        career: {
          profession: "Żołnierz",
          characteristics: { WW: 3, Wt: 2 },
          skills: { "Broń Biała (Podstawowa)": 10, Atletyka: 5 },
          talent: "Twardziel",
          choices: {}
        }
      })
    );
    expect(dm.currentCareer).toBe("Żołnierz");
    expect(dm.currentCareerLevel).toBe(1);
    expect(dm.attributes.WW).toMatchObject({ initial: 31, advanced: 3, current: 34, base_advanced: 3, is_new: false });
    // Limit 10 dotyczy tylko puli profesji: razem z rasowymi 15.
    expect(dm.skills["Broń Biała (Podstawowa)"]).toMatchObject({ advanced: 15, base_advanced: 15, current: 49, is_new: false });
    expect(dm.skills["Unik"]).toMatchObject({ advanced: 3 });
    expect(dm.skills["Atletyka"]).toMatchObject({ advanced: 5, base_advanced: 5 });
    expect(dm.talents["Twardziel"]).toMatchObject({ advances: 2, base_advances: 2, is_new: false });
    expect(dm.experience).toEqual({ available: 0, spent: 0, total: 0 });
  });

  it("bez profesji postac powstaje jak dotad", () => {
    const dm = new DataManager();
    dm.createFromRace(input({ skillsPlus5: ["Unik"], talents: ["Tragarz"], experience: 70 }));
    expect(dm.currentCareer).toBeFalsy();
    expect(dm.trappings).toEqual([]);
    expect(dm.money).toEqual({ zk: 0, s: 0, p: 0 });
    expect(dm.weapons).toEqual([]);
    expect(dm.experience.available).toBe(70);
    expect(Object.values(dm.attributes).every((a) => a.advanced === 0)).toBe(true);
  });

  it("stary zapis bez pieniedzy i wyposazenia wczytuje sie z pustymi", () => {
    const dm = new DataManager();
    dm.createFromRace(input());
    const old = JSON.parse(JSON.stringify(dm.toDict()));
    delete old.trappings;
    delete old.money;
    const back = new DataManager();
    back.fromDict(old);
    expect(back.trappings).toEqual([]);
    expect(back.money).toEqual({ zk: 0, s: 0, p: 0 });
  });
});

describe.each(["core", "pod_bronia", "domowe"] as const)("cala droga kreatora, zasady %s", (ruleset) => {
  it.each([1, 2, 3, 4, 5])("piec ras, losowa profesja, ziarno %i", (seed) => {
    gameData.setRuleset(ruleset);
    const rng = seeded(seed * 7919);
    for (const raceName of gameData.allRaceNames()) {
      const race = gameData.getRace(raceName)!;
      for (const origin of [undefined, ...gameData.getOrigins(raceName)]) {
        const roll = rollCareer(careerTables(raceName, origin)[0].rows, rng);
        const profession = roll.profession!;
        const lvl = startingLevel(profession)!;
        const pick = fullPick(lvl);
        const racial = (origin?.skills ?? race.skills).map(pickSpec);
        const source = origin?.talents ?? race.talents;
        const talents = source.flatMap((t) => (t.type === "fixed" ? [t.name] : []));
        for (const t of source) {
          if (t.type === "choice") talents.push(t.options.find((o) => !talents.some((x) => gameData.normalize(x) === gameData.normalize(o)))!);
        }
        const chars = Object.fromEntries(ATTRIBUTES.map((a) => [a, race.characteristics[a] + 11]));
        pick.talent = lvl.talents.findIndex((t) => talentAvailable(pickSpec(t, 0), talents, chars));
        pick.talentSpec = pickSpec(lvl.talents[pick.talent], 0);
        expect(advancesProblem(lvl, pick, talents, chars), profession).toBe("");

        const kit = resolveKit(startingKit(profession, rng));
        const dm = new DataManager();
        dm.createFromRace(
          input({
            race: raceName,
            characteristics: chars,
            skillsPlus5: racial.slice(0, 3),
            skillsPlus3: racial.slice(3, 6),
            talents,
            career: buildCareerInput(profession, lvl, pick),
            details: { age: "30", height: "", status: lvl.status ?? "" },
            trappings: kit.trappings,
            weapons: kit.weapons,
            armour: kit.armour,
            money: rollMoney(moneyRule(lvl)!, rng)
          })
        );
        const where = `${raceName} ${origin?.name ?? ""} ${profession}`;
        const sum = (o: Record<string, { advanced: number }>) => Object.values(o).reduce((n, x) => n + x.advanced, 0);
        expect(sum(dm.attributes), where).toBe(CHARACTERISTIC_ADVANCES);
        expect(sum(dm.skills), where).toBe(3 * 5 + 3 * 3 + skillAdvancesTotal(lvl));
        expect(dm.currentCareer, where).toBe(profession);
        const copies = Object.values(dm.talents).reduce((n, t) => n + t.advances, 0);
        expect(copies, where).toBe(talents.length + 1);
        lvl.skills.forEach((s, i) => {
          expect(gameData.findOwnedName(dm.skills, resolvedEntry(s, pick.skillSpecs[i])) !== null || pick.skills[i] === 0, `${where} ${s}`).toBe(true);
        });

        const saved = JSON.parse(JSON.stringify(dm.toDict()));
        const back = new DataManager();
        back.fromDict(saved);
        const again = JSON.parse(JSON.stringify(back.toDict()));
        for (const key of ["attributes", "skills", "talents", "trappings", "money", "weapons", "armour", "details"]) {
          expect(again[key], `${where} ${key}`).toEqual(saved[key]);
        }
      }
    }
  });
});

describe("pieniadze i wyposazenie na karcie PDF", () => {
  const card = () =>
    new Uint8Array(readFileSync(fileURLToPath(new URL("../../../public/data/empty_card.pdf", import.meta.url))));

  it("zapis i odczyt, a po zmianie listy pozostale wpisy zostaja", async () => {
    const dm = new DataManager();
    dm.createFromRace(input({ trappings: ["lina", "sakwa", "koc"], money: { zk: 1, s: 0, p: 14 } }));
    const bytes = await dm.exportToPdf(card());
    const back = new DataManager();
    expect(await back.loadFromPdf(bytes)).toBe(true);
    expect(back.trappings).toEqual(["lina", "sakwa", "koc"]);
    expect(back.money).toEqual({ zk: 1, s: 0, p: 14 });

    back.trappings = ["lina", "koc", "namiot"];
    back.money = { zk: 0, s: 5, p: 0 };
    const again = new DataManager();
    expect(await again.loadFromPdf(await back.exportToPdf())).toBe(true);
    expect([...again.trappings].sort()).toEqual(["koc", "lina", "namiot"]);
    expect(again.money).toEqual({ zk: 0, s: 5, p: 0 });
  }, 30000);

  it("dluga lista miesci sie na karcie bez gubienia wpisow", async () => {
    const list = Array.from({ length: 50 }, (_, i) => `rzecz ${i + 1}`);
    const dm = new DataManager();
    dm.createFromRace(input({ trappings: list }));
    const back = new DataManager();
    await back.loadFromPdf(await dm.exportToPdf(card()));
    const text = `${back.trappings.join(", ")},`;
    for (const x of list) expect(text).toContain(`${x},`);
  }, 30000);

  it("nowa rzecz przy pelnej karcie nie ginie", async () => {
    const list = Array.from({ length: 35 }, (_, i) => `rzecz ${i + 1}`);
    const dm = new DataManager();
    dm.createFromRace(input({ trappings: list }));
    const full = new DataManager();
    await full.loadFromPdf(await dm.exportToPdf(card()));
    full.trappings = [...full.trappings, "namiot", "lina"];
    const back = new DataManager();
    await back.loadFromPdf(await full.exportToPdf());
    const text = `${back.trappings.join(", ")},`;
    for (const x of [...list, "namiot", "lina"]) expect(text).toContain(`${x},`);
  }, 30000);
});

describe("rasowe wpisy do doprecyzowania", () => {
  it("ukosnik w nazwie talentu nie jest wyborem", () => {
    expect(needsSpecialization(parseSpecialization("Czytanie/Pisanie"))).toBe(false);
    expect(needsSpecialization(parseSpecialization("Odporny na (Dowolne Zagrożenie)"))).toBe(true);
    expect(needsSpecialization(parseSpecialization("Wyczulony Zmysł (Dowolny)"))).toBe(true);
  });
});
