import { beforeAll, describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { loadTestGameData } from "./loadData";
import * as gameData from "../gameData";
import type {
  AgeOptionsData,
  ClassesData,
  HomeStatuses,
  OriginsData,
  PrayersData,
  ProfessionTitlesData,
  ProfessionsData,
  SpellsData,
  StartingCareersData
} from "../types";

/** Spojnosc danych dodanych po audycie: statusy domowe, tabele profesji, pochodzenia, Nacje. */

const dataDir = resolve(dirname(fileURLToPath(import.meta.url)), "../../../public/data");
const has = (name: string) => existsSync(resolve(dataDir, name));
const read = <T,>(name: string): T => JSON.parse(readFileSync(resolve(dataDir, name), "utf-8")) as T;

const professions = read<ProfessionsData>("professions.json");
const classes = read<ClassesData>("classes.json");
const titles = read<ProfessionTitlesData>("profession_titles.json");
const originInfo = read<{ origins: Record<string, string> }>("profession_origins.json").origins;
const names = Object.keys(professions);
const STATUS = /^(Brąz|Srebro|Złoto) \d+$/;

beforeAll(() => loadTestGameData());

describe("profesje: pelnosc wpisow", () => {
  it("kazda profesja jest w dokladnie jednej klasie", () => {
    const count = new Map<string, number>();
    for (const c of Object.values(classes)) for (const n of c.careers) count.set(n, (count.get(n) ?? 0) + 1);
    expect(names.filter((n) => count.get(n) !== 1)).toEqual([]);
    expect([...count.keys()].filter((n) => !(n in professions))).toEqual([]);
  });

  it("status kazdego poziomu ma poprawny zapis", () => {
    const bad = names.flatMap((n) => professions[n].levels.filter((l) => !STATUS.test(l.status)).map((l) => `${n}/${l.level}: ${l.status}`));
    expect(bad).toEqual([]);
  });

  it("kazdy poziom ma formy meska i zenska tytulu", () => {
    const missing = names.flatMap((n) => professions[n].levels.map((l) => `${n}|${l.level}`)).filter((k) => titles.titles[k]?.length !== 2);
    expect(missing).toEqual([]);
  });

  it("umiejetnosci nie powtarzaja sie w obrebie poziomu", () => {
    // Powtorzenia miedzy poziomami bywaja w druku (np. Straz Morska: Zeglarstwo), wiec ich nie zglaszamy.
    const bad = names.flatMap((n) =>
      professions[n].levels.flatMap((l) => {
        const all = l.skills.map((s) => s.replace(/\s*\+$/, ""));
        return all.filter((s, i) => all.indexOf(s) !== i).map((s) => `${n}/${l.level}: ${s}`);
      })
    );
    expect(bad).toEqual([]);
  });

  it("wariant wskazuje istniejaca profesje i ma opis pochodzenia", () => {
    for (const n of names) {
      const p = professions[n];
      if (p.variantOf) expect(names, n).toContain(p.variantOf);
      if (p.variantOf || p.onlyRaces || p.optional) expect(originInfo[n], n).toBeTruthy();
    }
  });
});

describe.runIf(has("statuses.domowe.json"))("statusy domowe", () => {
  it("dotycza istniejacych profesji i poziomow, a zapis jest poprawny", () => {
    const { levels } = read<HomeStatuses>("statuses.domowe.json");
    for (const [key, row] of Object.entries(levels)) {
      const [name, lvl] = key.split("|");
      expect(professions[name]?.levels.some((l) => String(l.level) === lvl), key).toBe(true);
      for (const v of [row.status, row.income]) if (v) expect(v, key).toMatch(STATUS);
    }
  });
});

describe.runIf(has("starting_careers.json"))("tabele profesji poczatkowych", () => {
  const data = has("starting_careers.json") ? read<StartingCareersData>("starting_careers.json") : { tables: [] };
  it.each(data.tables.map((t) => [`${t.race}: ${t.id}`, t] as const))("%s: zakres 1-100 bez luk, znane profesje", (_n, table) => {
    let next = 1;
    for (const row of [...table.rows].sort((a, b) => a.min - b.min)) {
      expect(row.min).toBe(next);
      next = row.max + 1;
      if (row.profession) expect(names).toContain(row.profession);
      else expect(row.label).toBeTruthy();
    }
    expect(next).toBe(101);
  });
});

describe.runIf(has("origins.json"))("pochodzenia", () => {
  it("umiejetnosci i talenty sa znane, a zrodlo podane", () => {
    const origins = read<OriginsData>("origins.json");
    for (const [race, list] of Object.entries(origins)) {
      expect(gameData.allRaceNames(), race).toContain(race);
      for (const o of list) {
        expect(o.source, o.name).toBeTruthy();
        const base = (s: string) => gameData.normalize(s.split("(")[0]);
        const skills = new Set(gameData.allSkillNames().map(base));
        for (const s of o.skills ?? []) expect(skills.has(base(s)), `${o.name}: ${s}`).toBe(true);
        for (const t of o.talents ?? []) {
          const list2 = t.type === "fixed" ? [t.name] : t.type === "choice" ? t.options : [];
          for (const n of list2) expect(gameData.findTalentDef(n), `${o.name}: ${n}`).toBeTruthy();
        }
      }
    }
  });
});

describe.runIf(has("age_options.json"))("opcje wieku", () => {
  it("maja zrodlo i znana rase", () => {
    for (const o of read<AgeOptionsData>("age_options.json").options) {
      expect(o.source).toBeTruthy();
      for (const r of [(o as unknown as { race?: string }).race ?? []].flat()) expect(gameData.allRaceNames()).toContain(r);
    }
  });
});

describe("magia i modlitwy", () => {
  const spells = read<SpellsData>("spells.json");
  const prayers = read<PrayersData>("prayers.json");
  it("kazde zaklecie ma znana tradycje, a nazwy w tradycji sa niepowtarzalne", () => {
    const seen = new Set<string>();
    for (const s of spells.spells) {
      expect(spells.lores[s.lore], s.name).toBeTruthy();
      const k = `${s.lore}|${s.name}`;
      expect(seen.has(k), k).toBe(false);
      seen.add(k);
    }
  });
  it("kazdy cud ma znane bostwo i nie powtarza sie", () => {
    const seen = new Set<string>();
    for (const m of prayers.miracles) {
      expect(prayers.deities[m.deity], m.name).toBeTruthy();
      const k = `${m.deity}|${m.aspect ?? ""}|${m.name}`;
      expect(seen.has(k), k).toBe(false);
      seen.add(k);
    }
  });
});
