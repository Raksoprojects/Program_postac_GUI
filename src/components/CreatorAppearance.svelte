<script lang="ts" module>
  /** Wiek i wyglad wpisywane do CharacterDetails. */
  export interface Looks {
    age: string;
    height: string;
    eyes: string;
    hair: string;
  }
</script>

<script lang="ts">
  import {
    ageFormula,
    formulaLabel,
    heightFormula,
    parseFormula,
    rollEyeColor,
    rollFormula,
    rollHairColor,
    isAgeChoice
  } from "../lib/creation";
  import type { AgeOption } from "../lib/types";

  let {
    race,
    options,
    chosen,
    onChange,
    looks = $bindable()
  }: {
    race: string;
    options: AgeOption[];
    /** Id wybranych opcji: najwyzej jedna opcja wieku i dowolne dziedzictwa. */
    chosen: string[];
    onChange: (ids: string[]) => void;
    looks: Looks;
  } = $props();

  let eyeRolls = $state<number[]>([]);
  let hairRolls = $state<number[]>([]);

  const ages = $derived(options.filter(isAgeChoice));
  const heritages = $derived(options.filter((o) => !isAgeChoice(o)));
  const option = $derived(ages.find((o) => chosen.includes(o.id)));
  /** Opcja bez rzutu w podreczniku (Długobrody): wiek wpisuje gracz. */
  const ageRule = $derived(option ? parseFormula(option.age?.roll) : ageFormula(race));
  const heightRule = $derived(heightFormula(race));

  function chooseAge(id: string): void {
    looks.age = "";
    onChange([...chosen.filter((c) => !ages.some((o) => o.id === c)), ...(id ? [id] : [])]);
  }
  function toggleHeritage(id: string): void {
    onChange(chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id]);
  }
  const sourceLabel = (o: AgeOption) => (o.page && !/s\. /.test(o.source) ? `${o.source} s. ${o.page}` : o.source);
  function rollAge(): void {
    if (ageRule) looks.age = String(rollFormula(ageRule));
  }
  function rollHeight(): void {
    if (heightRule) looks.height = `${rollFormula(heightRule)} cm`;
  }
  function rollEyes(): void {
    const r = rollEyeColor(race);
    eyeRolls = r.rolls;
    looks.eyes = r.text;
  }
  function rollHair(): void {
    const r = rollHairColor(race);
    hairRolls = r.rolls;
    looks.hair = r.text;
  }
  function rollAll(): void {
    rollAge();
    rollHeight();
    rollEyes();
    rollHair();
  }
</script>

<p class="text-dim">Wygląd nie wpływa na zasady: rzuć, wpisz własne albo zostaw puste (podręcznik podstawowy, s. 39–40).</p>

{#snippet about(o: AgeOption)}
  <span>
    <strong>{o.name}</strong>
    <span class="text-dim small">({sourceLabel(o)})</span>
    {#if o.requirements}<span class="line small">Wymagania: {o.requirements}</span>{/if}
    {#if o.description}<span class="line text-muted small">{o.description}</span>{/if}
    {#if chosen.includes(o.id) && o.text}<span class="line small">{o.text}</span>{/if}
  </span>
{/snippet}

{#if ages.length}
  <div class="ages" role="radiogroup" aria-label="Wiek postaci">
    <label class="age" class:sel={!option}>
      <input type="radio" name="age-option" checked={!option} onchange={() => chooseAge("")} />
      <span><strong>Zwykły wiek rasy</strong></span>
    </label>
    {#each ages as o (o.id)}
      <label class="age" class:sel={option?.id === o.id}>
        <input type="radio" name="age-option" checked={option?.id === o.id} onchange={() => chooseAge(o.id)} />
        {@render about(o)}
      </label>
    {/each}
  </div>
{/if}
{#if heritages.length}
  <div class="ages">
    <span class="text-dim small">Dziedzictwo (niezależnie od wieku)</span>
    {#each heritages as o (o.id)}
      <label class="age" class:sel={chosen.includes(o.id)}>
        <input type="checkbox" checked={chosen.includes(o.id)} onchange={() => toggleHeritage(o.id)} />
        {@render about(o)}
      </label>
    {/each}
  </div>
{/if}

<button class="ghost all" onclick={rollAll}>🎲 {ageRule ? "Rzuć na wszystko" : "Rzuć na wygląd"}</button>
{#if option && !ageRule}<p class="text-dim small">Podręcznik nie podaje rzutu na wiek dla tej opcji: wpisz go ręcznie.</p>{/if}
<div class="grid">
  <label class="fld">
    <span>Wiek {#if ageRule}<span class="text-dim">({formulaLabel(ageRule)})</span>{/if}</span>
    <span class="with-die">
      <input bind:value={looks.age} inputmode="numeric" />
      <button type="button" onclick={rollAge} disabled={!ageRule} aria-label="Rzuć na wiek">🎲</button>
    </span>
  </label>
  <label class="fld">
    <span>Wzrost {#if heightRule}<span class="text-dim">({formulaLabel(heightRule)} cm{heightRule.explode ? ", za każdą 10 kolejna kość" : ""})</span>{/if}</span>
    <span class="with-die">
      <input bind:value={looks.height} />
      <button type="button" onclick={rollHeight} disabled={!heightRule} aria-label="Rzuć na wzrost">🎲</button>
    </span>
  </label>
  <label class="fld">
    <span>Oczy <span class="text-dim">(2k10{race.endsWith("elf") ? ", dwa rzuty" : ""}{eyeRolls.length ? `: ${eyeRolls.join(" i ")}` : ""})</span></span>
    <span class="with-die">
      <input bind:value={looks.eyes} placeholder={eyeRolls.length && !looks.eyes ? "Dowolny kolor — wpisz własny" : ""} />
      <button type="button" onclick={rollEyes} aria-label="Rzuć na kolor oczu">🎲</button>
    </span>
  </label>
  <label class="fld">
    <span>Włosy <span class="text-dim">(2k10{hairRolls.length ? `: ${hairRolls[0]}` : ""})</span></span>
    <span class="with-die">
      <input bind:value={looks.hair} />
      <button type="button" onclick={rollHair} aria-label="Rzuć na kolor włosów">🎲</button>
    </span>
  </label>
</div>

<style>
  .ages {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .age {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: var(--space-2);
    padding: var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    cursor: pointer;
  }
  .age.sel {
    border-color: var(--accent-strong);
  }
  .line {
    display: block;
  }
  .small {
    font-size: var(--fs-sm);
  }
  .all {
    align-self: flex-start;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, calc(220px * var(--ui-scale))), 1fr));
    gap: var(--space-2) var(--space-3);
  }
  .fld {
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    gap: 4px;
    font-size: var(--fs-sm);
  }
  .with-die {
    display: flex;
    gap: var(--space-1);
  }
  .with-die input {
    flex: 1;
    min-width: 0;
  }
</style>
