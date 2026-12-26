/**
 * Dostep do statycznych danych gry WFRP 4ed (port z game_data.py).
 *
 * W odroznieniu od wersji Python dane ladowane sa asynchronicznie (fetch).
 * Po zaladowaniu akcesory dzialaja synchronicznie. Dla testow mozna wstrzyknac
 * dane bezposrednio przez setGameData().
 */

import {
  buildSpecializedName,
  needsSpecialization,
  parseSpecialization,
  type SpecInfo
} from "./specialization";
import type {
  ConditionDef,
  ArtefactsData,
  MagicItemsData,
  NamesData,
  NameTable,
  ProfessionTitlesData,
  Sex,
  WeaponsData,
  SpellDef,
  TreasuresData,
  CareerCompletion,
  CareerPathStep,
  ChoiceSlot,
  ClassesData,
  Developable,
  EntryVariants,
  ModifierDef,
  ModifiersData,
  PrayersData,
  SpellsData,
  GameClass,
  Origin,
  OriginsData,
  Profession,
  ProfessionsData,
  RaceDef,
  RacesData,
  Ruleset,
  AgeOption,
  AgeOptionsData,
  HomeStatuses,
  ProfessionLevel,
  StartingCareersData,
  SkillDef,
  SkillsData,
  SourceFilter,
  SourceGroup,
  Talent,
  TalentsData
} from "./types";

// Dane "resolved" (po zastosowaniu wariantu) - czytane przez akcesory.
let professions: ProfessionsData | null = null;
let classes: ClassesData | null = null;
let talents: TalentsData | null = null;
let skills: SkillsData | null = null;
let races: RacesData | null = null;
let origins: OriginsData = {};
let modifiers: ModifiersData = { categories: [], entries: [] };
let spellsData: SpellsData = { lores: {}, spells: [] };
let prayersData: PrayersData = { deities: {}, blessings: [], miracles: [] };
let namesData: NamesData = {};
let titlesData: ProfessionTitlesData = { professions: {}, titles: {} };
let weaponsData: WeaponsData = { melee: {}, ranged: {}, armour: {}, qualities: {} };
let originsData: Record<string, string> = {};

let homeStatuses: HomeStatuses = { levels: {} };
let startingCareers: StartingCareersData = { tables: [] };
let ageOptions: AgeOptionsData = { options: [] };

// Dane surowe (z wariantami) + nakladka domowa z pliku + aktywny wariant.
let rawModifiers: ModifiersData = { categories: [], entries: [] };
let rawSpells: SpellsData = { lores: {}, spells: [] };
let rawPrayers: PrayersData = { deities: {}, blessings: [], miracles: [] };
let rawProfessions: ProfessionsData | null = null;
let rawTalents: TalentsData | null = null;
let professionsDomowe: ProfessionsData = {};
let activeRuleset: Ruleset = "core";

/** Wstrzykuje dane bezposrednio (uzywane w testach jednostkowych). */
export function setGameData(data: {
  professions: ProfessionsData;
  classes: ClassesData;
  talents: TalentsData;
  skills?: SkillsData;
  races?: RacesData;
  professionsDomowe?: ProfessionsData;
  origins?: OriginsData;
  modifiers?: ModifiersData;
  spells?: SpellsData;
  prayers?: PrayersData;
  names?: NamesData;
  professionTitles?: ProfessionTitlesData;
  weapons?: WeaponsData;
  professionOrigins?: Record<string, string>;
  homeStatuses?: HomeStatuses;
  startingCareers?: StartingCareersData;
  ageOptions?: AgeOptionsData;
  ruleset?: Ruleset;
}): void {
  rawProfessions = data.professions;
  rawTalents = data.talents;
  professionsDomowe = data.professionsDomowe ?? {};
  classes = data.classes;
  skills = data.skills ?? [];
  races = data.races ?? null;
  origins = data.origins ?? {};
  rawModifiers = data.modifiers ?? { categories: [], entries: [] };
  rawSpells = data.spells ?? { lores: {}, spells: [] };
  rawPrayers = data.prayers ?? { deities: {}, blessings: [], miracles: [] };
  namesData = data.names ?? {};
  titlesData = data.professionTitles ?? { professions: {}, titles: {} };
  weaponsData = data.weapons ?? { melee: {}, ranged: {}, armour: {}, qualities: {} };
  originsData = data.professionOrigins ?? {};
  homeStatuses = data.homeStatuses ?? { levels: {} };
  startingCareers = data.startingCareers ?? { tables: [] };
  ageOptions = data.ageOptions ?? { options: [] };
  activeRuleset = data.ruleset ?? "core";
  applyRuleset();
}

/** Czy dane zostaly juz zaladowane. */
export function isGameDataLoaded(): boolean {
  return professions !== null && classes !== null && talents !== null;
}

/** Laduje dane gry z katalogu /data (fetch). Wywolaj raz przy starcie aplikacji. */
export async function loadGameData(
  baseUrl: string = import.meta.env.BASE_URL,
  ruleset: Ruleset = "core"
): Promise<void> {
  const prefix = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  const [p, c, t, s, r, dom, org, mods, sp, pr, nm, ti, wp, po, hs, sc, ao] = await Promise.all([
    fetch(`${prefix}data/professions.json`).then((r) => r.json() as Promise<ProfessionsData>),
    fetch(`${prefix}data/classes.json`).then((r) => r.json() as Promise<ClassesData>),
    fetch(`${prefix}data/talents.json`).then((r) => r.json() as Promise<TalentsData>),
    fetch(`${prefix}data/skills.json`).then((r) => r.json() as Promise<SkillsData>),
    fetch(`${prefix}data/races.json`).then((r) => r.json() as Promise<RacesData>),
    // Nakladka domowa profesji (opcjonalna - moze jeszcze nie istniec).
    fetchOptionalJson<ProfessionsData>(`${prefix}data/professions.domowe.json`),
    // Pochodzenia (opcjonalne - moze jeszcze nie istniec / byc puste).
    fetchOptionalJson<OriginsData>(`${prefix}data/origins.json`),
    // Katalog modyfikatorow (mutacje, wampiryzm, dary...) - opcjonalny.
    fetchOptionalJson<ModifiersData>(`${prefix}data/modifiers.json`),
    // Zaklecia i modlitwy - opcjonalne.
    fetchOptionalJson<SpellsData>(`${prefix}data/spells.json`),
    fetchOptionalJson<PrayersData>(`${prefix}data/prayers.json`),
    // Imiona do losowania w kreatorze - opcjonalne.
    fetchOptionalJson<NamesData>(`${prefix}data/names.json`),
    // Formy meskie/zenskie nazw profesji i tytulow poziomow - opcjonalne.
    fetchOptionalJson<ProfessionTitlesData>(`${prefix}data/profession_titles.json`),
    // Bron i pancerz (katalog) - opcjonalne.
    fetchOptionalJson<WeaponsData>(`${prefix}data/weapons.json`),
    // Pochodzenie profesji spoza podstawki - opcjonalne.
    fetchOptionalJson<{ origins: Record<string, string> }>(`${prefix}data/profession_origins.json`),
    // Zasady domowe: Statusy profesji (Pozycja / Dochod) - opcjonalne.
    fetchOptionalJson<HomeStatuses>(`${prefix}data/statuses.domowe.json`),
    // Kreator: tabele profesji poczatkowych i opcje wieku - opcjonalne.
    fetchOptionalJson<StartingCareersData>(`${prefix}data/starting_careers.json`),
    fetchOptionalJson<AgeOptionsData>(`${prefix}data/age_options.json`)
  ]);
  rawProfessions = p;
  rawTalents = t;
  professionsDomowe = dom ?? {};
  classes = c;
  skills = s;
  races = r;
  origins = org ?? {};
  rawModifiers = mods ?? { categories: [], entries: [] };
  rawSpells = sp ?? { lores: {}, spells: [] };
  rawPrayers = pr ?? { deities: {}, blessings: [], miracles: [] };
  namesData = nm ?? {};
  titlesData = ti ?? { professions: {}, titles: {} };
  weaponsData = wp ?? { melee: {}, ranged: {}, armour: {}, qualities: {} };
  originsData = po?.origins ?? {};
  homeStatuses = hs ?? { levels: {} };
  startingCareers = sc ?? { tables: [] };
  ageOptions = ao ?? { options: [] };
  activeRuleset = ruleset;
  applyRuleset();
}

/** Fetch JSON tolerujacy brak pliku (404 -> null zamiast wyjatku). */
async function fetchOptionalJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** Aktywny wariant zasad. */
export function getRuleset(): Ruleset {
  return activeRuleset;
}

/** Zmienia wariant zasad i przelicza dane resolved. */
export function setRuleset(ruleset: Ruleset): void {
  activeRuleset = ruleset;
  applyRuleset();
}

