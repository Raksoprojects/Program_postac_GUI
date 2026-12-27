<script lang="ts">
  import Modal from "./Modal.svelte";
  import SpecializationModal from "./SpecializationModal.svelte";
  import CharacteristicBonusModal from "./CharacteristicBonusModal.svelte";
  import CreatorAppearance, { type Looks } from "./CreatorAppearance.svelte";
  import CreatorCareer from "./CreatorCareer.svelte";
  import CreatorAdvances from "./CreatorAdvances.svelte";
  import CreatorEquipment from "./CreatorEquipment.svelte";
  import CreatorSummary from "./CreatorSummary.svelte";
  import { tick } from "svelte";
  import { store, ATTRIBUTE_FULL_NAMES } from "../lib/store.svelte";
  import * as gameData from "../lib/gameData";
  import {
    parseSpecialization,
    needsSpecialization,
    type SpecInfo
  } from "../lib/specialization";
  import {
    rollK100,
    rollRaceCharacteristics,
    characteristicBonus,
    computeWounds,
    movementSteps,
    ageEffectLabels,
    applyAgeLuck,
    homeLuckPool,
    homePoolNeedsRuling,
    mergeAgeEffects,
    raceWithAge,
    type CharacteristicRolls
  } from "../lib/creation";
  import {
    addMoney,
    advancesProblem,
    buildCareerInput,
    careerBonusPd,
    careerTables,
    emptyAdvancePick,
    emptyCareerPick,
    emptyMoney,
    moneyRule,
    resolveKit,
    rollMoney,
    startingKit,
    startingLevel,
    type AdvancePick,
    type CareerPick,
    type KitItem
  } from "../lib/creationCareer";
  import { ATTRIBUTES } from "../lib/rules";
  import type { Money, RaceCreationInput } from "../lib/types";

  let { onClose }: { onClose: () => void } = $props();

  const raceNames = gameData.allRaceNames();

  const STEP_LABELS = {
    race: "Rasa",
    looks: "Wiek i wygląd",
    chars: "Cechy",
    points: "Punkty",
    skills: "Umiejętności",
    talents: "Talenty",
    career: "Profesja",
    advances: "Rozwinięcia",
    kit: "Wyposażenie",
    summary: "Podsumowanie"
  };
  type StepId = keyof typeof STEP_LABELS;

  let step = $state<StepId>("race");
  const DEFAULT_NAME = "Nowa Postać";
  let name = $state(DEFAULT_NAME);
  let nameSex = $state<"M" | "K">("M");

  function rollName(): void {
    const n = gameData.randomName(raceName, nameSex);
    if (n) name = n;
  }

  // Krok 1 - rasa
  let raceName = $state("");
  let rolledRace = $state("");
  let raceRoll = $state<number | null>(null);
  // Pochodzenie (lokacja startowa) - opcjonalne, modyfikuje umiej./talenty rasowe.
  let originName = $state("");

  // Wiek i wyglad; opcje wieku zmieniaja pule punktow, wiec krok jest przed cechami.
  const emptyLooks = (): Looks => ({ age: "", height: "", eyes: "", hair: "" });
  let ageIds = $state<string[]>([]);
  let looks = $state<Looks>(emptyLooks());

  // Cechy
  type CharMode = "ordered" | "rearranged" | "pointbuy" | "sandbox";
  /** Minimalna i maksymalna wartosc przydzialu w trybie punktowym oraz pula. */
  const POINT_MIN = 4;
  const POINT_MAX = 18;
  const POINT_POOL = 100;

  let rolls = $state<CharacteristicRolls | null>(null);
  let charMode = $state<CharMode>("ordered");
  /** Czy wykonano przerzut (0 PD, ale zamiana wynikow nadal dozwolona). */
  let rerolled = $state(false);
  /** Wartosc rzutu 2k10 przypisana aktualnie do danej cechy (do zamiany). */
  let rollAssign = $state<Record<string, number>>({});
  /** Przydzial punktow w trybie punktowym (start: POINT_MIN na kazda ceche). */
  let pointAlloc = $state<Record<string, number>>({});
  /** Recznie wpisane wartosci w trybie piaskownicy. */
  let sandboxVals = $state<Record<string, number>>({});

  // Los / Hart
  let fate = $state(0);
  let resilience = $state(0);

  // Umiejetnosci rasowe (nazwa -> 0 | 5 | 3)
  let skillChoice = $state<Record<string, number>>({});
  // Wybrana specjalizacja dla umiejetnosci typu "(Dowolny)"/wyboru (raw -> pelna nazwa).
  let skillSpec = $state<Record<string, string>>({});
  // Oczekujacy wybor specjalizacji przy zaznaczaniu umiejetnosci.
  let specTarget = $state<{ skill: string; val: number; info: SpecInfo } | null>(null);
  let specError = $state("");

  // Talenty rasowe
  // Wybrana specjalizacja talentu "(Dowolny)" (nazwa z listy -> pelna nazwa).
  let talentSpecs = $state<Record<string, string>>({});
  let talentSpecTarget = $state<{ talent: string; info: SpecInfo } | null>(null);
  let talentChoice = $state<Record<number, string>>({});
  // Losowe talenty rasowe - kazdy w osobnym slocie z wlasnym rzutem k100,
  // przerzutem i usunieciem (pkt 3). Klucz = numer slotu (0..liczba-1).
  let randomRolls = $state<Record<number, { roll: number; talent: string }>>({});
  let randomTalents = $derived(Object.values(randomRolls).map((r) => r.talent));
  // Komunikat per slot przy rzucie na duplikat / puste pole tabeli.
  let talentRollMsg = $state<Record<number, string>>({});

  // Kolejka wyboru bonusu dla wylosowanych/wybranych talentow +cecha (pkt 22).
  let charBonusQueue = $state<{ name: string; code: string }[]>([]);
  let charBonusIndex = $state(0);

  // Profesja, rozwiniecia i wyposazenie
  let career = $state<CareerPick>(emptyCareerPick());
  let advances = $state<AdvancePick>(emptyAdvancePick());
  let kit = $state<KitItem[]>([]);
  let money = $state<Money | null>(null);
  /** Profesja, dla ktorej przygotowano rozwiniecia i wyposazenie. */
  let preparedFor = $state("");

  const race = $derived(raceName ? gameData.getRace(raceName) : undefined);

  // Pochodzenia dostepne dla wybranej rasy (puste = brak; krok pochodzenia ukryty).
  const raceOrigins = $derived(
    raceName ? gameData.getOrigins(raceName).filter((o) => store.optionalVisible(o.optional)) : []
  );
  const origin = $derived(originName ? gameData.getOrigin(raceName, originName) : undefined);
  /**
   * Rasa z zastosowanym pochodzeniem: pochodzenie NADPISUJE liste umiejetnosci
   * i talentow do wyboru; cechy/Los/Hart/ruch pozostaja rasowe.
   */
  const effRace = $derived.by(() => {
    if (!race) return undefined;
    if (!origin) return race;
    return {
      ...race,
      skills: origin.skills ?? race.skills,
      talents: origin.talents ?? race.talents
    };
  });

  // Opcje wieku i dziedzictwa (Długobrody, Starsi Asurów, Krew Aenariona).
  const ageOptions = $derived(raceName ? gameData.getAgeOptions(raceName) : []);
  const chosenAges = $derived(ageOptions.filter((o) => ageIds.includes(o.id)));
  const ageEffects = $derived(mergeAgeEffects(chosenAges));

  /** Bazowa wartosc rasowa danej cechy (czesc niezalezna od rzutu). */
  function raceBase(attr: string): number {
    return race?.characteristics[attr] ?? 0;
  }

  /** Aktualne wartosci cech wyliczone z trybu i danych pomocniczych. */
  const chars = $derived.by<Record<string, number>>(() => {
    const out: Record<string, number> = {};
    for (const attr of ATTRIBUTES) {
      if (charMode === "sandbox") {
        out[attr] = sandboxVals[attr] ?? 0;
      } else if (charMode === "pointbuy") {
        out[attr] = raceBase(attr) + (pointAlloc[attr] ?? POINT_MIN);
      } else {
        // ordered / rearranged
        out[attr] = rolls ? raceBase(attr) + (rollAssign[attr] ?? 0) : 0;
      }
    }
    return out;
  });

  /** Czy mozna zamieniac wyniki rzutow (przeciaganie): tryb przestawienia lub po przerzucie. */
  const canSwapRolls = $derived(
    !!rolls && (charMode === "rearranged" || rerolled)
  );

  /** Suma rozdanych punktow w trybie punktowym. */
  const pointSpent = $derived(
    ATTRIBUTES.reduce((s, a) => s + (pointAlloc[a] ?? POINT_MIN), 0)
  );
  const pointRemaining = $derived(POINT_POOL - pointSpent);

  const acceptRandomRace = $derived(
    rolledRace !== "" && rolledRace === raceName
  );
  // W piaskownicy zerujemy CALE PD procesu tworzenia (lacznie z bonusem za rase).
  const raceBonusPd = $derived(
    charMode === "sandbox" ? 0 : acceptRandomRace ? 20 : 0
  );
  const charBonusPd = $derived.by(() => {
    if (charMode === "sandbox" || charMode === "pointbuy") return 0;
    if (rerolled || !rolls) return 0;
    return charMode === "ordered" ? 50 : 25;
  });
  const sandbox = $derived(charMode === "sandbox");
  const careerPd = $derived(careerBonusPd(career, sandbox));
  const agePd = $derived(sandbox ? 0 : (ageEffects.xp ?? 0));
  const totalBonusPd = $derived(raceBonusPd + charBonusPd + careerPd + agePd);
  const pdParts = $derived([
    { label: "rasa", value: raceBonusPd },
    { label: "cechy", value: charBonusPd },
    { label: "profesja", value: careerPd },
    ...(agePd ? [{ label: "opcja wieku", value: agePd }] : [])
  ]);

  /** Cechy z opcja wieku, bez rozwiniec z profesji. */
  const attributes = $derived(
    Object.fromEntries(ATTRIBUTES.map((a) => [a, (chars[a] ?? 0) + (ageEffects.characteristics?.[a] ?? 0)]))
  );

  /** Zasady domowe: jedna pula Punktow Przeznaczenia (Przeznaczenie + Bohater). */
  const luckMerged = $derived(gameData.isLuckPoolMerged(store.ruleset));
  const luckPool = $derived(race ? homeLuckPool(race, ageEffects) : 0);

  const agedRace = $derived(race ? raceWithAge(race, ageEffects) : undefined);
  const fatePool = $derived(
    agedRace ? agedRace.fate + agedRace.resilience + agedRace.extraPoints : 0
  );
  /** Przeznaczenie i Bohater po rozdaniu puli i zmianach z opcji wieku. */
  const luckAfterAge = $derived(applyAgeLuck(fate, resilience, ageEffects));
  /** Punkty z puli extraPoints jeszcze nierozdzielone (w trybie domowym zawsze 0). */
  const fateRemaining = $derived(luckMerged ? 0 : fatePool - fate - resilience);

  const plus5Count = $derived(
    Object.values(skillChoice).filter((v) => v === 5).length
  );
  const plus3Count = $derived(
    Object.values(skillChoice).filter((v) => v === 3).length
  );

  const randomTalentCount = $derived(
    effRace ? effRace.talents.reduce((n, t) => n + (t.type === "random" ? t.count : 0), 0) : 0
  );

  // --- Profesja: dane z poprzednich krokow ---
  const originTables = $derived(raceName ? careerTables(raceName, origin) : []);
  const careerLevel = $derived(career.name ? startingLevel(career.name) : undefined);
  const careerMoney = $derived(moneyRule(careerLevel));
  const kitItems = $derived(resolveKit(kit, (o) => store.optionalVisible(o)));

  const resolvedTalent = (raw: string) => gameData.canonicalTalentName(talentSpecs[raw] ?? raw);
  const talentNeedsSpec = (raw: string) => needsSpecialization(parseSpecialization(raw));
  /** Talenty przed wyborem profesji: rasowe, losowe i z opcji wieku. */
  const racialTalents = $derived([...fixedAndChosenTalents(), ...randomTalents].map(resolvedTalent));
  const ownedTalents = $derived([...racialTalents, ...(ageEffects.talents ?? [])]);
  /** Rozwiniecia rasowe i z opcji wieku (nazwa -> liczba). */
  const racialAdvances = $derived.by(() => {
    const out: Record<string, number> = {};
    for (const [raw, v] of Object.entries(skillChoice)) if (v) out[skillSpec[raw] ?? raw] = v;
    for (const [s, v] of Object.entries(ageEffects.skills ?? {})) {
      const key = gameData.findOwnedName(out, s) ?? s;
      out[key] = (out[key] ?? 0) + v;
    }
    return out;
  });

  /** Nowa rasa albo pochodzenie: inna tabela losowania i inne rozwiniecia rasowe. */
  function resetCareer(): void {
    career = emptyCareerPick();
    advances = emptyAdvancePick();
    kit = [];
    money = null;
    preparedFor = "";
  }

  /** Po wyborze profesji: puste rozwiniecia, wyposazenie z rzutami, stale pieniadze (Zloto). */
  function prepareCareer(): void {
    if (!careerLevel || preparedFor === career.name) return;
    preparedFor = career.name;
    advances = emptyAdvancePick(careerLevel);
    kit = startingKit(career.name);
    money = careerMoney?.fixed ? rollMoney(careerMoney) : null;
  }

  function skipCareer(): void {
    career = { ...career, name: "", method: "free", skipped: true };
    preparedFor = "";
    goTo("summary");
  }

  /** Opcje wieku zmieniaja pule punktow, wiec rozdzial zaczyna sie od nowa. */
  function setAgeOptions(ids: string[]): void {
    ageIds = ids;
    fate = race?.fate ?? 0;
    resilience = race?.resilience ?? 0;
  }

  function toggleNations(on: boolean): void {
    store.setShowNations(on);
    if (originName && !store.optionalVisible(gameData.getOrigin(raceName, originName)?.optional)) selectOrigin("");
  }

  // --- Rasa ---
  function selectRace(n: string): void {
    raceName = n;
    resetDerivedFromRace();
  }

  /** Wybor pochodzenia: zmienia pule umiej./talentow, wiec zeruje ich wybory. */
  function selectOrigin(name: string): void {
    originName = name;
    skillChoice = {};
    skillSpec = {};
    talentChoice = {};
    talentSpecs = {};
    resetCareer();
    randomRolls = {};
    talentRollMsg = {};
  }

  function rollRace(): void {
    const r = rollK100();
    raceRoll = r;
    const found = gameData.raceForRoll(r) ?? "Człowiek";
    rolledRace = found;
    raceName = found;
    resetDerivedFromRace();
  }

  function resetDerivedFromRace(): void {
    rolls = null;
    rollAssign = {};
    pointAlloc = {};
    sandboxVals = {};
    rerolled = false;
    charMode = "ordered";
    const def = raceName ? gameData.getRace(raceName) : undefined;
    fate = def ? def.fate : 0;
    resilience = def ? def.resilience : 0;
    skillChoice = {};
    skillSpec = {};
    talentChoice = {};
    talentSpecs = {};
    randomRolls = {};
    talentRollMsg = {};
    originName = "";
    ageIds = [];
    looks = emptyLooks();
    resetCareer();
  }

  // --- Cechy ---
  function rollChars(): void {
    if (!race) return;
    const r = rollRaceCharacteristics(race);
    rolls = r;
    const assign: Record<string, number> = {};
    for (const attr of ATTRIBUTES) assign[attr] = r[attr].roll;
    rollAssign = assign;
    rerolled = false;
    if (charMode !== "ordered" && charMode !== "rearranged") charMode = "ordered";
  }

  function rerollChars(): void {
    if (!race) return;
    const r = rollRaceCharacteristics(race);
    rolls = r;
    const assign: Record<string, number> = {};
    for (const attr of ATTRIBUTES) assign[attr] = r[attr].roll;
    rollAssign = assign;
    rerolled = true; // 0 PD, ale zamiana wynikow nadal dozwolona
  }

  /** Zmiana trybu rozdzialu cech wraz z inicjalizacja danych pomocniczych. */
  function setCharMode(mode: CharMode): void {
    charMode = mode;
    if (mode === "pointbuy") {
      const next: Record<string, number> = {};
      for (const attr of ATTRIBUTES) next[attr] = POINT_MIN; // auto: minimum na kazda
      pointAlloc = next;
    } else if (mode === "sandbox") {
      const next: Record<string, number> = {};
      for (const attr of ATTRIBUTES) next[attr] = chars[attr] ?? 0;
      sandboxVals = next;
    }
  }

  /** Zamienia wartosci rzutow miedzy dwiema cechami (przestawienie / po przerzucie). */
  function swapRolls(a: string, b: string): void {
    if (a === b) return;
    const next = { ...rollAssign };
    const tmp = next[a];
    next[a] = next[b];
    next[b] = tmp;
    rollAssign = next;
  }

  // --- Przeciaganie / dotyk (Pointer Events) do zamiany wynikow ---
  let dragAttr = $state<string | null>(null);
  let dragValue = $state<number | null>(null);
  let dragPos = $state<{ x: number; y: number } | null>(null);
  let selectedAttr = $state<string | null>(null);
  let dragMoved = false;

  function onRollPointerDown(attr: string, e: PointerEvent): void {
    if (!canSwapRolls) return;
    e.preventDefault();
    dragAttr = attr;
    dragValue = rollAssign[attr] ?? 0;
    dragMoved = false;
    dragPos = { x: e.clientX, y: e.clientY };
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  }

  function onRollPointerMove(e: PointerEvent): void {
    if (dragAttr === null) return;
    dragMoved = true;
    dragPos = { x: e.clientX, y: e.clientY };
  }

  function onRollPointerUp(e: PointerEvent): void {
    if (dragAttr === null) return;
    const src = dragAttr;
    const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    const target = el?.closest<HTMLElement>("[data-attr]")?.dataset.attr ?? null;
    if (dragMoved && target && target !== src) {
      swapRolls(src, target);
      selectedAttr = null;
    } else if (!dragMoved) {
      // Dotkniecie bez przeciagniecia = wybor; kolejne dotkniecie zamienia.
      if (selectedAttr && selectedAttr !== src) {
        swapRolls(selectedAttr, src);
        selectedAttr = null;
      } else {
        selectedAttr = selectedAttr === src ? null : src;
      }
    }
    dragAttr = null;
    dragValue = null;
    dragPos = null;
  }

  /** Ustawia przydzial punktowy danej cechy w granicach [MIN, MAX] i puli. */
  function setPointAlloc(attr: string, value: number): void {
    const others = ATTRIBUTES.reduce(
      (s, a) => s + (a === attr ? 0 : pointAlloc[a] ?? POINT_MIN),
      0
    );
    const maxByPool = POINT_POOL - others;
    let v = Math.trunc(Number(value));
    if (!Number.isFinite(v)) v = POINT_MIN;
    v = Math.max(POINT_MIN, Math.min(POINT_MAX, Math.min(v, maxByPool)));
    pointAlloc = { ...pointAlloc, [attr]: v };
  }

  function adjPoint(attr: string, delta: number): void {
    setPointAlloc(attr, (pointAlloc[attr] ?? POINT_MIN) + delta);
  }


  // --- Punkty ---
  // Pula extraPoints rozdzielana niezaleznie miedzy Przeznaczenie i Bohatera.
  // Kazda wartosc nie schodzi ponizej minimum rasowego; suma = fatePool.
  function incFate(): void {
    if (fateRemaining > 0) fate += 1;
  }
  function decFate(): void {
    if (race && fate > race.fate) fate -= 1;
  }
  function incResilience(): void {
    if (fateRemaining > 0) resilience += 1;
  }
  function decResilience(): void {
    if (race && resilience > race.resilience) resilience -= 1;
  }

  // --- Umiejetnosci rasowe ---
  function toggleSkill(skill: string, val: number): void {
    const cur = skillChoice[skill] ?? 0;
    if (cur === val) {
      skillChoice = { ...skillChoice, [skill]: 0 };
      const { [skill]: _drop, ...rest } = skillSpec;
      skillSpec = rest;
      return;
    }
    if (val === 5 && plus5Count >= 3) return;
    if (val === 3 && plus3Count >= 3) return;
    // Umiejetnosc ze specjalizacja "(Dowolny)"/wyboru — zapytaj przed przydzialem.
    const info = parseSpecialization(skill);
    if (needsSpecialization(info) && !skillSpec[skill]) {
      specError = "";
      specTarget = { skill, val, info };
      return;
    }
    skillChoice = { ...skillChoice, [skill]: val };
  }

  function onSkillSpecConfirm(fullName: string): void {
    if (!specTarget) return;
    const { skill, val } = specTarget;
    const target = gameData.normalize(fullName);
    if (effRace?.skills.some((s) => s !== skill && gameData.normalize(skillSpec[s] ?? s) === target)) {
      specError = `„${fullName}” jest już na liście umiejętności rasowych — wybierz inną specjalizację.`;
      return;
    }
    skillSpec = { ...skillSpec, [skill]: fullName };
    skillChoice = { ...skillChoice, [skill]: val };
    specTarget = null;
  }

  function resetSkills(): void {
    skillChoice = {};
    skillSpec = {};
  }

  // --- Talenty rasowe ---
  function selectTalent(idx: number, option: string): void {
    talentChoice = { ...talentChoice, [idx]: option };
  }

  /** Talent wziety juz z innej pozycji rasowej (np. Charyzmatyczny w dwoch wyborach Tilei). */
  function takenElsewhere(idx: number, option: string): boolean {
    const target = gameData.normalize(option);
    return (effRace?.talents ?? []).some((t, i) => {
      if (i === idx || t.type === "random") return false;
      return gameData.normalize(t.type === "fixed" ? t.name : (talentChoice[i] ?? "")) === target;
    });
  }

  function openTalentSpec(talent: string): void {
    specError = "";
    talentSpecTarget = { talent, info: parseSpecialization(talent) };
  }

  function onTalentSpecConfirm(fullName: string): void {
    if (!talentSpecTarget) return;
    const { talent } = talentSpecTarget;
    const full = gameData.canonicalTalentName(fullName);
    const others = [...fixedAndChosenTalents(), ...randomTalents].filter((t) => t !== talent).map(resolvedTalent);
    if (others.some((o) => gameData.normalize(o) === gameData.normalize(full))) {
      specError = `Talent „${full}” postać już ma — wybierz inną specjalizację.`;
      return;
    }
    talentSpecs = { ...talentSpecs, [talent]: full };
    talentSpecTarget = null;
  }

  function fixedAndChosenTalents(): string[] {
    if (!effRace) return [];
    const out: string[] = [];
    effRace.talents.forEach((t, i) => {
      if (t.type === "fixed") out.push(t.name);
      else if (t.type === "choice") {
        const sel = talentChoice[i];
        if (sel) out.push(sel);
      }
    });
    return out;
  }

  const randomSlots = $derived(Array.from({ length: randomTalentCount }, (_, i) => i));

  /** Rzut k100 na talent w danym slocie (takze przerzut zajetego slotu). */
  function rollTalentSlot(slot: number): void {
    if (!race) return;
    const others = Object.entries(randomRolls)
      .filter(([k]) => Number(k) !== slot)
      .map(([, r]) => r.talent);
    const taken = new Set<string>([...fixedAndChosenTalents(), ...others].map(gameData.normalize));
    const roll = rollK100();
    const t = gameData.randomTalentForRoll(roll);
    if (!t) {
      talentRollMsg = { ...talentRollMsg, [slot]: `Rzut ${roll}: brak talentu w tabeli — rzuć ponownie.` };
      return;
    }
    if (taken.has(gameData.normalize(t))) {
      talentRollMsg = { ...talentRollMsg, [slot]: `Rzut ${roll}: „${t}” już posiadany — rzuć ponownie.` };
      return;
    }
    const { [slot]: _drop, ...rest } = talentRollMsg;
    talentRollMsg = rest;
    randomRolls = { ...randomRolls, [slot]: { roll, talent: t } };
  }

  function clearTalentSlot(slot: number): void {
    const { [slot]: _r, ...rolls } = randomRolls;
    randomRolls = rolls;
    const { [slot]: _m, ...msgs } = talentRollMsg;
    talentRollMsg = msgs;
  }

  function clearRandomTalents(): void {
    randomRolls = {};
    talentRollMsg = {};
  }

  // --- Walidacja krokow ---
  const canNext = $derived.by(() => {
    switch (step) {
      case "race":
        return raceName !== "";
      case "chars":
        if (charMode === "pointbuy") return pointRemaining === 0;
        if (charMode === "sandbox")
          return ATTRIBUTES.every((a) => (chars[a] ?? 0) > 0);
        return rolls !== null;
      case "points":
        return fateRemaining === 0;
      case "skills":
        return plus5Count === 3 && plus3Count === 3;
      case "talents":
        return (
          (effRace?.talents.filter((t) => t.type === "choice").length ?? 0) ===
            Object.values(talentChoice).filter(Boolean).length &&
          randomTalents.length === randomTalentCount &&
          [...fixedAndChosenTalents(), ...randomTalents].every((t) => !talentNeedsSpec(t) || talentSpecs[t])
        );
      case "career":
        return career.name !== "" || career.skipped;
      case "advances":
        return !!careerLevel && advancesProblem(careerLevel, advances, ownedTalents, attributes) === "";
      case "kit":
        return money !== null || careerMoney === null;
      default:
        return true;
    }
  });

  const derivedStats = $derived.by(() => {
    if (!race) return null;
    const sB = characteristicBonus(attributes["S"]);
    const wtB = characteristicBonus(attributes["Wt"]);
    const swB = characteristicBonus(attributes["SW"]);
    return {
      wounds: computeWounds(sB, wtB, swB, race.woundsIncludeStrength),
      move: movementSteps(race.movement)
    };
  });

  function manualEdit(attr: string, value: number): void {
    const v = Math.max(0, Math.trunc(value));
    sandboxVals = { ...sandboxVals, [attr]: v };
  }

  /** Bez profesji odpadaja kroki rozwiniec i wyposazenia. */
  const steps = $derived(
    (Object.keys(STEP_LABELS) as StepId[]).filter((id) => !career.skipped || (id !== "advances" && id !== "kit"))
  );
  const stepIndex = $derived(steps.indexOf(step));
  let stepsEl = $state<HTMLElement>();

  async function goTo(id: StepId | undefined): Promise<void> {
    if (!id) return;
    step = id;
    await tick();
    stepsEl?.scrollIntoView({ block: "nearest" });
  }
  function next(): void {
    if (step === "career") prepareCareer();
    void goTo(steps[stepIndex + 1]);
  }
  function back(): void {
    void goTo(steps[stepIndex - 1]);
  }

  /** Dane postaci ze wszystkich krokow (podsumowanie i zapis korzystaja z tych samych). */
  function buildInput(): RaceCreationInput {
    const skillsPlus5 = Object.entries(skillChoice)
      .filter(([, v]) => v === 5)
      .map(([k]) => skillSpec[k] ?? k);
    const skillsPlus3 = Object.entries(skillChoice)
      .filter(([, v]) => v === 3)
      .map(([k]) => skillSpec[k] ?? k);
    const withCareer = !career.skipped && careerLevel ? careerLevel : undefined;
    const income = withCareer?.income && withCareer.income !== withCareer.status ? ` (Dochód: ${withCareer.income})` : "";
    return {
      name: name.trim() || "Nowa Postać",
      race: raceName,
      sex: nameSex,
      characteristics: { ...chars },
      // Zasady domowe: cala pula w polu Przeznaczenia (Bohater = 0).
      fate: luckMerged ? luckPool : luckAfterAge.fate,
      resilience: luckMerged ? 0 : luckAfterAge.resilience,
      wounds: derivedStats?.wounds ?? 0,
      movement: race?.movement ?? 0,
      skillsPlus5,
      skillsPlus3,
      talents: racialTalents,
      experience: totalBonusPd,
      origin: originName,
      details: { ...looks, status: withCareer ? `${withCareer.status ?? ""}${income}` : "" },
      age: {
        names: chosenAges.map((o) => o.name),
        characteristics: ageEffects.characteristics,
        skills: ageEffects.skills,
        talents: ageEffects.talents
      },
      ...(withCareer
        ? {
            career: buildCareerInput(career.name, withCareer, advances),
            trappings: kitItems.trappings,
            weapons: kitItems.weapons,
            armour: kitItems.armour,
            money: addMoney(money ?? emptyMoney(), kitItems.money)
          }
        : {})
    };
  }

  /** Opcje wieku w podsumowaniu: policzone skutki i pelny tekst zasady. */
  const manualNotes = $derived(
    chosenAges.map((o) => ({
      name: o.name,
      applied: ageEffectLabels(o.effects ?? {}).join(", "),
      text: o.text ?? "",
      ruling: luckMerged && homePoolNeedsRuling(o)
    }))
  );

  function finish(): void {
    if (!race) return;
    const input = buildInput();
    store.createFromRace(input);
    // Wylosowane/wybrane talenty +cecha wymagaja jeszcze wyboru bonusu
    // (+5 albo rzut 1k10). Pokazujemy modal po kolei; zamykamy dopiero po
    // ostatnim wyborze.
    const queue: { name: string; code: string }[] = [];
    for (const tname of new Set([...input.talents, ...(input.age?.talents ?? []), input.career?.talent ?? ""])) {
      const code = tname ? gameData.findTalentDef(tname)?.adds_characteristic : undefined;
      if (code) queue.push({ name: tname, code });
    }
    if (queue.length > 0) {
      charBonusQueue = queue;
      charBonusIndex = 0;
      return;
    }
    onClose();
  }

  function onCharBonusConfirm(value: number): void {
    const cur = charBonusQueue[charBonusIndex];
    if (cur) store.setTalentCharacteristicBonus(cur.name, cur.code, value);
    charBonusIndex++;
    if (charBonusIndex >= charBonusQueue.length) {
      charBonusQueue = [];
      charBonusIndex = 0;
      onClose();
    }
  }

  function onCharBonusClose(): void {
    // Zamkniecie bez wyboru = domyslne +5 (talent zawsze podnosi ceche).
    onCharBonusConfirm(5);
  }

  /** Escape, Anuluj, krzyzyk i klikniecie obok: pytanie, gdy cos juz wpisano lub wylosowano. */
  function cancel(): void {
    const started = raceName !== "" || raceRoll !== null || name !== DEFAULT_NAME;
    if (!started || confirm("Zamknąć Kreator bez zapisywania danych?")) onClose();
  }
