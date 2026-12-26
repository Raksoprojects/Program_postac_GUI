<script lang="ts">
  import { ATTRIBUTE_FULL_NAMES } from "../lib/store.svelte";
  import * as gameData from "../lib/gameData";
  import { DataManager } from "../lib/character";
  import { movementSteps } from "../lib/creation";
  import { moneyLabel } from "../lib/creationCareer";
  import { ATTRIBUTES } from "../lib/rules";
  import type { RaceCreationInput } from "../lib/types";

  let {
    input,
    pd,
    manual,
    luckMerged
  }: {
    input: RaceCreationInput;
    /** Rozbicie premii PD. */
    pd: { label: string; value: number }[];
    /** Opcje wieku: co program policzyl i pelny tekst zasady. */
    manual: { name: string; applied: string; text: string; ruling: boolean }[];
    luckMerged: boolean;
  } = $props();

  /** Postac zbudowana ta sama droga co przy "Utworz postac" - podsumowanie pokazuje to, co powstanie. */
  const preview = $derived.by(() => {
    const dm = new DataManager();
    dm.createFromRace(input);
    return dm;
  });
  const move = $derived(movementSteps(input.movement));
  const looks = $derived(
    [
      input.details?.age ? `${input.details.age} lat` : "",
      input.details?.height ?? "",
      input.details?.eyes ? `oczy: ${input.details.eyes}` : "",
      input.details?.hair ? `włosy: ${input.details.hair}` : ""
    ].filter(Boolean)
  );
  const talents = $derived(
    Object.entries(preview.talents).map(([n, t]) => (t.advances > 1 ? `${n} ×${t.advances}` : n))
  );
  const items = $derived([
    ...preview.weapons.map((w) => w.name),
    ...preview.armour.map((a) => a.name),
    ...preview.trappings
  ]);
</script>

<div class="summary">
  <p><strong>Rasa:</strong> {input.race}{input.origin ? ` — ${input.origin}` : ""}</p>
  {#if looks.length}<p><strong>Wygląd:</strong> {looks.join(", ")}</p>{/if}
  {#if input.career}
    <p>
      <strong>Profesja:</strong> {gameData.professionDisplayName(input.career.profession, input.sex)}
      ({gameData.levelDisplayTitle(input.career.profession, 1, input.sex)}{input.details?.status ? `, ${input.details.status}` : ""})
    </p>
  {:else}
    <p><strong>Profesja:</strong> brak</p>
  {/if}
  <p>
    <strong>Cechy:</strong>
    {#each ATTRIBUTES as a (a)}
      {@const v = preview.attributes[a]}
      <span class="chip" class:success={v.advanced > 0} title={ATTRIBUTE_FULL_NAMES[a]}>
        {a} {v.current}{v.advanced ? ` (w tym +${v.advanced})` : ""}
      </span>
    {/each}
  </p>
  <p>
    <strong>Żywotność:</strong> {preview.stats.wounds} &nbsp;
    <strong>Szybkość:</strong> {input.movement} ({move.walk}/{move.run})
  </p>
  <p>
    <strong>Punkty Przeznaczenia:</strong> {input.fate}
    {#if !luckMerged}&nbsp; <strong>Punkty Bohatera:</strong> {input.resilience}{/if}
  </p>
  <p>
    <strong>Umiejętności:</strong>
    {#each Object.entries(preview.skills) as [n, s] (n)}
      <span class="chip">{n} {s.current} (+{s.advanced})</span>
    {/each}
  </p>
  <p><strong>Talenty:</strong> {talents.join(", ")}</p>
  {#if input.career}
    <p><strong>Pieniądze:</strong> {moneyLabel(preview.money)}</p>
    <p><strong>Wyposażenie:</strong> {items.join(", ") || "brak"}</p>
  {/if}
  <p class="pd">
    <strong>PD na start: {input.experience}</strong>
    <span class="text-dim">({pd.map((x) => `${x.label} +${x.value}`).join(", ")})</span>
  </p>
</div>

{#each manual as m (m.name)}
  <div class="panel manual">
    <p><strong>{m.name}: do uwzględnienia ręcznie</strong></p>
    <p class="text-dim small">{m.applied ? `Program policzył tylko: ${m.applied}.` : "Program niczego tu nie policzył."}</p>
    {#if m.ruling}
      <p class="val-warning small">Wspólna pula Punktów Przeznaczenia po tej zmianie: do decyzji MG.</p>
    {/if}
    <p class="small">{m.text}</p>
  </div>
{/each}

<style>
  .summary {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  p {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .chip {
    margin: 2px;
  }
  .pd strong {
    color: var(--success-strong);
  }
  .manual {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding: var(--space-3);
    border-color: var(--warning);
  }
  .small {
    font-size: var(--fs-sm);
  }
</style>