/** Grupa proweniencji wg pola `source` (do filtra zrodel). */
export function sourceGroup(source: string | null | undefined): SourceGroup {
  const s = normalize(source ?? "");
  if (!s) return "oficjalny_dodatek";
  if (s.includes("podstaw")) return "podstawka"; // "Podrecznik podstawowy"
  if (s.includes("domow")) return "domowe";
  return "oficjalny_dodatek";
}

/** Grupa proweniencji profesji (po nazwie). */
export function professionSourceGroup(name: string): SourceGroup {
  return sourceGroup(getProfession(name)?.source);
}

/** Czy profesja nalezy do "profesji zla" (Chaos itp.). */
export function isEvilProfession(name: string): boolean {
  return getProfession(name)?.evil === true;
}

/** Tresc opcjonalna, do ktorej nalezy profesja (np. "nacje"), albo "". */
export function professionOptional(name: string): string {
  return getProfession(name)?.optional ?? "";
}

/** Tresc opcjonalna, do ktorej nalezy talent, albo "". */
export function talentOptional(name: string): string {
  // Specjalizacja z tresci opcjonalnej: "Inwokacja (Asuryan)", "Magia Tajemna (...)".
  const { base, inner } = parseSpecialization(name);
  if (base && inner) {
    const own = specializationOptional(base, inner);
    if (own) return own;
  }
  return (getTalent(name) ?? findTalentDef(name))?.optional ?? "";
}

/** Tresc opcjonalna, do ktorej nalezy bostwo albo tradycja w specjalizacji talentu, albo "". */
export function specializationOptional(base: string, spec: string): string {
  const b = normalize(base);
  if (b === "inwokacja" || b === normalize("Błogosławieństwo")) return prayersData.deities[spec]?.optional ?? "";
  if (b.startsWith("magia ")) return spellsData.lores[spec]?.optional ?? "";
  // Specjalizacja spotykana wylacznie w profesjach albo pochodzeniach opcjonalnych.
  specCache ??= buildSpecIndex();
  return optionalSpecs.get(`${b}|${normalize(spec)}`) ?? "";
}

/** Ta sama rasa mimo szyku wyrazow: "Wysoki elf" = "elf wysoki", "Krasnolud (Norska)" = "krasnolud". */
export function sameRace(a: string, b: string): boolean {
  const key = (s: string) => normalize(s.split("(")[0]).split(" ").filter(Boolean).sort().join(" ");
  return key(a) === key(b);
}

/** Czy rasa postaci moze miec te profesje (warianty tylko dla wybranych ras). */
export function professionAllowsRace(name: string, race: string): boolean {
  const only = getProfession(name)?.onlyRaces;
  if (!only?.length) return true;
  // Rasa na karcie bywa wpisana recznie ("Krasnolud z Karak Norn"), stad drugi warunek.
  return only.some((x) => sameRace(x, race) || normalize(race).startsWith(normalize(x)));
}

/** Czy profesja jest dla tej rasy w podreczniku (lista ras przy profesji), np. w kreatorze. */
export function professionListsRace(name: string, race: string): boolean {
  if (!professionAllowsRace(name, race)) return false;
  const races = getProfession(name)?.races ?? [];
  return !races.length || races.some((x) => sameRace(x, race));
}

/** Grupa proweniencji talentu (po nazwie). */
export function talentSourceGroup(name: string): SourceGroup {
  // Wariant ze specjalizacja ("Magia Tajemna (Ognia)") - zrodlo szablonu.
  return sourceGroup((getTalent(name) ?? findTalentDef(name))?.source);
}

/** Krotka nazwa zrodla do list wyboru ("Podstawka", "PG: Wysokie Elfy", "Warriors of Chaos, nieof."). */
export function sourceShort(source: string | undefined | null): string {
  const s = (source ?? "").trim();
  if (!s) return "";
  if (/^Podręcznik podstawowy/i.test(s)) return "Podstawka";
  const pg = /^Podręcznik Gracza:\s*(.+)$/i.exec(s);
  if (pg) return `PG: ${pg[1]}`;
  return s.replace(/\s*\(nieoficjalny\)/i, ", nieof.");
}

/** Nazwa z dopiskiem zrodla w nawiasie, np. "Mistrz Miecza (Podstawka)". */
export function withSource(name: string, source: string | undefined | null): string {
  const s = sourceShort(source);
  return s ? `${name} (${s})` : name;
}

/**
 * Poziomy profesji z danych (Wysokie Elfy maja profesje 1-5 i zaczynajace
 * sie od 3. poziomu); profesja spoza bazy - 1-4.
 */
export function professionLevels(name: string): number[] {
  const lv = (getProfession(name)?.levels ?? []).map((l) => l.level).filter((n) => Number.isFinite(n));
  return lv.length ? [...new Set(lv)].sort((a, b) => a - b) : [1, 2, 3, 4];
}

/** Poziom przyciety do zakresu poziomow profesji. */
export function clampProfessionLevel(name: string, level: number): number {
  const lv = professionLevels(name);
  const n = Math.trunc(Number(level)) || lv[0];
  return Math.max(lv[0], Math.min(lv[lv.length - 1], n));
}

/** Skad wywodzi sie profesja (profession_origins.json), np. "Czarodziej Kolegium Płomienia...". */
export function professionOrigin(name: string): string {
  return originsData[name] ?? "";
}

/** Zrodlo profesji ze strona, np. "Wiatry Magii, s. 128". */
export function professionSourceFull(name: string): string {
  const p = getProfession(name);
  if (!p?.source) return "";
  return p.page ? `${p.source}, s. ${p.page}` : p.source;
}

/** Zrodlo profesji (pole source). */
export function professionSource(name: string): string {
  return getProfession(name)?.source ?? "";
}

/** Zrodlo talentu (takze wariantu ze specjalizacja, np. "Magia Tajemna (Ognia)"). */
export function talentSource(name: string): string {
  return (getTalent(name) ?? findTalentDef(name))?.source ?? "";
}

/** Czy grupa proweniencji przechodzi przez wybrany preset filtra. */
export function matchesSourceFilter(group: SourceGroup, filter: SourceFilter): boolean {
  switch (filter) {
    case "podstawka":
      return group === "podstawka";
    case "podstawka_dodatki":
      return group === "podstawka" || group === "oficjalny_dodatek";
    case "domowe":
      return group === "domowe";
    case "wszystko":
    default:
      return true;
  }
}

/** Wybiera blok wariantu dla danego trybu (fallback domowe -> pod_bronia). */
function pickVariant<T>(
  variants: EntryVariants<T> | undefined,
  ruleset: Ruleset
): Partial<T> | null {
  if (!variants) return null;
  if (ruleset === "domowe") return variants.domowe ?? variants.pod_bronia ?? null;
  if (ruleset === "pod_bronia") return variants.pod_bronia ?? null;
  return null;
}

/**
 * Dane po zastosowaniu wariantow w dowolnym miejscu struktury: kazdy obiekt z polem
 * `variants` dostaje pola aktywnego wariantu. Bez wariantow zwraca ten sam obiekt.
 */
export function resolveVariants<T>(data: T, ruleset: Ruleset = activeRuleset): T {
  if (Array.isArray(data)) {
    let changed = false;
    const out = data.map((x) => {
      const y = resolveVariants(x, ruleset);
      if (y !== x) changed = true;
      return y;
    });
    return (changed ? out : data) as T;
  }
  if (!data || typeof data !== "object") return data;
  const { variants, ...rest } = data as Record<string, unknown> & { variants?: EntryVariants<Record<string, unknown>> };
  let out: Record<string, unknown> | null = variants ? { ...rest, ...pickVariant(variants, ruleset) } : null;
  for (const [k, v] of Object.entries(out ?? rest)) {
    const y = resolveVariants(v, ruleset);
    if (y !== v) {
      out ??= { ...rest };
      out[k] = y;
    }
  }
  return (out ?? data) as T;
}

/** Talent po zastosowaniu wariantu (pola wariantu nadpisuja baze). */
function resolveTalentEntry(base: Talent, ruleset: Ruleset): Talent {
  const { variants, ...rest } = base;
  const v = pickVariant(variants, ruleset);
  return (v ? { ...rest, ...v } : rest) as Talent;
}

/**
 * Profesja po zastosowaniu wariantu. Kolejnosc nadpisan (pole-po-polu):
 * baza -> inline variant (pod_bronia/domowe) -> nakladka z professions.domowe.json.
 */
function resolveProfessionEntry(name: string, base: Profession, ruleset: Ruleset): Profession {
  const { variants, ...rest } = base;
  let out = rest as Profession;
  const v = pickVariant(variants, ruleset);
  if (v) out = { ...out, ...v };
  if (ruleset === "domowe") {
    const dom = professionsDomowe[name] ?? domoweByNormalized(name);
    if (dom) {
      const { variants: _dv, ...domRest } = dom;
      out = { ...out, ...domRest };
    }
  }
  return out;
}

