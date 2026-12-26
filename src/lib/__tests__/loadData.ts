import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { setGameData } from "../gameData";
import type {
  ClassesData,
  NamesData,
  ProfessionTitlesData,
  WeaponsData,
  PrayersData,
  ProfessionsData,
  RacesData,
  SkillsData,
  SpellsData,
  TalentsData,
  AgeOptionsData,
  ModifiersData,
  HomeStatuses,
  OriginsData,
  StartingCareersData
} from "../types";

const here = dirname(fileURLToPath(import.meta.url));
const dataDir = resolve(here, "../../../public/data");

function readJson<T>(name: string): T {
  return JSON.parse(readFileSync(resolve(dataDir, name), "utf-8")) as T;
}

function optionalJson<T>(name: string): T | undefined {
  return existsSync(resolve(dataDir, name)) ? readJson<T>(name) : undefined;
}

/** Laduje kanoniczne dane gry z public/data do modulu gameData (dla testow). */
export function loadTestGameData(): void {
  setGameData({
    professions: readJson<ProfessionsData>("professions.json"),
    classes: readJson<ClassesData>("classes.json"),
    talents: readJson<TalentsData>("talents.json"),
    skills: readJson<SkillsData>("skills.json"),
    races: readJson<RacesData>("races.json"),
    spells: readJson<SpellsData>("spells.json"),
    prayers: readJson<PrayersData>("prayers.json"),
    names: readJson<NamesData>("names.json"),
    professionTitles: readJson<ProfessionTitlesData>("profession_titles.json"),
    weapons: readJson<WeaponsData>("weapons.json"),
    origins: optionalJson<OriginsData>("origins.json"),
    homeStatuses: optionalJson<HomeStatuses>("statuses.domowe.json"),
    startingCareers: optionalJson<StartingCareersData>("starting_careers.json"),
    ageOptions: optionalJson<AgeOptionsData>("age_options.json"),
    modifiers: readJson<ModifiersData>("modifiers.json")
  });
}
