<script lang="ts">
  import { ATTRIBUTE_FULL_NAMES } from "../lib/store.svelte";
  import * as gameData from "../lib/gameData";
  import {
    CHARACTERISTIC_ADVANCES,
    SKILL_MAX,
    SKILLS_TO_COMPLETE,
    advancesProblem,
    characteristicCodes,
    characteristicsLeft,
    clampAdvance,
    duplicateSkill,
    emptyAdvancePick,
    fiveInEach,
    ownedTimes,
    resolvedEntry,
    skillAdvancesTotal,
    skillsLeft,
    talentAvailable,
    talentLimit,
    withCareerAdvances,
    type AdvancePick
  } from "../lib/creationCareer";
  import { needsSpecialization, parseSpecialization, type SpecInfo } from "../lib/specialization";
  import type { ProfessionLevel } from "../lib/types";
  import SpecializationModal from "./SpecializationModal.svelte";

  let {
    level,
    attributes,
    racialSkills,
    ownedTalents,
    pick = $bindable()
  }: {
    level: ProfessionLevel;
    /** Cechy przed rozwinieciami z profesji. */
    attributes: Record<string, number>;
    /** Rozwiniecia rasowe (i z opcji wieku): nazwa -> liczba. */
    racialSkills: Record<string, number>;
    ownedTalents: string[];
    pick: AdvancePick;
  } = $props();

  let specFor = $state<{ kind: "skill" | "talent"; index: number; info: SpecInfo } | null>(null);
  let specError = $state("");

  const codes = $derived(characteristicCodes(level));
  const charLeft = $derived(characteristicsLeft(pick));
  const skillLeft = $derived(skillsLeft(level, pick));
  const skillTotal = $derived(skillAdvancesTotal(level));
  const problem = $derived(advancesProblem(level, pick, ownedTalents, attributes));
  /** Cechy razem z rozwinieciami - od nich zalezy maksimum talentow. */
  const finalAttributes = $derived(withCareerAdvances(attributes, pick));

  const needsChoice = (scheme: string) => needsSpecialization(parseSpecialization(scheme));
  const isEarning = (scheme: string) => Boolean(level.earning_skills?.includes(scheme));

  function racial(name: string): number {
    const key = name ? gameData.findOwnedName(racialSkills, name) : null;
    return key ? racialSkills[key] : 0;
  }

  function setChar(code: string, value: number): void {
    const cur = pick.characteristics[code] ?? 0;
    pick.characteristics[code] = clampAdvance(value, cur, charLeft, CHARACTERISTIC_ADVANCES);
  }

  function setSkill(i: number, value: number): void {
    pick.skills[i] = clampAdvance(value, pick.skills[i], skillLeft, SKILL_MAX);
  }

  function clearAll(): void {
    pick = emptyAdvancePick(level);
  }

  function openSpec(kind: "skill" | "talent", index: number): void {
    specError = "";
    const scheme = kind === "skill" ? level.skills[index] : level.talents[index];
    specFor = { kind, index, info: parseSpecialization(scheme) };
  }

  /** Posiadane pozycje z tej samej grupy: rasowa umiejetnosc moze byc wyborem profesji. */
  const specOwned = $derived.by(() => {
    if (!specFor || specFor.kind !== "skill" || specFor.info.kind !== "free") return [];
    const base = `${gameData.normalize(specFor.info.base)} (`;
    const index = specFor.index;
    return Object.keys(racialSkills).filter(
      (n) => gameData.normalize(n).startsWith(base) && !duplicateSkill(level, pick, index, n)
    );
  });

  function onSpec(fullName: string): void {
    if (!specFor) return;
    // "Szał Bojowy albo Znak Chaosu (Dowolny)": wybrana opcja sama wymaga doprecyzowania.
    const nested = parseSpecialization(fullName);
    if (needsSpecialization(nested)) {
      specFor = { ...specFor, info: nested };
      return;
    }
    if (specFor.kind === "skill") {
      const name = gameData.canonicalSkillName(fullName);
      if (duplicateSkill(level, pick, specFor.index, name)) {
        specError = `„${name}” jest już na liście tej profesji — wybierz inną specjalizację.`;
        return;
      }
      pick.skillSpecs[specFor.index] = name;
    } else {
      const name = gameData.canonicalTalentName(fullName);
      if (!talentAvailable(name, ownedTalents, finalAttributes)) {
        specError = `„${name}” osiągnął już maksimum — wybierz inną specjalizację.`;
        return;
      }
      pick.talent = specFor.index;
      pick.talentSpec = name;
    }
    specFor = null;
  }

  function chooseTalent(i: number): void {
    const scheme = level.talents[i];
    if (needsChoice(scheme)) {
      openSpec("talent", i);
      return;
    }
    pick.talent = i;
    pick.talentSpec = "";
  }

  /** Opis stanu talentu: posiadany rasowo i maksimum. */
  function talentNote(name: string): string {
    const times = name ? ownedTimes(name, ownedTalents) : 0;
    if (!times) return "";
    const limit = talentLimit(name, finalAttributes);
    if (!talentAvailable(name, ownedTalents, finalAttributes)) return `posiadany, maksimum ${limit}`;
    return `posiadany — kolejne wykupienie${limit ? ` (maks. ${limit})` : ""}`;
  }
</script>

<div class="head">
  <h4>Cechy <span class="pc" class:done={charLeft === 0}>{CHARACTERISTIC_ADVANCES - charLeft}/{CHARACTERISTIC_ADVANCES}</span></h4>
  <button class="ghost btn-sm" onclick={clearAll}>Wyczyść</button>