/** Znajduje wpis nakladki domowej po dopasowaniu znormalizowanym. */
function domoweByNormalized(name: string): Profession | undefined {
  const target = normalize(name);
  if (!target) return undefined;
  for (const key of Object.keys(professionsDomowe)) {
    if (normalize(key) === target) return professionsDomowe[key];
  }
  return undefined;
}

/**
 * Derywuje dane resolved (talenty + profesje) z danych surowych wg aktywnego
 * wariantu. W trybie domowym dokleja tez NOWE profesje z professions.domowe.json.
 */
function applyRuleset(): void {
  specCache = null;
  canonCache = null;
  modifiers = resolveVariants(rawModifiers);
  spellsData = resolveVariants(rawSpells);
  prayersData = resolveVariants(rawPrayers);
  resolvedArtefacts = null;
  if (rawTalents) {
    const out: TalentsData = {};
    for (const [name, base] of Object.entries(rawTalents)) {
      out[name] = resolveTalentEntry(base, activeRuleset);
    }
    talents = out;
  }
  if (rawProfessions) {
    const out: ProfessionsData = {};
    for (const [name, base] of Object.entries(rawProfessions)) {
      out[name] = resolveProfessionEntry(name, base, activeRuleset);
    }
    if (activeRuleset === "domowe") {
      for (const [name, dom] of Object.entries(professionsDomowe)) {
        if (name in out) continue;
        const { variants: _v, ...rest } = dom;
        out[name] = rest as Profession;
      }
    }
    if (activeRuleset === "domowe") {
      applyHomeStatuses(out);
      inheritHomeStatuses(out, rawProfessions);
    }
    professions = out;
    normalizeEarningSkills(professions);
  }
}

/** Zasady domowe (HR-024): Status jako Pozycja / Dochod z statuses.domowe.json. */
function applyHomeStatuses(data: ProfessionsData): void {
  for (const [key, st] of Object.entries(homeStatuses.levels)) {
    const cut = key.lastIndexOf("|");
    const name = key.slice(0, cut);
    const level = Number(key.slice(cut + 1));
    const prof = data[name];
    if (!prof) continue;
    data[name] = {
      ...prof,
      levels: prof.levels.map((l) =>
        l.level === level ? { ...l, status: st.status, income: st.income, statusNote: st.extra } : l
      )
    };
  }
}

/**
 * Wariant profesji (np. Krasnoludzki Inżynier) ma niezmienione poziomy profesji bazowej,
 * wiec dziedziczy ich Status domowy. Poziom zamienny (inny tytul i umiejetnosci) zostaje podrecznikowy.
 */
function inheritHomeStatuses(data: ProfessionsData, raw: ProfessionsData): void {
  for (const [name, prof] of Object.entries(data)) {
    const base = prof.variantOf ? data[prof.variantOf] : undefined;
    const rawBase = prof.variantOf ? raw[prof.variantOf] : undefined;
    if (!base || !rawBase) continue;
    data[name] = {
      ...prof,
      levels: prof.levels.map((l) => {
        if (homeStatuses.levels[`${name}|${l.level}`]) return l;
        // Ten sam poziom moze miec tytul w innym rodzaju (Studentka / Student Prawa) - wtedy
        // o tym, ze jest niezmieniony, swiadcza te same umiejetnosci.
        const skillKey = (x: ProfessionLevel) => [...(x.skills ?? [])].sort().join("|");
        const same = rawBase.levels.some(
          (r) => r.level === l.level && r.status === l.status && (r.title === l.title || skillKey(r) === skillKey(l))
        );
        const home = same ? base.levels.find((b) => b.level === l.level) : undefined;
        return home ? { ...l, status: home.status, income: home.income, statusNote: home.statusNote } : l;
      })
    };
  }
}

/** Skrot Statusu: "Złoto 1" -> "Z1". */
function statusShort(status: string): string {
  const m = /^(Brąz|Srebro|Złoto)\s*(\d+)$/.exec(status.trim());
  return m ? `${m[1][0]}${m[2]}` : status;
}

/** Status poziomu do pokazania: Pozycja albo Pozycja/Dochod, np. "S3" lub "Z1/S4", z pelnym opisem. */
export function statusLabel(level: ProfessionLevel | undefined): { short: string; full: string } {
  if (!level?.status) return { short: "", full: "" };
  const note = level.statusNote ? ` ${level.statusNote}` : "";
  if (!level.income || level.income === level.status) {
    return { short: statusShort(level.status) + note, full: `Status: ${level.status}${note}` };
  }
  return {
    short: `${statusShort(level.status)}/${statusShort(level.income)}${note}`,
    full: `Status (Pozycja): ${level.status}, zarobek (Dochód): ${level.income}${note}`
  };
}

/**
 * Normalizuje umiejetnosci zarobkowe (pkt 19): sufiks "+" przy nazwie
 * umiejetnosci w schemacie profesji oznacza umiejetnosc zarobkowa. Odcinamy
 * "+" (nazwa pozostaje czysta dla dopasowan) i zapisujemy baze do earning_skills.
 */
function normalizeEarningSkills(data: ProfessionsData | null): void {
  if (!data) return;
  for (const prof of Object.values(data)) {
    for (const lvl of prof.levels ?? []) {
      const earning: string[] = [];
      lvl.skills = (lvl.skills ?? []).map((raw) => {
        const trimmed = raw.trimEnd();
        if (trimmed.endsWith("+")) {
          const name = trimmed.slice(0, -1).trimEnd();
          earning.push(name);
          return name;
        }
        return raw;
      });
      if (earning.length) lvl.earning_skills = earning;
    }
  }
}

function requireProfessions(): ProfessionsData {
  if (!professions) throw new Error("Dane gry nie zostaly zaladowane (professions).");
  return professions;
}

function requireClasses(): ClassesData {
  if (!classes) throw new Error("Dane gry nie zostaly zaladowane (classes).");
  return classes;
}

function requireTalents(): TalentsData {
  if (!talents) throw new Error("Dane gry nie zostaly zaladowane (talents).");
  return talents;
}

// ---------------------------------------------------------------------------
// Akcesory
// ---------------------------------------------------------------------------

export function getProfession(name: string): Profession | undefined {
  const profs = requireProfessions();
  const direct = profs[name];
  if (direct) return direct;
  const key = resolveProfessionName(name);
  return key ? profs[key] : undefined;
}

/**
 * Zwraca kanoniczny klucz profesji dla podanej nazwy. Najpierw dokladne
 * dopasowanie, a gdy zawiedzie - dopasowanie po normalizacji (ignoruje
 * roznice w bialych znakach i wielkosci liter). Dzieki temu profesja ustawiona
 * z lekko innym zapisem nadal odnajduje swoj schemat i cechy rozwijalne.
 */
export function resolveProfessionName(name: string): string | undefined {
  if (!name) return undefined;
  const profs = requireProfessions();
  if (name in profs) return name;
  const target = normalize(name);
  if (!target) return undefined;
  for (const key of Object.keys(profs)) {
    if (normalize(key) === target) return key;
  }
  // Forma meska/zenska nazwy (profession_titles.json), np. "Kapłan Shallyi".
  for (const [key, forms] of Object.entries(titlesData.professions)) {
    if (key in profs && forms.some((f) => normalize(f) === target)) return key;
  }
  // Dawne nazwy z bledem w danych (starsze pliki postaci).
  const alias = PROFESSION_ALIASES[target];
  if (alias && alias in profs) return alias;
  return undefined;
}

/** Dawna nazwa (po normalize) -> obecna nazwa profesji. */
const PROFESSION_ALIASES: Record<string, string> = {
  lucznicza: "Łuczniczka"
};

/** Nazwa profesji w formie dla plci (K = zenska); bez danych - nazwa z bazy. */
export function professionDisplayName(profession: string, sex?: Sex | ""): string {
  const forms = titlesData.professions[profession];
  if (!forms || !sex) return profession;
  return forms[sex === "K" ? 1 : 0] || profession;
}

/** Tytul poziomu profesji w formie dla plci; bez danych - tytul z bazy. */
export function levelDisplayTitle(profession: string, level: number, sex?: Sex | ""): string {
  const base = getProfession(profession)?.levels.find((l) => l.level === level)?.title ?? "";
  const forms = titlesData.titles[`${profession}|${level}`];
  if (!forms || !sex) return base;
  return forms[sex === "K" ? 1 : 0] || base;
}

export function getClass(name: string): GameClass | undefined {
  return requireClasses()[name];
}

export function getTalent(name: string): Talent | undefined {
  const all = requireTalents();
  if (name in all) return all[name];
  // Wpis z literowka w wielkosci liter / bez polskich znakow.
  const key = canonMaps().talents.get(normalize(name));
  return key ? all[key] : undefined;
}

/**
 * Definicja talentu dla nazwy z wybrana specjalizacja, np. "Etykieta (Szlachta)"
 * -> wpis "Etykieta (Grupa Społeczna)". Najpierw dokladnie, potem po nazwie bazowej.
 */