</script>

{#snippet specButton(talent: string)}
  {#if talentNeedsSpec(talent)}
    <button class="btn-sm ghost" onclick={() => openTalentSpec(talent)}>
      {talentSpecs[talent] ? "✎ Zmień" : "Wybierz specjalizację"}
    </button>
  {/if}
{/snippet}

{#snippet nameField()}
  <div class="fld">
    <span>Nazwa postaci</span>
    <div class="name-row">
      <input type="text" bind:value={name} aria-label="Nazwa postaci" placeholder="Wpisz własne albo wylosuj" />
      <select bind:value={nameSex} aria-label="Płeć postaci" title="Płeć: losowanie imienia i forma nazw profesji">
        <option value="M">mężczyzna</option>
        <option value="K">kobieta</option>
      </select>
      <button type="button" onclick={rollName} title="Losuj imię i nazwisko wg rasy">🎲 Losuj imię</button>
    </div>
  </div>
{/snippet}

<Modal title="Kreator postaci" onClose={cancel}>
  <ol class="steps" bind:this={stepsEl}>
    {#each steps as id, i (id)}
      <li class:active={step === id} class:done={stepIndex > i} title={STEP_LABELS[id]}>
        {i + 1}<span class="step-label">. {STEP_LABELS[id]}</span>
      </li>
    {/each}
  </ol>

  {#if step === "race"}
    <p class="text-dim">Wybierz rasę z listy lub wylosuj ją (k100). Akceptacja
      wylosowanej rasy daje +20&nbsp;PD.</p>
    <div class="race-grid">
      {#each raceNames as n (n)}
        <button
          class="race-btn"
          class:sel={raceName === n}
          onclick={() => selectRace(n)}
        >{n}</button>
      {/each}
    </div>
    <div class="row">
      <button class="ghost" onclick={rollRace}>🎲 Losuj rasę (k100)</button>
      {#if raceRoll !== null}
        <span class="text-dim">Wynik rzutu: <strong>{raceRoll}</strong> → {rolledRace}</span>
      {/if}
    </div>
    {#if acceptRandomRace}
      <p class="bonus">✓ Zaakceptowano wylosowaną rasę: +20 PD</p>
    {/if}
    {#if raceName}
      <label class="check">
        <input type="checkbox" checked={store.showNations} onchange={(e) => toggleNations(e.currentTarget.checked)} />
        Nacje Ludzkości (treści opcjonalne)
      </label>
    {/if}
    {#if raceOrigins.length > 0}
      <label class="fld origin-pick">
        <span>Pochodzenie (lokacja startowa)</span>
        <select value={originName} onchange={(e) => selectOrigin(e.currentTarget.value)}>
          <option value="">— domyślne (rasowe) —</option>
          {#each raceOrigins as o (o.name)}
            <option value={o.name}>{o.name}</option>
          {/each}
        </select>
      </label>
      {#if origin}
        <div class="origin-info">
          {#if origin.description}<p>{origin.description}</p>{/if}
          {#if origin.source}<p class="text-dim">Źródło: {origin.source}. Zastępuje umiejętności i talenty rasowe{origin.startingCareers?.length ? " oraz tabelę profesji" : ""}.</p>{/if}
        </div>
      {/if}
    {/if}
    {#if raceName}{@render nameField()}{/if}
  {/if}

  {#if step === "looks"}
    <CreatorAppearance race={raceName} options={ageOptions} chosen={ageIds} onChange={setAgeOptions} bind:looks />
  {/if}

  {#if step === "chars"}
    <p class="text-dim">Wybierz sposób wyznaczenia cech. Każda cecha = baza rasowa
      + część zmienna (rzut, przydział lub wartość ręczna).</p>
    <fieldset class="modes">
      <label><input type="radio" value="ordered" checked={charMode === "ordered"} onchange={() => setCharMode("ordered")} /> Rzut w kolejności (+50&nbsp;PD)</label>
      <label><input type="radio" value="rearranged" checked={charMode === "rearranged"} onchange={() => setCharMode("rearranged")} /> Rzut z przestawianiem wyników (+25&nbsp;PD)</label>
      <label><input type="radio" value="pointbuy" checked={charMode === "pointbuy"} onchange={() => setCharMode("pointbuy")} /> Rozdział punktowy — {POINT_POOL} pkt (0&nbsp;PD)</label>
      <label><input type="radio" value="sandbox" checked={charMode === "sandbox"} onchange={() => setCharMode("sandbox")} /> Piaskownica — pełna ręczna edycja (0&nbsp;PD, zeruje całe PD)</label>
    </fieldset>

    {#if charMode === "ordered" || charMode === "rearranged"}
      <div class="row">
        <button class="primary" onclick={rollChars}>🎲 {rolls ? "Rzuć ponownie od nowa" : "Rzuć na cechy"}</button>
        {#if rolls}<button class="ghost" onclick={rerollChars}>🎲 Przerzuć (0 PD)</button>{/if}
      </div>
      {#if rerolled}
        <p class="text-dim">Po przerzucie bonus PD = 0. Możesz nadal przestawiać wyniki.</p>
      {/if}
      {#if charMode === "rearranged" || rerolled}
        <p class="text-dim">Przeciągnij wartość rzutu (kolumna 2k10) na inną cechę,
          aby je zamienić. Na dotyku: dotknij jednej, potem drugiej.</p>
      {/if}
      {#if rolls}
        <table class="ctab">
          <thead>
            <tr><th>Cecha</th><th>Baza</th><th>2k10</th><th>Wartość</th></tr>
          </thead>
          <tbody>
            {#each ATTRIBUTES as attr (attr)}
              <tr data-attr={attr}>
                <td>{ATTRIBUTE_FULL_NAMES[attr]} <span class="dim">({attr})</span></td>
                <td class="num">{raceBase(attr)}</td>
                <td class="num">
                  {#if canSwapRolls}
                    <button
                      type="button"
                      class="roll-chip"
                      class:sel={selectedAttr === attr}
                      class:dragging={dragAttr === attr}
                      data-attr={attr}
                      onpointerdown={(e) => onRollPointerDown(attr, e)}
                      onpointermove={onRollPointerMove}
                      onpointerup={onRollPointerUp}
                    >{rollAssign[attr] ?? 0}</button>
                  {:else}
                    {rollAssign[attr] ?? 0}
                  {/if}
                </td>
                <td class="num"><strong>{chars[attr] ?? 0}</strong></td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
    {:else if charMode === "pointbuy"}
      <p class="text-dim">Każda cecha startuje z minimum {POINT_MIN}. Rozdaj
        pozostałe punkty (min {POINT_MIN}, maks {POINT_MAX} na cechę).</p>
      <p class="pc" class:done={pointRemaining === 0}>Pozostało: {pointRemaining} / {POINT_POOL}</p>
      <table class="ctab">
        <thead>
          <tr><th>Cecha</th><th>Baza</th><th>Przydział</th><th>Wartość</th></tr>
        </thead>
        <tbody>
          {#each ATTRIBUTES as attr (attr)}
            <tr>
              <td>{ATTRIBUTE_FULL_NAMES[attr]} <span class="dim">({attr})</span></td>
              <td class="num">{raceBase(attr)}</td>
              <td class="num">
                <div class="stepper sm">
                  <button type="button" onclick={() => adjPoint(attr, -1)} disabled={(pointAlloc[attr] ?? POINT_MIN) <= POINT_MIN}>−</button>
                  <input
                    type="number"
                    min={POINT_MIN}
                    max={POINT_MAX}
                    value={pointAlloc[attr] ?? POINT_MIN}
                    oninput={(e) => setPointAlloc(attr, +(e.currentTarget as HTMLInputElement).value)}
                  />
                  <button type="button" onclick={() => adjPoint(attr, 1)} disabled={(pointAlloc[attr] ?? POINT_MIN) >= POINT_MAX || pointRemaining <= 0}>+</button>
                </div>
              </td>
              <td class="num"><strong>{chars[attr] ?? 0}</strong></td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <p class="text-dim">Piaskownica: wpisz dowolne wartości cech. Cały proces
        tworzenia daje 0&nbsp;PD (również bonus za rasę).</p>
      <table class="ctab">
        <thead>
          <tr><th>Cecha</th><th>Wartość</th></tr>
        </thead>
        <tbody>
          {#each ATTRIBUTES as attr (attr)}
            <tr>
              <td>{ATTRIBUTE_FULL_NAMES[attr]} <span class="dim">({attr})</span></td>
              <td class="num">
                <input
                  type="number"
                  min="0"
                  value={sandboxVals[attr] ?? 0}
                  oninput={(e) => manualEdit(attr, +(e.currentTarget as HTMLInputElement).value)}
                />
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
    <p class="bonus">Bonusowe PD z tego kroku: {charBonusPd} &nbsp;·&nbsp; razem: {totalBonusPd} PD</p>
  {/if}

  {#if step === "points" && race}
    <div class="stat-cards">
      <div class="stat"><span>Żywotność</span><strong>{derivedStats?.wounds ?? 0}</strong></div>
      <div class="stat"><span>Szybkość</span><strong>{race.movement}</strong></div>
      <div class="stat"><span>Chód</span><strong>{derivedStats?.move.walk ?? 0}</strong></div>
      <div class="stat"><span>Bieg</span><strong>{derivedStats?.move.run ?? 0}</strong></div>
    </div>
    {#if luckMerged}
      <p class="text-dim">Zasady domowe: Przeznaczenie i Bohater tworzą jedną pulę Punktów Przeznaczenia. Punkty Szczęścia = Przeznaczenie (+ talent Szczęście).</p>
      <div class="distrib">
        <div class="dpair">
          <span>Punkty Przeznaczenia</span>
          <strong>{luckPool}</strong>
        </div>
      </div>
      {#if chosenAges.some(homePoolNeedsRuling)}
        <p class="val-warning">Pula zmieniona przez: {chosenAges.filter(homePoolNeedsRuling).map((o) => o.name).join(", ")}. Podręcznik nie zna wspólnej puli, więc ta wartość jest do decyzji MG.</p>
      {/if}
    {:else}
    <p class="text-dim">Rozdaj pulę {fatePool} pkt na Punkty Przeznaczenia
      i Punkty Bohatera. Minimum rasowe: Przeznaczenie {race.fate}, Bohatera
      {race.resilience}. Pozostało do rozdania: <strong>{fateRemaining}</strong>.</p>
    <div class="distrib">
      <div class="dpair">
        <span>Punkty Przeznaczenia</span>
        <div class="stepper">
          <button onclick={decFate} disabled={fate <= race.fate}>−</button>
          <strong>{fate}</strong>
          <button onclick={incFate} disabled={fateRemaining <= 0}>+</button>
        </div>
        <span class="dim">Punkty Szczęścia = {fate}</span>
      </div>
      <div class="dpair">
        <span>Punkty Bohatera</span>
        <div class="stepper">
          <button onclick={decResilience} disabled={resilience <= race.resilience}>−</button>
          <strong>{resilience}</strong>
          <button onclick={incResilience} disabled={fateRemaining <= 0}>+</button>
        </div>
        <span class="dim">Determinacja = {resilience}</span>
      </div>
    </div>
    <p class="text-dim" class:bonus={fateRemaining === 0}>Rozdysponowano: {fate + resilience} / {fatePool}</p>
    {#if luckAfterAge.fate !== fate || luckAfterAge.resilience !== resilience}
      <p>Po zmianach z opcji „{chosenAges.map((o) => o.name).join(", ")}”:
        Przeznaczenie <strong>{luckAfterAge.fate}</strong>, Bohatera <strong>{luckAfterAge.resilience}</strong>.</p>
    {/if}
    {/if}
  {/if}

  {#if step === "skills" && effRace}
    <p class="text-dim">Wybierz <strong>3</strong> umiejętności po +5 oraz kolejne
      <strong>3</strong> po +3.</p>
    <div class="pick-counters">
      <span class="pc" class:done={plus5Count === 3}>+5: {plus5Count}/3</span>
      <span class="pc" class:done={plus3Count === 3}>+3: {plus3Count}/3</span>
      <button class="ghost btn-sm" onclick={resetSkills} disabled={plus5Count === 0 && plus3Count === 0}>
        Wyczyść
      </button>
    </div>
    <ul class="skill-list">
      {#each effRace.skills as skill (skill)}
        {@const val = skillChoice[skill] ?? 0}
        <li class:has5={val === 5} class:has3={val === 3}>
          <span class="sk-name">{skillSpec[skill] ?? skill}</span>
          <span class="sk-attr dim">{gameData.skillBaseAttr(skill) ?? "?"}</span>
          <button
            class="pick"
            class:on={val === 5}
            disabled={val !== 5 && plus5Count >= 3}
            onclick={() => toggleSkill(skill, 5)}
          >+5</button>
          <button
            class="pick"
            class:on={val === 3}
            disabled={val !== 3 && plus3Count >= 3}
            onclick={() => toggleSkill(skill, 3)}
          >+3</button>
        </li>
      {/each}
    </ul>
  {/if}

  {#if step === "talents" && effRace}
    <p class="text-dim">Talenty rasowe. Dla wyborów „albo” wskaż jeden talent;
      talenty losowe wylosuj z tabeli (k100).</p>
    <ul class="talent-list">
      {#each effRace.talents as t, i (i)}
        <li>
          {#if t.type === "fixed"}
            <span class="tg-fixed">✓ {resolvedTalent(t.name)}</span>
            {@render specButton(t.name)}
          {:else if t.type === "choice"}
            <div class="tg-choice">
              <span class="dim tg-label">Wybierz:</span>
              {#each t.options as opt (opt)}
                <button
                  class="pick"
                  class:on={talentChoice[i] === opt}
                  disabled={takenElsewhere(i, opt)}
                  onclick={() => selectTalent(i, opt)}
                >{opt}</button>
              {/each}
              {#if talentChoice[i]}{@render specButton(talentChoice[i])}{/if}
            </div>
          {:else}
            <span class="dim">Losowe talenty: {t.count}</span>
          {/if}
        </li>
      {/each}
    </ul>
    {#if randomTalentCount > 0}
      <div class="random-talents">
        <div class="row">
          <span class="dim">Losowe talenty: {randomTalents.length}/{randomTalentCount}</span>
          {#if randomTalents.length}
            <button class="btn-sm ghost" onclick={clearRandomTalents}>Wyczyść wszystkie</button>
          {/if}
        </div>
        <ol class="roll-list">
          {#each randomSlots as slot (slot)}
            {@const r = randomRolls[slot]}
            <li>
              {#if r}
                <span class="roll-num">🎲 {r.roll}</span> → <strong>{resolvedTalent(r.talent)}</strong>
                {@render specButton(r.talent)}
                <button class="btn-sm ghost" onclick={() => rollTalentSlot(slot)}>🎲 Przerzuć</button>
                <button class="btn-sm ghost" aria-label="Usuń wynik" onclick={() => clearTalentSlot(slot)}>✕</button>
              {:else}
                <button class="ghost" onclick={() => rollTalentSlot(slot)}>🎲 Rzuć na talent {slot + 1} (k100)</button>
              {/if}
              {#if talentRollMsg[slot]}<span class="msg text-dim"> {talentRollMsg[slot]}</span>{/if}
            </li>
          {/each}
        </ol>
      </div>
    {/if}
  {/if}

  {#if step === "career"}
    <CreatorCareer race={raceName} sex={nameSex} {sandbox} tables={originTables} bind:pick={career} onSkip={skipCareer} />
  {/if}

  {#if step === "advances" && careerLevel}
    <CreatorAdvances level={careerLevel} {attributes} racialSkills={racialAdvances} {ownedTalents} bind:pick={advances} />
  {/if}

  {#if step === "kit"}
    <CreatorEquipment race={raceName} rule={careerMoney} cash={kitItems.money} bind:kit bind:money />
  {/if}

  {#if step === "summary" && race}
    {@render nameField()}
    <CreatorSummary input={buildInput()} pd={pdParts} manual={manualNotes} {luckMerged} />
  {/if}

  {#if dragAttr !== null && dragPos}
    <div class="drag-ghost" style="left:{dragPos.x}px; top:{dragPos.y}px">{dragValue}</div>
  {/if}

  {#snippet footer()}
    <button class="ghost" onclick={cancel}>Anuluj</button>
    {#if stepIndex > 0}<button class="ghost" onclick={back}>Wstecz</button>{/if}
    {#if step !== "summary"}
      <button class="primary" onclick={next} disabled={!canNext}>Dalej</button>
    {:else}
      <button class="primary" onclick={finish}>Utwórz postać</button>
    {/if}
  {/snippet}
</Modal>

{#if specTarget}
  <SpecializationModal
    info={specTarget.info}
    error={specError}
    onConfirm={onSkillSpecConfirm}
    onClose={() => (specTarget = null)}
  />
{/if}

{#if talentSpecTarget}
  <SpecializationModal
    info={talentSpecTarget.info}
    error={specError}
    onConfirm={onTalentSpecConfirm}
    onClose={() => (talentSpecTarget = null)}
  />
{/if}

{#if charBonusQueue.length > 0 && charBonusIndex < charBonusQueue.length}
  <!-- {#key}: nowy modal dla kazdego talentu (inaczej rzut 1k10 przechodzil na nastepny talent). -->
  {#key charBonusIndex}
    <CharacteristicBonusModal
      talentName={charBonusQueue[charBonusIndex].name}
      charCode={charBonusQueue[charBonusIndex].code}
      onConfirm={onCharBonusConfirm}
      onClose={onCharBonusClose}
    />
  {/key}
{/if}

<style>
  .steps {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    list-style: none;
    padding: 0;
    margin: 0 0 var(--space-2);
    font-size: var(--fs-xs, 0.78rem);
  }
  .steps li {
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--surface-2, rgba(255, 255, 255, 0.05));
    color: var(--text-dim, #999);
    border: 1px solid var(--border);
  }
  .steps li.active {
    background: var(--accent-strong);
    color: var(--accent-contrast);
    border-color: var(--accent-strong);
  }
  .steps li.done {
    color: var(--success-strong, #4caf50);
    border-color: var(--success-strong, #4caf50);
  }
  /* Telefon: przy dziesieciu krokach nazwe ma tylko biezacy. */
  @media (max-width: 640px) {
    .steps {
      gap: 4px;
    }
    .steps li {
      padding: 2px 7px;
    }
    .steps li:not(.active) .step-label {
      display: none;
    }
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    flex-wrap: wrap;
  }
  .dim,
  .text-dim {
    color: var(--text-dim, #999);
  }
  .bonus {
    color: var(--success-strong, #4caf50);
    font-weight: 600;
  }

  .race-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
    gap: var(--space-2);
  }
  .race-btn {
    padding: var(--space-2);
    border: 1px solid var(--border);
    background: var(--surface-2, rgba(255, 255, 255, 0.04));
  }
  .race-btn.sel {
    border-color: var(--accent-strong);
    background: var(--accent-strong);
    color: var(--accent-contrast);
  }

  .ctab {
    width: 100%;
    border-collapse: collapse;
  }
  .ctab th,
  .ctab td {
    padding: 4px 8px;
    border-bottom: 1px solid var(--border);
    text-align: left;
  }
  .ctab td.num,
  .ctab th:nth-child(n + 2) {
    text-align: right;
  }
  .ctab input {
    width: 70px;
    text-align: right;
  }
  .modes {
    display: flex;
    flex-direction: column;
    gap: 4px;
    border: 1px solid var(--border);
    border-radius: var(--radius, 6px);
    padding: var(--space-2);
  }
  .modes label {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .roll-chip {
    min-width: 3ch;
    padding: 2px 10px;
    border: 1px solid var(--accent-strong);
    border-radius: var(--radius, 6px);
    background: var(--surface-2, rgba(255, 255, 255, 0.06));
    font-variant-numeric: tabular-nums;
    cursor: grab;
    touch-action: none;
    user-select: none;
  }
  .roll-chip.sel {
    background: var(--accent-strong);
    color: var(--accent-contrast);
  }
  .roll-chip.dragging {
    opacity: 0.4;
  }
  .stepper.sm {
    gap: 4px;
    justify-content: flex-end;
  }
  .stepper.sm input {
    width: 56px;
    text-align: center;
  }
  .stepper.sm button {
    min-width: 28px;
    padding: 2px 6px;
  }
  .drag-ghost {
    position: fixed;
    z-index: 1000;
    transform: translate(-50%, -50%);
    padding: 4px 12px;
    border-radius: var(--radius, 6px);
    background: var(--accent-strong);
    color: var(--accent-contrast);
    font-variant-numeric: tabular-nums;
    pointer-events: none;
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.4);
  }

  .stat-cards {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: var(--space-2);
  }
  .stat {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius, 6px);
  }
  .stat span {
    font-size: var(--fs-xs, 0.78rem);
    color: var(--text-dim, #999);
  }
  .stat strong {
    font-size: var(--fs-lg);
    color: var(--accent-strong);
  }

  .distrib {
    display: flex;
    gap: var(--space-4);
    flex-wrap: wrap;
  }
  .dpair {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .stepper {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .stepper strong {
    min-width: 2ch;
    text-align: center;
    font-size: var(--fs-lg);
  }

  .skill-list,
  .talent-list {
    list-style: none;
    padding: 0;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .skill-list li {
    display: grid;
    grid-template-columns: 1fr auto auto auto;
    align-items: center;
    gap: var(--space-2);
    padding: 4px 6px;
    border: 1px solid var(--border);
    border-radius: var(--radius, 6px);
  }
  .skill-list li.has5 {
    border-color: var(--accent-strong);
  }
  .skill-list li.has3 {
    border-color: var(--success-strong, #4caf50);
  }
  .sk-attr {
    font-size: var(--fs-xs, 0.78rem);
  }
  .pick {
    min-height: auto;
    padding: 2px 10px;
    border: 1px solid var(--border);
    background: transparent;
  }
  .pick.on {
    background: var(--accent-strong);
    color: var(--accent-contrast);
    border-color: var(--accent-strong);
  }
  .pick:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
  .pick-counters {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }
  .pc {
    padding: 2px 10px;
    border-radius: 999px;
    border: 1px solid var(--border);
    font-variant-numeric: tabular-nums;
  }
  .pc.done {
    color: var(--success-strong, #4caf50);
    border-color: var(--success-strong, #4caf50);
  }
  .tg-label {
    align-self: center;
  }
  .tg-fixed {
    color: var(--success-strong, #4caf50);
  }
  .tg-choice {
    display: flex;
    gap: var(--space-2);
    flex-wrap: wrap;
  }

  .random-talents {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .roll-list {
    list-style: none;
    padding: 0;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .roll-list li {
    padding: 4px 8px;
    border: 1px solid var(--border);
    border-radius: var(--radius, 6px);
  }
  .roll-num {
    font-variant-numeric: tabular-nums;
    color: var(--text-dim, inherit);
  }

  .origin-info {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: var(--fs-sm);
  }
  .origin-info p {
    margin: 0;
  }
  .fld {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .name-row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .name-row input {
    flex: 1;
    min-width: calc(180px * var(--ui-scale));
  }
</style>