</div>
<p class="text-dim small">Pięć darmowych rozwinięć w trzech cechach profesji, w dowolnym podziale.</p>
<ul class="list">
  {#each codes as code (code)}
    {@const v = pick.characteristics[code] ?? 0}
    <li>
      <span class="name">{ATTRIBUTE_FULL_NAMES[code]} <span class="text-dim small">({code}) {attributes[code] ?? 0} → {(attributes[code] ?? 0) + v}</span></span>
      <span class="stepper">
        <button aria-label={`Mniej: ${ATTRIBUTE_FULL_NAMES[code]}`} disabled={v <= 0} onclick={() => setChar(code, v - 1)}>−</button>
        <strong>{v}</strong>
        <button aria-label={`Więcej: ${ATTRIBUTE_FULL_NAMES[code]}`} disabled={charLeft <= 0} onclick={() => setChar(code, v + 1)}>+</button>
      </span>
    </li>
  {/each}
</ul>

<div class="head">
  <h4>Umiejętności <span class="pc" class:done={skillLeft === 0}>{skillTotal - skillLeft}/{skillTotal}</span></h4>
  <button class="btn-sm" onclick={() => (pick.skills = fiveInEach(level))}>
    {level.skills.length > SKILLS_TO_COMPLETE ? "Po 5 w osiem" : "Po 5 w każdą"}
  </button>
</div>
<p class="text-dim small">
  Najwyżej {SKILL_MAX} na jedną, rozwinięcia rasowe się nie wliczają. Do ukończenia poziomu trzeba 5 rozwinięć
  w {SKILLS_TO_COMPLETE} umiejętnościach, w tym w zarobkowej (<em>kursywa</em>).
</p>
<ul class="list">
  {#each level.skills as scheme, i (i)}
    {@const name = resolvedEntry(scheme, pick.skillSpecs[i])}
    {@const race = racial(name)}
    {@const v = pick.skills[i]}
    <li class:missing={v > 0 && !name}>
      <span class="name">
        <span class:earning={isEarning(scheme)}>{name || scheme}</span>
        <span class="text-dim small">{gameData.skillBaseAttr(name || scheme) ?? ""}</span>
        {#if race}<span class="small val-success">rasowe +{race}, razem {race + v}</span>{/if}
        {#if needsChoice(scheme)}
          <button class="btn-sm ghost spec" onclick={() => openSpec("skill", i)}>{name ? "✎ Zmień" : "Wybierz specjalizację"}</button>
        {/if}
      </span>
      <span class="stepper">
        <button aria-label={`Mniej: ${name || scheme}`} disabled={v <= 0} onclick={() => setSkill(i, v - 1)}>−</button>
        <input
          type="number"
          min="0"
          max={SKILL_MAX}
          value={v}
          aria-label={`Rozwinięcia: ${name || scheme}`}
          onchange={(e) => {
            setSkill(i, +e.currentTarget.value);
            e.currentTarget.value = String(pick.skills[i]);
          }}
        />
        <button aria-label={`Więcej: ${name || scheme}`} disabled={v >= SKILL_MAX || skillLeft <= 0} onclick={() => setSkill(i, v + 1)}>+</button>
      </span>
    </li>
  {/each}
</ul>

<h4>Talent <span class="pc" class:done={pick.talent >= 0}>{pick.talent >= 0 ? 1 : 0}/1</span></h4>
<div class="talents">
  {#each level.talents as scheme, i (i)}
    {@const chosen = pick.talent === i}
    {@const name = resolvedEntry(scheme, chosen ? pick.talentSpec : "")}
    <button
      class="talent"
      class:on={chosen}
      disabled={!needsChoice(scheme) && !talentAvailable(scheme, ownedTalents, finalAttributes)}
      onclick={() => chooseTalent(i)}
    >
      {name || scheme}
      {#if talentNote(name)}<span class="small">{talentNote(name)}</span>{/if}
    </button>
  {/each}
</div>

{#if problem}<p class="val-warning small" role="status">{problem}</p>{/if}

{#if specFor}
  {#key specFor.info.raw}
    <SpecializationModal
      info={specFor.info}
      owned={specOwned}
      error={specError}
      onConfirm={onSpec}
      onClose={() => (specFor = null)}
    />
  {/key}
{/if}

<style>
  h4 {
    margin: 0;
    font-size: var(--fs-base);
    color: var(--accent-strong);
  }
  p {
    margin: 0;
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }
  .pc {
    margin-left: var(--space-1);
    padding: 1px 8px;
    border-radius: 999px;
    border: 1px solid var(--border);
    font-size: var(--fs-sm);
    font-variant-numeric: tabular-nums;
    color: var(--text);
  }
  .pc.done {
    color: var(--success-strong);
    border-color: var(--success-strong);
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .list li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: 4px 6px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
  }
  .list li.missing {
    border-color: var(--warning);
  }
  .name {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px var(--space-2);
  }
  .earning {
    font-style: italic;
  }
  .stepper {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .stepper button {
    min-width: calc(34px * var(--ui-scale));
    padding: 2px 6px;
  }
  .stepper strong {
    min-width: 2ch;
    text-align: center;
  }
  .stepper input {
    width: calc(48px * var(--ui-scale));
    text-align: center;
    padding: 4px 2px;
  }
  .small {
    font-size: var(--fs-sm);
  }
  .talents {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, calc(200px * var(--ui-scale))), 1fr));
    gap: var(--space-2);
  }
  .talent {
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .talent.on {
    background: var(--accent);
    color: var(--accent-contrast);
    border-color: var(--accent-strong);
  }
</style>