export function findTalentDef(name: string): Talent | undefined {
  const direct = getTalent(name);
  if (direct) return direct;
  const all = requireTalents();
  const base = normalize(String(name).split("(")[0]);
  if (!base) return undefined;
  for (const key of Object.keys(all)) {
    if (normalize(key.split("(")[0]) === base) return all[key];
  }
  return undefined;
}

export function allProfessionNames(): string[] {
  return Object.keys(requireProfessions()).sort((a, b) => a.localeCompare(b, "pl"));
}

export function allClassNames(): string[] {
  return Object.keys(requireClasses());
}

export function allTalentNames(): string[] {
  return Object.keys(requireTalents()).sort((a, b) => a.localeCompare(b, "pl"));
}

/** Kanoniczne nazwy wszystkich umiejetnosci (skills.json), posortowane. */
export function allSkillNames(): string[] {
  return (skills ?? []).map((s) => s.name).sort((a, b) => a.localeCompare(b, "pl"));
}

/**
 * Specjalizacje spotykane w danych: z umiejetnosci/talentow profesji, ras i
 * pochodzen (np. "Wiedza (Reikland)"), tradycji magii i bostw. Klucz = baza
 * w malych literach, wartosc = lista specjalizacji. Liczone raz (cache).
 */
let specCache: Map<string, string[]> | null = null;
/** "baza|specjalizacja" (normalize) -> tresc opcjonalna, gdy nie wystepuje w zwyklej. */
let optionalSpecs = new Map<string, string>();

function buildSpecIndex(): Map<string, string[]> {
  const idx = new Map<string, Map<string, string>>();
  const add = (base: string, spec: string) => {
    const b = base.trim().toLowerCase();
    const t = spec.trim();
    const s = t.charAt(0).toUpperCase() + t.slice(1);
    if (!b || !s || s === "..." || /^dowoln/i.test(s)) return;
    if (!idx.has(b)) idx.set(b, new Map());
    const m = idx.get(b)!;
    const prev = m.get(s.toLowerCase());
    // Przy roznej wielkosci liter ("bretoński"/"Bretoński") wygrywa wielka.
    if (!prev || (prev[0] !== prev[0].toUpperCase() && s[0] === s[0].toUpperCase())) m.set(s.toLowerCase(), s);
  };
  const addName = (name: string) => {
    const info = parseSpecialization(name);
    if (info.kind === "choice" && info.base) for (const o of info.options) add(info.base, o);
    else if (info.kind === "choice") for (const o of info.options) addName(o);
    else if (info.base && info.inner) add(info.base, info.inner);
  };
  // Tylko pola skills/talents (wyposazenie pomijamy).
  const walk = (o: unknown, collect = false): void => {
    if (typeof o === "string") {
      if (collect) addName(o);
    } else if (Array.isArray(o)) {
      for (const x of o) walk(x, collect);
    } else if (o && typeof o === "object") {
      for (const [k, v] of Object.entries(o)) walk(v, collect || k === "skills" || k === "talents" || k === "options" || k === "name");
    }
  };
  const profs = Object.values(rawProfessions ?? professions ?? {});
  const places = Object.values(origins).flat();
  walk(profs.filter((p) => !p.optional));
  walk(professionsDomowe);
  walk(races?.races ?? {});
  walk(places.filter((o) => !o.optional));
  const plain = new Set([...idx].flatMap(([b, m]) => [...m.keys()].map((s) => `${normalize(b)}|${normalize(s)}`)));
  optionalSpecs = new Map();
  for (const o of [...profs, ...places]) {
    if (!o.optional) continue;
    const before = new Map([...idx].map(([b, m]) => [b, new Set(m.keys())]));
    walk([o]);
    for (const [b, m] of idx) {
      for (const s of m.keys()) {
        const key = `${normalize(b)}|${normalize(s)}`;
        if (!before.get(b)?.has(s) && !plain.has(key)) optionalSpecs.set(key, o.optional);
      }
    }
  }
  // Tradycje magii: tylko klucze z spells.json (w danych profesji sa warianty "Ogień/Ognia").
  idx.delete("magia tajemna");
  idx.delete("magia chaosu");
  for (const [key, l] of Object.entries(spellsData.lores)) {
    if (l.group === "arcane" && key !== "Tajemna") add("Magia Tajemna", key);
    if (l.group === "chaos") add("Magia Chaosu", key);
  }
  for (const d of Object.keys(prayersData.deities)) {
    add("Błogosławieństwo", d);
    add("Inwokacja", d);
  }
  // Talenty z LAWhammera [dom] biora specjalizacje od umiejetnosci, ktorej dotycza.
  for (const [skill, talent] of [["splatanie magii", "Mistrz Splatania"], ["sztuka", "Fałszerz"], ["występy", "Gwiazdor"], ["muzyka", "Talent Muzyczny"]]) {
    for (const spec of [...(idx.get(skill)?.values() ?? [])]) add(talent, spec);
  }
  const out = new Map<string, string[]>();
  for (const [b, m] of idx) out.set(b, [...m.values()].sort((x, y) => x.localeCompare(y, "pl")));
  return out;
}

/** Podpowiedzi specjalizacji dla bazy, np. "Język" -> ["Bretoński", "Khazalid", ...]. */
export function specializationSuggestions(base: string): string[] {
  specCache ??= buildSpecIndex();
  return specCache.get(base.trim().toLowerCase()) ?? [];
}

/**
 * Szablon wymagajacy specjalizacji ("Język (...)", "Magia Tajemna (Tradycja)")
 * - wpis z bazy z nawiasem-kategoria. Zwraca SpecInfo do okna wyboru albo null.
 */
export function specPlaceholderInfo(name: string): SpecInfo | null {
  const info = parseSpecialization(name);
  if (!info.base || info.inner === null) return null;
  if (needsSpecialization(info)) return info;
  const isSkillTpl = (skills ?? []).some((s) => s.grouped && s.name === name);
  const isTalentTpl = !!talents && name in talents;
  if (!isSkillTpl && !isTalentTpl) return null;
  return { ...info, kind: "free", hint: info.inner === "..." ? "" : info.inner };
}

/** Podobienstwo nazw 0..1 (wspolczynnik Dice na bigramach, po normalize). */
export function nameSimilarity(a: string, b: string): number {
  const grams = (s: string) => {
    const t = ` ${normalize(s)} `;
    const out = new Map<string, number>();
    for (let i = 0; i < t.length - 1; i++) out.set(t.slice(i, i + 2), (out.get(t.slice(i, i + 2)) ?? 0) + 1);
    return out;
  };
  const ga = grams(a);
  const gb = grams(b);
  let common = 0;
  let total = 0;
  for (const [g, n] of ga) {
    common += Math.min(n, gb.get(g) ?? 0);
    total += n;
  }
  for (const n of gb.values()) total += n;
  return total ? (2 * common) / total : 0;
}

/**
 * Najblizsze nazwy z bazy dla pozycji z karty spoza bazy: talenty (z wariantami
 * specjalizacji), umiejetnosci, bron, pancerz.
 */
export function suggestMatches(kind: "talent" | "skill" | "weapon" | "armour" | "quality", name: string, limit = 6): string[] {
  let pool: string[];
  if (kind === "quality") {
    pool = Object.keys(weaponsData.qualities);
  } else if (kind === "talent" || kind === "skill") {
    const base = kind === "talent" ? allTalentNames() : allSkillNames();
    const set = new Set(base);
    for (const n of base) {
      const info = parseSpecialization(n);
      if (info.base && info.inner !== null) for (const v of specializedVariants(info.base)) set.add(v);
    }
    pool = [...set];
  } else if (kind === "weapon") {
    pool = [...Object.keys(weaponsData.melee), ...Object.keys(weaponsData.ranged)];
  } else {
    pool = Object.keys(weaponsData.armour);
  }
  return pool
    .map((n) => ({ n, s: nameSimilarity(name, n) }))
    .filter((x) => x.s > 0.25)
    .sort((x, y) => y.s - x.s)
    .slice(0, limit)
    .map((x) => x.n);
}

/** Pelne nazwy z podpowiedzi, np. "Język (Bretoński)". */
export function specializedVariants(base: string): string[] {
  return specializationSuggestions(base).map((s) => buildSpecializedName(base, s));
}

/** Pelna definicja umiejetnosci kanonicznej wg nazwy (dokladne dopasowanie). */
export function getSkillDef(name: string): SkillDef | undefined {
  const list = skills ?? [];
  const exact = list.find((s) => s.name === name);
  if (exact) return exact;
  const key = SKILL_ALIASES[normalize(name)] ?? canonMaps().skills.get(normalize(name));
  return key ? list.find((s) => s.name === key) : undefined;
}

/**
 * Kod cechy wiodacej dla podanej nazwy umiejetnosci. Dopasowuje takze
 * specjalizacje grupowe, np. "Wiedza (Medycyna)" -> "Wiedza (...)".
 */
