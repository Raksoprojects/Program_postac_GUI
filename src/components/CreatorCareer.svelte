<script lang="ts">
  import { store } from "../lib/store.svelte";
  import * as gameData from "../lib/gameData";
  import {
    careerBonusRules,
    careerRaceNote,
    careerSelectable,
    careerBonusPd,
    methodForRoll,
    rollCareer,
    rollSecond,
    secondRollRule,
    startingLevel,
    type CareerPick
  } from "../lib/creationCareer";
  import type { Sex, StartingCareerTable } from "../lib/types";
  import SourceFilterSelect from "./SourceFilterSelect.svelte";

  let {
    race,
    sex,
    sandbox,
    tables,
    pick = $bindable(),
    onSkip
  }: {
    race: string;
    sex: Sex;
    sandbox: boolean;
    tables: StartingCareerTable[];
    pick: CareerPick;
    onSkip: () => void;
  } = $props();

  const bonus = careerBonusRules();
  const table = $derived(tables.find((t) => t.id === pick.tableId) ?? tables[0]);
  const tableLabel = (t: StartingCareerTable) => (t.name ? `${t.name} — ${t.source}` : t.source);
  /** Wynik bez profesji w bazie: powtorka nie odbiera premii. */
  const needsReroll = $derived(pick.rolls.some((r) => !r.profession));

  const label = (name: string) => gameData.professionDisplayName(name, sex);
  const pd = (n: number) => (sandbox || pick.forfeited ? 0 : n);

  function choose(name: string, method: CareerPick["method"]): void {
    pick.name = name;
    pick.method = method;
    pick.skipped = false;
  }

  function setTable(id: string): void {
    // Nowa tabela po rzucie to juz "rzucanie do skutku", bez premii PD.
    if (pick.rolls.length) pick.forfeited = true;
    pick.tableId = id;
    pick.rolls = [];
    if (pick.method !== "free") pick.name = "";
  }

  function add(count: number): void {
    if (!table) return;
    pick.rolls = [...pick.rolls, ...Array.from({ length: count }, () => rollCareer(table.rows))];
    // Decyzja o premii zapada po nowych rzutach: poprzedni wybor wyniku traci waznosc.
    if (pick.method !== "free") pick.name = "";
    const only = pick.rolls[0];
    if (pick.rolls.length === 1 && only.profession) choose(only.profession, methodForRoll(pick, 0));
  }

  function reroll(i: number): void {
    if (!table) return;
    const r = rollCareer(table.rows);
    pick.rolls = pick.rolls.map((old, j) => (j === i ? r : old));
    if (pick.rolls.length === 1 && r.profession) choose(r.profession, methodForRoll(pick, 0));
  }

  const isChosen = (i: number) =>
    pick.rolls[i].profession !== null &&
    pick.method === methodForRoll(pick, i) &&
    pick.name === pick.rolls[i].profession;

  /** Podmiana wyniku rzutu; wybrany wynik pociaga za soba wybrana profesje. */
  function replaceRoll(i: number, r: CareerPick["rolls"][number]): void {
    const chosen = isChosen(i);
    pick.rolls = pick.rolls.map((old, j) => (j === i ? r : old));
    if (chosen && r.profession) choose(r.profession, methodForRoll(pick, i));
  }

  const groups = $derived.by(() => {
    const filter = {
      sourceFilter: store.sourceFilter,
      showEvil: store.showEvil,
      optionalVisible: (o: string) => store.optionalVisible(o)
    };
    const out = new Map<string, string[]>();
    for (const n of gameData.allProfessionNames()) {
      if (!careerSelectable(n, race, filter)) continue;
      const cls = gameData.classOfCareer(n) ?? "Inne";
      out.set(cls, [...(out.get(cls) ?? []), n]);
    }
    return [...out.entries()];
  });

  /** Nazwa na liscie: zawezenie rasy z podrecznika i zrodlo. */
  function optionLabel(name: string): string {
    const note = careerRaceNote(name, race);
    return `${gameData.withSource(label(name), gameData.professionSource(name))}${note ? ` — ${note}` : ""}`;
  }

  const level = $derived(pick.name ? startingLevel(pick.name) : undefined);
</script>