export function skillBaseAttr(name: string): string | undefined {
  const exact = getSkillDef(name);
  if (exact) return exact.attr;
  const paren = name.indexOf("(");
  const base = normalize(paren > 0 ? name.slice(0, paren) : name);
  const grouped = (skills ?? []).find(
    (s) => s.grouped && normalize(s.name.slice(0, s.name.indexOf("("))) === base
  );
  return grouped?.attr;
}

// ---------------------------------------------------------------------------
// Rasy (races.json)
// ---------------------------------------------------------------------------

function requireRaces(): RacesData {
  if (!races) throw new Error("Dane gry nie zostaly zaladowane (races).");
  return races;
}

/** Nazwy ras w kolejnosci zdefiniowanej w pliku danych. */
export function allRaceNames(): string[] {
  return Object.keys(requireRaces().races);
}

/** Definicja rasy wg nazwy. */
export function getRace(name: string): RaceDef | undefined {
  return requireRaces().races[name];
}

/**
 * Zasady domowe ("Pełne Domowe"): Przeznaczenie i Bohater tworza jedna pule
 * Punktow Przeznaczenia (wartosc = fate + resilience); Szczescie osobno.
 */
export function isLuckPoolMerged(ruleset: Ruleset = activeRuleset): boolean {
  return ruleset === "domowe";
}

/** Startowe Punkty Przeznaczenia rasy (zasady domowe): luckPool albo suma puli rasy - 1. */
export function startingLuckPool(race: RaceDef): number {
  if (typeof race.luckPool === "number") return race.luckPool;
  return Math.max(0, race.fate + race.resilience + race.extraPoints - 1);
}

/** Lista pochodzen (lokacji startowych) danej rasy; pusta gdy brak. */
export function getOrigins(raceName: string): Origin[] {
  return origins[raceName] ?? [];
}

/** Pojedyncze pochodzenie rasy wg nazwy (lub undefined). */
export function getOrigin(raceName: string, originName: string): Origin | undefined {
  return (origins[raceName] ?? []).find((o) => o.name === originName);
}

/** Tabele i zasady losowania profesji poczatkowej. */
export function getStartingCareers(): StartingCareersData {
  return startingCareers;
}

/** Opcje wieku dla rasy (np. Długobrody) wg aktywnego wariantu zasad. */
export function getAgeOptions(raceName: string): AgeOption[] {
  return resolveVariants(ageOptions.options.filter((o) => o.race === raceName));
}

// ---------------------------------------------------------------------------
// Modyfikatory postaci (modifiers.json): mutacje, wampiryzm, dary...
// ---------------------------------------------------------------------------

/** Kategorie katalogu modyfikatorow w kolejnosci z pliku. */
export function modifierCategories(): ModifiersData["categories"] {
  return modifiers.categories ?? [];
}

/** Wpisy katalogu (opcjonalnie tylko z jednej kategorii). */
export function modifierEntries(categoryId?: string): ModifierDef[] {
  const all = modifiers.entries ?? [];
  return categoryId ? all.filter((e) => e.category === categoryId) : all;
}

/** Etykieta kategorii po id (lub samo id, gdy nieznana). */
export function modifierCategoryLabel(categoryId: string): string {
  return modifierCategories().find((c) => c.id === categoryId)?.label ?? categoryId;
}

/** Stany spoza podrecznika (np. Przymus) wspomniane w tekscie: "zyskuje Stan Przymus", "tyle Stanów Przymus". */
export function mentionedConditions(text: string): ConditionDef[] {
  return (modifiers.conditions ?? []).filter((c) => new RegExp(`Stan\\p{L}*\\s+${c.name}(?!\\p{L})`, "u").test(text));
}

/** Dane zaklec (tradycje + zaklecia). */
export function getSpellsData(): SpellsData {
  return spellsData;
}

/** Dane modlitw (bostwa, blogoslawienstwa, cuda). */
export function getPrayersData(): PrayersData {
  return prayersData;
}

/** Tabela imion rasy (names.json); brak - imiona ludzkie. */
export function getNames(race: string): NameTable | undefined {
  const t = namesData[race] ?? namesData["Człowiek"];
  return t && !Array.isArray(t) ? t : undefined;
}

/** Losowe "Imie Nazwisko" dla rasy i plci (K = kobieta); undefined bez danych. */
export function randomName(race: string, sex: "M" | "K", rng: () => number = Math.random): string | undefined {
  const t = getNames(race);
  if (!t) return undefined;
  const pick = (a: string[]) => (a.length ? a[Math.floor(rng() * a.length)] : undefined);
  const first = pick(sex === "K" ? t.female : t.male);
  if (!first) return undefined;
  const last = pick(t.surnames);
  return last ? `${first} ${last}` : first;
}

/** Katalog broni i pancerzy (weapons.json). */
export function getWeaponsData(): WeaponsData {
  return weaponsData;
}

/** Opis Zalety/Wady broni lub pancerza ("Tarcza 2" -> "Tarcza"; "Giętka" -> "Giętki"). */
export function equipmentQualityDescription(q: string): string {
  // Wybor "Ogłuszający albo Przekłuwający" - opis kazdej opcji.
  const alts = q.split(/\s+albo\s+/i);
  if (alts.length > 1) {
    return alts
      .map((a) => {
        const d = equipmentQualityDescription(a);
        return d ? `${a.trim()}: ${d}` : "";
      })
      .filter(Boolean)
      .join("\n");
  }
  const base = q.replace(/\s*\(?\d+\w?\)?$/, "").trim();
  const d = weaponsData.qualities;
  if (d[base]) return d[base];
  // Odmiana rodzaju: "Giętka"/"Giętkie" -> "Giętki", "Nieprzebijalne" -> "Nieprzebijalny";
  // bez wielkosci liter i polskich znakow.
  const stemOf = (s: string) => normalize(s).replace(/(ie|a|e|y|i)$/, "");
  const stem = stemOf(base);
  const hit = Object.keys(d).find((k) => stemOf(k) === stem);
  return hit ? d[hit] : "";
}

/** Zaklecie po nazwie (pierwsze trafienie). */
export function getSpell(name: string): SpellDef | undefined {
  return spellsData.spells.find((s) => s.name === name);
}

// ----- Generator przedmiotow magicznych (dane ladowane leniwie) -----------

let artefactsData: ArtefactsData | null = null;
let treasuresData: TreasuresData | null = null;
let magicItemsData: MagicItemsData | null = null;
let artefactLoad: Promise<boolean> | null = null;

/** Wstrzykuje dane generatora przedmiotow (testy). */
export function setArtefactData(data: { artefacts: ArtefactsData; treasures?: TreasuresData; magicItems?: MagicItemsData }): void {
  artefactsData = data.artefacts;
  treasuresData = data.treasures ?? null;
  magicItemsData = data.magicItems ?? null;
  resolvedArtefacts = null;
  artefactLoad = Promise.resolve(true);
}

/** Laduje dane generatora przedmiotow (raz, przy pierwszym otwarciu zakladki). */
export function loadArtefactData(baseUrl: string = import.meta.env.BASE_URL): Promise<boolean> {
  if (artefactLoad) return artefactLoad;
  const prefix = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  artefactLoad = Promise.all([
    fetchOptionalJson<ArtefactsData>(`${prefix}data/artefacts.json`),
    fetchOptionalJson<TreasuresData>(`${prefix}data/treasures.json`),
    fetchOptionalJson<MagicItemsData>(`${prefix}data/magic_items.json`)
  ]).then(([a, t, m]) => {
    artefactsData = a;
    treasuresData = t;
    magicItemsData = m;
    resolvedArtefacts = null;
    if (!a) artefactLoad = null;
    return a !== null;
  });
  return artefactLoad;
}

/** Dane przedmiotow po zastosowaniu wariantu zasad (liczone raz na wariant). */
let resolvedArtefacts: {
  artefacts: ArtefactsData | null;
  treasures: TreasuresData | null;
  magicItems: MagicItemsData | null;
} | null = null;

function artefactSet() {
  resolvedArtefacts ??= {
    artefacts: resolveVariants(artefactsData),
    treasures: resolveVariants(treasuresData),
    magicItems: resolveVariants(magicItemsData)
  };
  return resolvedArtefacts;
}

export function getArtefacts(): ArtefactsData | null {
  return artefactSet().artefacts;
}

export function getTreasures(): TreasuresData | null {
  return artefactSet().treasures;
}

export function getMagicItems(): MagicItemsData | null {
  return artefactSet().magicItems;
}

/** Lokalizacja na ciele dla rzutu k100 (tabela locations). */
export function modifierLocationForRoll(roll: number): string | undefined {
  return (modifiers.locations ?? []).find((l) => roll >= l.min && roll <= l.max)?.name;
}

/** Nazwy lokalizacji na ciele (do wyboru recznego). */
export function modifierLocationNames(): string[] {
  return (modifiers.locations ?? []).map((l) => l.name);
}

/** Zwraca rase odpowiadajaca rzutowi k100 (1..100) wg tabeli losowania. */
export function raceForRoll(roll: number): string | undefined {
  const r = requireRaces().races;
  for (const [name, def] of Object.entries(r)) {
    if (roll >= def.randomMin && roll <= def.randomMax) return name;
  }
  return undefined;
}

/** Talent rasowy odpowiadajacy rzutowi k100 (1..100) z tabeli losowych talentow. */
export function randomTalentForRoll(roll: number): string | undefined {
  const row = requireRaces().randomTalentsTable.find((t) => roll >= t.min && roll <= t.max);
  return row?.name;
}

export function careersForClass(className: string): string[] {
  const cls = getClass(className);
  return cls ? [...cls.careers] : [];
}

export function classOfCareer(careerName: string): string | null {
  const prof = getProfession(careerName);
  if (prof && prof.class) return prof.class;
  for (const [cname, cdata] of Object.entries(requireClasses())) {
    if ((cdata.careers || []).includes(careerName)) return cname;
  }
  return null;
}

/** Bonus z cechy = cyfra dziesiatek (np. 37 -> 3). */
export function attributeBonus(value: number): number {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n)) return 0;
  return Math.floor(Math.max(0, n) / 10);
}

/**
 * Twardy limit wykupien talentu. `null` = brak ograniczenia (none) lub limit
 * specjalny, ktorego nie da sie policzyc automatycznie.
 */