<p class="text-dim">
  Rzuć k100 i przyjmij wynik (+{pd(bonus.first)}&nbsp;PD), dorzuć dwa razy i wybierz jeden z trzech
  (+{pd(bonus.choiceOfThree)}&nbsp;PD) albo wybierz dowolną profesję ({pd(bonus.choose)}&nbsp;PD).
  {#if sandbox}Piaskownica: premii PD nie ma.{/if}
</p>

{#if table}
  <div class="panel box">
    {#if tables.length > 1}
      <label class="fld">
        <span>Tabela losowania</span>
        <select value={table.id} onchange={(e) => setTable(e.currentTarget.value)}>
          {#each tables as t (t.id)}<option value={t.id}>{tableLabel(t)}</option>{/each}
        </select>
      </label>
    {:else}
      <p class="text-dim small">Tabela: {tableLabel(table)}</p>
    {/if}
    {#if pick.forfeited}<p class="text-dim small">Zmieniono tabelę po rzucie: kolejne wyniki są bez premii PD.</p>{/if}

    {#if pick.rolls.length}
      <ol class="rolls">
        {#each pick.rolls as r, i (i)}
          {@const rule = secondRollRule(table.id, r)}
          <li class:sel={isChosen(i)}>
            <span class="text-dim num">🎲 {r.roll}</span>
            {#if r.profession}
              <span class="grow">
                {#if r.options.length > 1}
                  <select
                    aria-label="Profesja z tego wyniku"
                    value={r.profession}
                    onchange={(e) => replaceRoll(i, { ...r, profession: e.currentTarget.value })}
                  >
                    {#each r.options as o (o)}<option value={o}>{label(o)}</option>{/each}
                  </select>
                {:else}
                  <strong>{label(r.profession)}</strong>
                {/if}
                <span class="text-dim small">{gameData.classOfCareer(r.profession) ?? ""}</span>
                {#if r.note}<span class="line text-dim small">{r.note}</span>{/if}
                {#if rule}
                  <button class="btn-sm ghost second" onclick={() => replaceRoll(i, rollSecond(r, rule, race))}>
                    🎲 Drugi rzut na odmianę ({rule.source}, opcjonalny)
                  </button>
                {/if}
              </span>
              <button class="btn-sm" onclick={() => choose(r.profession!, methodForRoll(pick, i))}>
                {isChosen(i) ? "✓ Wybrana" : "Wybierz"}
              </button>
            {:else}
              <span class="grow">{r.label} <span class="val-warning small">— tej profesji nie ma w programie</span></span>
              <button class="btn-sm" onclick={() => reroll(i)}>🎲 Rzuć ponownie</button>
            {/if}
          </li>
        {/each}
      </ol>
    {/if}

    <div class="row">
      {#if pick.rolls.length === 0}
        <button class="primary" onclick={() => add(1)}>🎲 Losuj profesję (k100)</button>
      {:else if pick.rolls.length === 1 && !pick.forfeited}
        <button class="ghost" onclick={() => add(2)} disabled={needsReroll}>🎲 Dorzuć 2 rzuty (+{pd(bonus.choiceOfThree)} PD)</button>
      {:else}
        <button class="ghost" onclick={() => add(1)} disabled={needsReroll}>🎲 Rzucaj dalej (0 PD)</button>
      {/if}
    </div>
  </div>
{/if}

<div class="panel box">
  <label class="fld">
    <span>Wybór z listy (0 PD)</span>
    <select value={pick.method === "free" ? pick.name : ""} onchange={(e) => choose(e.currentTarget.value, "free")}>
      <option value="">— wybierz profesję —</option>
      {#each groups as [cls, names] (cls)}
        <optgroup label={cls}>
          {#each names as n (n)}<option value={n}>{optionLabel(n)}</option>{/each}
        </optgroup>
      {/each}
    </select>
  </label>
  <div class="row">
    <SourceFilterSelect />
    <label class="check">
      <input type="checkbox" checked={store.showEvil} onchange={(e) => store.setShowEvil(e.currentTarget.checked)} />
      Profesje zła
    </label>
    <label class="check">
      <input type="checkbox" checked={store.showNations} onchange={(e) => store.setShowNations(e.currentTarget.checked)} />
      Nacje Ludzkości
    </label>
  </div>
</div>

{#if level}
  <div class="panel box chosen">
    <p>
      <strong class="val-accent">{label(pick.name)}</strong>
      · {gameData.classOfCareer(pick.name) ?? ""} · {gameData.levelDisplayTitle(pick.name, 1, sex)}
      <span class="chip" title={gameData.statusLabel(level).full}>{gameData.statusLabel(level).short}</span>
      <span class="val-success">+{careerBonusPd(pick, sandbox)} PD</span>
    </p>
    <p class="small"><span class="text-dim">Cechy:</span> {level.characteristics.join(", ")}</p>
    <p class="small"><span class="text-dim">Umiejętności:</span> {level.skills.join(", ")}</p>
    <p class="small"><span class="text-dim">Talenty:</span> {level.talents.join(", ")}</p>
    <p class="text-dim small">{gameData.professionSourceFull(pick.name)}</p>
  </div>
{/if}

<div class="row">
  <button class="ghost" onclick={onSkip}>Bez profesji — pomiń</button>
  {#if pick.skipped}<span class="text-dim small">Postać powstanie bez profesji.</span>{/if}
</div>

<style>
  .box {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3);
  }
  .box p {
    margin: 0;
  }
  .chosen {
    border-color: var(--accent);
  }
  .fld {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }
  .fld select {
    width: 100%;
    min-width: 0;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }
  .rolls {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .rolls li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: 4px 8px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
  }
  .rolls li.sel {
    border-color: var(--success-strong);
  }
  .num {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .grow {
    flex: 1;
    min-width: 0;
  }
  .grow select {
    max-width: 100%;
  }
  .line {
    display: block;
  }
  .second {
    display: block;
    margin-top: 4px;
    white-space: normal;
    text-align: left;
  }
  .small {
    font-size: var(--fs-sm);
  }
</style>