export function talentMax(
  talentName: string,
  attributes?: Record<string, number>
): number | null {
  const talent = getTalent(talentName);
  if (!talent) return null;
  const info = talent.max ?? { type: "none" };
  if (info.type === "fixed") {
    return info.value ?? null;
  }
  if (info.type === "characteristic") {
    const attr = info.attr;
    if (attr && attributes && attr in attributes) {
      const bonus = attributeBonus(attributes[attr]);
      return Math.max(1, info.half ? Math.ceil(bonus / 2) : bonus);
    }
    return null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Profesje: tytuly poziomow, dopasowanie, koszty przejsc, kompletowanie
// ---------------------------------------------------------------------------

/** Normalizuje tekst do porownan: male litery, bez nadmiarowych spacji. */
export function normalize(text: string | null | undefined): string {
  if (!text) return "";
  // Porownania odporne na wielkosc liter, brak polskich znakow ("Odpornosc")
  // i spacje przy nawiasach ("Magia Tajemna(Ognia)").
  return String(text)
    .trim()
    .toLowerCase()
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s*\(\s*/g, " (")
    .replace(/\s*\)/g, ")")
    .split(/\s+/)
    .join(" ")
    .trim();
}

/** Mapy znormalizowana nazwa -> nazwa z bazy (talenty, umiejetnosci). */
let canonCache: { talents: Map<string, string>; skills: Map<string, string> } | null = null;

function canonMaps(): { talents: Map<string, string>; skills: Map<string, string> } {
  if (!canonCache) {
    canonCache = {
      talents: new Map(Object.keys(talents ?? {}).map((k) => [normalize(k), k])),
      skills: new Map((skills ?? []).map((s) => [normalize(s.name), s.name]))
    };
  }
  return canonCache;
}

/** Specjalizacja z wielka litera; znana z danych - w zapisie z danych (polskie znaki). */
function canonicalSpec(base: string, spec: string): string {
  const hit = specializationSuggestions(base).find((s) => normalize(s) === normalize(spec));
  if (hit) return hit;
  const t = spec.trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/**
 * Nazwa talentu w zapisie z bazy ("magia tajemna (ognia)" -> "Magia Tajemna (Ognia)",
 * "Odpornosc na Magie" -> "Odporność na Magię"); nieznany - bez zmian.
 */
export function canonicalTalentName(name: string): string {
  const raw = String(name ?? "").trim();
  if (!raw) return raw;
  const maps = canonMaps();
  const exact = maps.talents.get(normalize(renamedTalent(raw)));
  if (exact) return exact;
  const info = parseSpecialization(raw);
  if (info.base && info.inner !== null) {
    const baseKey = [...maps.talents.entries()].find(([k]) => k.split(" (")[0] === normalize(info.base))?.[1];
    if (baseKey) return buildSpecializedName(baseKey.split(" (")[0], canonicalSpec(baseKey.split(" (")[0], info.inner));
  }
  return raw;
}

/** Dawna nazwa talentu (po normalize) -> obecna nazwa w bazie. */
const TALENT_ALIASES: Record<string, string> = {
  [normalize("Szczur Kanałowy")]: "Szczur Tunelowy"
};

/** Obecna nazwa talentu, ktory w starszej wersji bazy nazywal sie inaczej; inne bez zmian. */
export function renamedTalent(name: string): string {
  const now = TALENT_ALIASES[normalize(name)];
  return now && getTalent(now) ? now : name;
}

/** Inne nazwy umiejetnosci (po normalize) -> nazwa w bazie. */
const SKILL_ALIASES: Record<string, string> = {
  "wykuwanie run": "Kowalstwo Run",
  runotworstwo: "Kowalstwo Run",
  // Dawne bledne przeklady w profesjach (Charm, Leadership).
  przekonywanie: "Charyzma",
  przywodztwo: "Dowodzenie",
  // Lore (Beasts): w polskim druku "Zwierzeta" (podstawka s. 80, Zwinne Stopy, Lekkie Palce s. 138 i 140).
  [normalize("Wiedza (Bestie)")]: "Wiedza (Zwierzęta)",
  // Lore (Undead): Wiatry Magii maja "Ozywiency"; "Nieumarli" tylko w dodatkach nieoficjalnych.
  [normalize("Wiedza (Nieumarli)")]: "Wiedza (Ożywieńcy)"
};

/** Czy to dawna nazwa umiejetnosci, zmieniona w bazie. */
export function isRenamedSkill(name: string): boolean {
  return normalize(name) in SKILL_ALIASES;
}

/** Nazwa umiejetnosci w zapisie z bazy (takze grupowej ze specjalizacja); nieznana - bez zmian. */
export function canonicalSkillName(name: string): string {
  const raw = String(name ?? "").trim();
  if (!raw) return raw;
  const alias = SKILL_ALIASES[normalize(raw)];
  if (alias) return alias;
  const maps = canonMaps();
  const exact = maps.skills.get(normalize(raw));
  if (exact && !exact.includes("(")) return exact;
  const info = parseSpecialization(raw);
  const baseKey = maps.skills.get(`${normalize(info.base || raw)} (...)`);
  if (baseKey && info.inner) {
    const base = baseKey.split(" (")[0];
    return buildSpecializedName(base, canonicalSpec(base, info.inner));
  }
  return exact ?? raw;
}

/** Mapa pelnych nazw cech (jak w professions.json) na kody uzywane w GUI. */
export const CHARACTERISTIC_NAME_TO_CODE: Record<string, string> = {
  "walka wręcz": "WW",
  "umiejętności strzeleckie": "US",
  siła: "S",
  wytrzymałość: "Wt",
  inicjatywa: "I",
  zwinność: "Zw",
  zręczność: "Zr",
  inteligencja: "Int",
  "siła woli": "SW",
  ogłada: "Ogd"
};

const CHARACTERISTIC_CODES = new Set([
  "WW",
  "US",
  "S",
  "Wt",
  "I",
  "Zw",
  "Zr",
  "Int",
  "SW",
  "Ogd"
]);

/** Zwraca kod cechy (np. 'Wt') dla pelnej nazwy lub kodu. Pusty string dla nieznanych. */
export function characteristicToCode(name: string): string {
  if (!name) return "";
  const raw = String(name).trim();
  if (CHARACTERISTIC_CODES.has(raw)) return raw;
  return CHARACTERISTIC_CODE_BY_NORM.get(normalize(raw)) ?? "";
}

/** CHARACTERISTIC_NAME_TO_CODE po normalize() (bez polskich znakow). */
const CHARACTERISTIC_CODE_BY_NORM = new Map(
  Object.entries(CHARACTERISTIC_NAME_TO_CODE).map(([k, v]) => [normalize(k), v])
);

/** Zwraca mape {poziom: tytul} dla danej profesji. */
export function professionLevelTitles(professionName: string): Record<number, string> {
  const prof = getProfession(professionName);
  if (!prof) return {};
  const out: Record<number, string> = {};
  for (const lvl of prof.levels ?? []) {
    out[lvl.level] = lvl.title ?? "";
  }
  return out;
}

export interface CareerMatch {
  profession: string;
  level: number;
  title: string;
}

/** Szuka profesji, w ktorej tytul poziomu odpowiada podanemu tekstowi. */
export function findCareerByTitle(title: string): CareerMatch[] {
  const target = normalize(title);
  if (!target) return [];
  const matches: CareerMatch[] = [];
  const profs = requireProfessions();
  // Najpierw: tytul poziomu == nazwa profesji (klucz)
  for (const name of Object.keys(profs)) {
    if (normalize(name) === target) {
      const levels = profs[name].levels;
      const level = levels && levels.length ? (levels[0].level ?? 1) : 1;
      matches.push({ profession: name, level, title: name });
    }
  }
  // Nastepnie: tytul konkretnego poziomu
  for (const [name, prof] of Object.entries(profs)) {
    for (const lvl of prof.levels ?? []) {
      if (normalize(lvl.title) === target) {
        matches.push({ profession: name, level: lvl.level, title: lvl.title });
      }
    }
  }
  // Formy meskie/zenskie (profession_titles.json): nazwa profesji i tytuly poziomow.
  for (const [name, forms] of Object.entries(titlesData.professions)) {
    if (!(name in profs) || !forms.some((f) => normalize(f) === target)) continue;
    const levels = profs[name].levels;
    matches.push({ profession: name, level: levels?.[0]?.level ?? 1, title });
  }
  for (const [key, forms] of Object.entries(titlesData.titles)) {
    if (!forms.some((f) => normalize(f) === target)) continue;
    const i = key.lastIndexOf("|");
    const name = key.slice(0, i);
    if (name in profs) matches.push({ profession: name, level: Number(key.slice(i + 1)), title });
  }
  // Usun duplikaty zachowujac kolejnosc
  const seen = new Set<string>();
  const unique: CareerMatch[] = [];
  for (const match of matches) {
    const key = `${match.profession}|${match.level}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(match);
    }
  }
  return unique;
}

/** Rozbija tekst sciezki profesji (rozdzielony przecinkami) na kroki. */
export function resolveCareerPath(pathText: string): CareerPathStep[] {
  const steps: CareerPathStep[] = [];
  if (!pathText) return steps;
  for (const raw of String(pathText).split(",")) {
    let title = raw.trim();
    if (!title) continue;
    // Eksport dopisuje poziom: "Piromanta 2" albo "Piromanta (2)".
    let explicitLevel: number | null = null;
    const lv = /^(.*?)\s*\(?\s*([1-5])\s*\)?$/.exec(title);
    if (lv && findCareerByTitle(lv[1]).length) {
      title = lv[1].trim();
      explicitLevel = Number(lv[2]);
    }
    const candidates = findCareerByTitle(title);
    if (candidates.length) {
      const best = candidates[0];
      steps.push({
        title,
        profession: best.profession,
        level: explicitLevel ?? best.level,
        resolved: true
      });
    } else {
      steps.push({ title, profession: null, level: null, resolved: false });
    }
  }
  return steps;
}

/** Wyciaga numer poziomu z tekstu pola PDF, np. 'Piromanta (2)' -> 2. */
export function parseCareerLevel(levelText: string): number | null {
  if (!levelText) return null;
  const match = String(levelText).match(/\((\d)\)/);
  return match ? Number.parseInt(match[1], 10) : null;
}

/** Koszt przejscia/awansu profesji wg WFRP 4ed. */
export function careerTransitionCost(
  currentCompleted: boolean,
  sameClass: boolean
): number {
  if (currentCompleted && sameClass) return 100;
  let base = currentCompleted ? 100 : 200;
  if (!sameClass) base += 100;
  return base;
}

/** Dopasowuje umiejetnosc ze schematu do posiadanej (z uwzgl. specjalizacji). */
export function findOwnedSkill<T extends { advanced?: number }>(
  skills: Record<string, T>,
  schemeName: string
): T | null {
  if (schemeName in skills) return skills[schemeName];
  const target = normalize(schemeName);
  for (const [ownedName, data] of Object.entries(skills)) {
    const ownedNorm = normalize(ownedName);
    if (ownedNorm === target) return data;
    // umiejetnosc grupowa: "Wiedza (...)" pasuje do dowolnej specjalizacji
    if (
      schemeName.includes("(") &&
      schemeName.split("(")[0].trim().toLowerCase() === ownedNorm.split("(")[0].trim()
    ) {
      if (target.includes("dowoln") || target.includes("...)") || target.endsWith("()")) {
        return data;
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Wybory specjalizacji w schemacie profesji ("(Dowolna)" / "(A albo B)")
// ---------------------------------------------------------------------------

/**
 * Zapamietane wybory postaci dla wpisow schematu wymagajacych specjalizacji.
 * Klucz = choiceSlotKey(profesja, poziom, wpis), wartosc = pelna wybrana nazwa,
 * np. "Język (Bretoński)".
 */
export type ProfessionChoices = Record<string, string>;

export type { ChoiceSlot };

/** Klucz slotu wyboru: kanoniczna profesja + poziom + oryginalny wpis schematu. */
export function choiceSlotKey(profession: string, level: number, scheme: string): string {
  return `${resolveProfessionName(profession) ?? profession}|${level}|${scheme}`;
}

/** Rozbija klucz slotu na skladowe (do prezentacji w UI). */
export function parseChoiceSlotKey(
  key: string
): { profession: string; level: number; scheme: string } | null {
  const first = key.indexOf("|");
  const second = key.indexOf("|", first + 1);
  if (first < 0 || second < 0) return null;
  return {
    profession: key.slice(0, first),
    level: Number.parseInt(key.slice(first + 1, second), 10) || 1,
    scheme: key.slice(second + 1)
  };
}

/** Czy nazwa znajduje sie w slowniku (dokladnie lub po normalizacji); zwraca klucz. */
export function findOwnedName(
  owned: Record<string, unknown> | undefined,
  name: string
): string | null {
  return ownedKey(owned, name);
}

function ownedKey(owned: Record<string, unknown> | undefined, name: string): string | null {
  if (!owned) return null;
  if (name in owned) return name;
  const target = normalize(name);
  for (const key of Object.keys(owned)) if (normalize(key) === target) return key;
  return null;
}

/**
 * Rozstrzyga wpis schematu profesji. Wpis bez wyboru -> nazwa wprost. Wpis
 * wymagajacy specjalizacji -> zapamietany wybor postaci; dla "A albo B" takze
 * posiadana juz opcja (jednoznaczna). W przeciwnym razie zwraca otwarty slot.
 */
export function resolveSchemeEntry(
  profession: string,
  level: number,
  scheme: string,
  choices: ProfessionChoices = {},
  owned?: Record<string, unknown>
): { name: string; slot?: undefined } | { name?: undefined; slot: ChoiceSlot } {
  const info = parseSpecialization(scheme);
  if (!needsSpecialization(info)) return { name: scheme };
  const key = choiceSlotKey(profession, level, scheme);
  const chosen = choices[key];
  if (chosen) return { name: chosen };
  // Umiejetnosc zapisana dawniej bez specjalizacji (np. samo "Żeglarstwo") pasuje do wpisu "(Dowolne)".
  if (info.kind === "free" && info.base) {
    const bare = owned && Object.keys(owned).find((n) => normalize(n) === normalize(info.base));
    if (bare) return { name: bare };
  }
  if (info.kind === "choice") {
    // Jedna posiadana opcja - to ona; kilka (np. Broń Biała Podstawowa i Dwuręczna)
    // - nie wiadomo, ktora wybral gracz: slot czeka na decyzje.
    const hits = info.options
      .map((opt) => ownedKey(owned, buildSpecializedName(info.base, opt)))
      .filter((h): h is string => Boolean(h));
    if (hits.length === 1) return { name: hits[0] };
  }
  return {
    slot: { key, profession: resolveProfessionName(profession) ?? profession, level, scheme }
  };
}

/** Krok ścieżki kariery na potrzeby agregacji pul (profesja + osiągnięty poziom). */
export interface CareerPathPoolStep {
  profession?: string | null;
  level?: number | null;
}

/**
 * Agreguje elementy rozwijalne z CAŁEJ ścieżki kariery: cechy (kody), umiejętności
 * i talenty ze wszystkich poziomów wszystkich profesji (poziomy ≤ osiągnięty).
 * Służy do kryteriów ukończenia profesji liczonych przez całą ścieżkę. Wpisy
 * z wyborem ("(Dowolna)", "albo") zastępuje zapamiętanym wyborem postaci.
 */
export function careerPathPools(
  careerPath: CareerPathPoolStep[],
  choices: ProfessionChoices = {},
  ownedSkills?: Record<string, unknown>,
  ownedTalents?: Record<string, unknown>
): {
  characteristics: Set<string>;
  skills: Set<string>;
  talents: Set<string>;
} {
  const pools = {
    characteristics: new Set<string>(),
    skills: new Set<string>(),
    talents: new Set<string>()
  };
  for (const step of careerPath ?? []) {
    const profName = step.profession;
    if (!profName) continue;
    const prof = getProfession(profName);
    if (!prof) continue;
    const maxLevel = step.level ?? 1;
    for (const lvl of prof.levels ?? []) {
      const lvlNum = lvl.level;
      if (lvlNum === null || lvlNum === undefined || lvlNum > maxLevel) continue;
      for (const charName of lvl.characteristics ?? []) {
        const code = characteristicToCode(charName);
        if (code) pools.characteristics.add(code);
      }
      // Nierozstrzygniety slot zostaje jako wpis ogolny (dopasowanie grupowe).
      for (const skillName of lvl.skills ?? []) {
        const r = resolveSchemeEntry(profName, lvlNum, skillName, choices, ownedSkills);
        pools.skills.add(r.name ?? skillName);
      }
      for (const talentName of lvl.talents ?? []) {
        const r = resolveSchemeEntry(profName, lvlNum, talentName, choices, ownedTalents);
        pools.talents.add(r.name ?? talentName);
      }
    }
  }
  return pools;
}

/**
 * Sprawdza kompletowanie profesji na danym poziomie (kryteria WFRP 4ed, s. 48).
 * Pula = TYLKO biezaca profesja: umiejetnosci i cechy z poziomow ≤ obecny,
 * talenty z obecnego poziomu. Rozwiniecia zliczane z istniejacych wartosci
 * (wliczaja sie te zdobyte przed rozpoczeciem profesji). Wpis "(Dowolna)" bez
 * zapamietanego wyboru nie zalicza przypadkowej umiejetnosci z grupy.
 * Próg = 5×poziom dla cech/umiejętności; talenty: co najmniej 1 posiadany z obecnego poziomu.
 */
export function isCareerCompleted(
  professionName: string,
  level: number,
  skills: Record<string, { advanced?: number }> = {},
  talents_: Record<string, { advances?: number }> = {},
  attributes: Record<string, { advanced?: number }> = {},
  choices: ProfessionChoices = {}
): CareerCompletion {
  const result: CareerCompletion = {
    completed: false,
    skills_ok: false,
    talents_ok: false,
    characteristics_ok: false,
    skills_done: 0,
    talents_done: 0,
    characteristics_pending: false
  };
  const prof = getProfession(professionName);
  if (!prof) return result;

  // Pula elementów: wyłącznie bieżąca profesja.
  const pools = {
    characteristics: new Set<string>(),
    skills: new Set<string>(),
    talents: new Set<string>()
  };
  for (const lvl of prof.levels ?? []) {
    const lvlNum = lvl.level;
    if (lvlNum === null || lvlNum === undefined || lvlNum > level) continue;
    for (const charName of lvl.characteristics ?? []) {
      const code = characteristicToCode(charName);
      if (code) pools.characteristics.add(code);
    }
    for (const skillName of lvl.skills ?? []) {
      const r = resolveSchemeEntry(professionName, lvlNum, skillName, choices, skills);
      if (r.name !== undefined) pools.skills.add(r.name);
    }
    if (lvlNum !== level) continue;
    for (const talentName of lvl.talents ?? []) {
      const r = resolveSchemeEntry(professionName, lvlNum, talentName, choices, talents_);
      if (r.name !== undefined) pools.talents.add(r.name);
    }
  }

  const skillThreshold = 5 * level;
  let skillsDone = 0;
  for (const skillName of pools.skills) {
    const key = ownedKey(skills, skillName);
    const owned = key ? skills[key] : null;
    if (owned && (owned.advanced ?? 0) >= skillThreshold) {
      skillsDone += 1;
    }
  }
  result.skills_done = skillsDone;
  result.skills_ok = skillsDone >= 8;

  // Talenty: wystarczy posiadac co najmniej 1 talent z obecnego poziomu (s. 48).
  let talentsDone = 0;
  for (const talentName of pools.talents) {
    const key = ownedKey(talents_, talentName);
    const owned = key ? talents_[key] : null;
    if (owned && (owned.advances ?? 0) >= 1) {
      talentsDone += 1;
    }
  }
  result.talents_done = talentsDone;
  result.talents_ok = talentsDone >= 1;

  if (prof.characteristics_pending || pools.characteristics.size === 0) {
    result.characteristics_pending = true;
    result.characteristics_ok = true;
  } else {
    const charThreshold = 5 * level;
    let charsOk = true;
    for (const code of pools.characteristics) {
      const attr = attributes[code];
      if (!attr || (attr.advanced ?? 0) < charThreshold) {
        charsOk = false;
        break;
      }
    }
    result.characteristics_ok = charsOk;
  }

  result.completed = result.skills_ok && result.talents_ok && result.characteristics_ok;
  return result;
}

// ---------------------------------------------------------------------------
// Rozwijalnosc (gating) - co mozna rozwijac w ramach biezacej profesji
// ---------------------------------------------------------------------------

/**
 * Zbiory elementow rozwijalnych "w profesji" dla danego poziomu.
 *
 * Wpisy z wyborem specjalizacji ("Wiedza (Dowolna)", "Muzyka (Bęben albo
 * Piszczałka)") sa zastepowane zapamietanym wyborem postaci (`choices`). Wpis
 * jeszcze nierozstrzygniety NIE trafia do zbioru (nie odblokowuje calej grupy) -
 * zamiast tego jest zwracany jako otwarty slot do wyboru (skillSlots/talentSlots).
 */
export function getCareerDevelopable(
  professionName: string | null,
  currentLevel: number,
  ownedTalents: Record<string, { advances?: number }> = {},
  choices: ProfessionChoices = {},
  ownedSkills?: Record<string, unknown>
): Developable {
  const result: Developable = {
    characteristics: new Set<string>(),
    skills: new Set<string>(),
    talents: new Set<string>(),
    resolved: false,
    skillSlots: [],
    talentSlots: []
  };
  const prof = professionName ? getProfession(professionName) : undefined;
  if (!prof || !professionName) return result;
  result.resolved = true;
  for (const lvl of prof.levels ?? []) {
    const lvlNum = lvl.level;
    if (lvlNum === null || lvlNum === undefined || lvlNum > currentLevel) continue;
    for (const charCode of lvl.characteristics ?? []) {
      const code = characteristicToCode(charCode);
      if (code) result.characteristics.add(code);
    }
    // Umiejetnosci: obecny poziom i wszystkie nizsze (zasady, str. 47).
    for (const skillName of lvl.skills ?? []) {
      const r = resolveSchemeEntry(professionName, lvlNum, skillName, choices, ownedSkills);
      if (r.name !== undefined) result.skills.add(r.name);
      else result.skillSlots.push(r.slot);
    }
    // Talenty: wylacznie obecny poziom (zasady, s. 48 - nizsze poziomy niedostepne).
    if (lvlNum !== currentLevel) continue;
    for (const talentName of lvl.talents ?? []) {
      const r = resolveSchemeEntry(professionName, lvlNum, talentName, choices, ownedTalents);
      if (r.name !== undefined) result.talents.add(r.name);
      else result.talentSlots.push(r.slot);
    }
  }
  return result;
}

/** Czy cecha (kod, np. 'WW') jest rozwijalna w profesji. */
export function isCharacteristicDevelopable(
  charCode: string,
  developable: Developable
): boolean {
  return developable.characteristics.has(charCode);
}

/** Czy umiejetnosc (z uwzgl. specjalizacji/grupy) jest rozwijalna w profesji. */
export function isSkillDevelopable(skillName: string, developable: Developable): boolean {
  const scheme = developable.skills;
  if (!scheme.size) return false;
  if (scheme.has(skillName)) return true;
  const target = normalize(skillName);
  const baseTarget = target.split("(")[0].trim();
  for (const schemeName of scheme) {
    const schemeNorm = normalize(schemeName);
    if (schemeNorm === target) return true;
    const schemeBase = schemeNorm.split("(")[0].trim();
    if (!schemeName.includes("(") && schemeBase === baseTarget) return true;
    if (schemeName.includes("(") && schemeBase === baseTarget) {
      if (
        schemeNorm.includes("dowoln") ||
        schemeNorm.includes("...") ||
        schemeNorm.endsWith("()")
      ) {
        return true;
      }
      if (schemeNorm === target) return true;
    }
  }
  return false;
}

/** Czy talent jest rozwijalny w profesji (obecny poziom lub juz wykupiony). */
export function isTalentDevelopable(talentName: string, developable: Developable): boolean {
  if (developable.talents.has(talentName)) return true;
  const target = normalize(talentName);
  for (const name of developable.talents) if (normalize(name) === target) return true;
  return false;
}

/** Zbior umiejetnosci zarobkowych profesji (nazwy bazowe ze wszystkich poziomow; pkt 19). */
export function getEarningSkills(professionName: string | null): Set<string> {
  const out = new Set<string>();
  if (!professionName) return out;
  const prof = getProfession(professionName);
  if (!prof) return out;
  for (const lvl of prof.levels ?? []) {
    for (const s of lvl.earning_skills ?? []) out.add(s);
  }
  return out;
}

/** Czy dana umiejetnosc jest zarobkowa w podanej profesji (dopasowanie po normalizacji). */
export function isEarningSkill(professionName: string | null, skillName: string): boolean {
  const set = getEarningSkills(professionName);
  if (!set.size) return false;
  if (set.has(skillName)) return true;
  const target = normalize(skillName);
  for (const s of set) if (normalize(s) === target) return true;
  return false;
}
