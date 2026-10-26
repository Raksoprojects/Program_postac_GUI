<script lang="ts">
  import Modal from "./Modal.svelte";
  import { store } from "../lib/store.svelte";
  import * as gameData from "../lib/gameData";
  import type { UnmatchedItem } from "../lib/character";

  const KIND_LABEL: Record<UnmatchedItem["kind"], string> = {
    talent: "Talent",
    skill: "Umiejętność",
    weapon: "Broń",
    armour: "Pancerz",
    quality: "Cecha"
  };

  let items = $derived(store.pdfReview);
  let choices = $derived(store.pdfChoiceReview);
  /** Wybrana opcja dla kazdego slotu (domyslnie pierwsza). */
  let picked = $state<Record<string, string>>({});
  /** Wybrana pozycja z bazy dla kazdego wiersza (klucz: rodzaj|nazwa|indeks). */
  let choice = $state<Record<string, string>>({});
  const key = (i: UnmatchedItem) => `${i.kind}|${i.owner ?? ""}|${i.name}|${i.index ?? ""}`;

  const suggestions = (i: UnmatchedItem) => gameData.suggestMatches(i.kind, i.name);
  const selected = (i: UnmatchedItem) => choice[key(i)] ?? suggestions(i)[0] ?? "";

  let error = $state("");

  function apply(i: UnmatchedItem) {
    const v = selected(i).trim();
    const target =
      i.kind === "talent" ? gameData.canonicalTalentName(v) : i.kind === "skill" ? gameData.canonicalSkillName(v) : v;
    error = store.matchPdfItem(i, target) ? "" : `Nie udało się dopasować „${i.name}” do „${v}” (brak w bazie albo postać już to ma).`;
  }

  function keepAll() {
    for (const i of [...items]) store.keepPdfItem(i);
    for (const c of [...choices]) store.skipChoiceReview(c);
  }
</script>

<Modal title="Sprostowanie danych z karty" onClose={keepAll}>
  <p class="text-dim">
    Tych pozycji z karty PDF nie ma w bazie programu (literówka, inna nazwa albo pozycja własna).
    Dopasuj do pozycji z bazy — dostaną opis, maksimum i zasady — albo zostaw jako własne.
    Przy zapisie karty dopasowana nazwa trafi w ten sam wiersz.
  </p>
  {#if choices.length}
    <h4>Wybory w profesji</h4>
    <p class="text-dim">
      Karta nie mówi, którą opcję wybrał gracz przy wpisach „albo” / „(Dowolna)”.
      Wskaż ją — tylko wybrana będzie rozwijana jako profesyjna.
    </p>
    <div class="rows">
      {#each choices as c (c.slot.key)}
        <div class="row">
          <span class="chip">{c.kind === "skill" ? "Umiejętność" : "Talent"} · poz. {c.slot.level}</span>
          <b class="name">{c.slot.scheme}</b>
          <select bind:value={picked[c.slot.key]} aria-label={`Wybór: ${c.slot.scheme}`}>
            {#each c.candidates as n (n)}<option value={n}>{n}</option>{/each}
          </select>
          <button class="btn-sm primary" onclick={() => store.resolveChoiceReview(c, picked[c.slot.key] ?? c.candidates[0])}>Zapisz wybór</button>
          <button class="btn-sm ghost" onclick={() => store.skipChoiceReview(c)}>Później</button>
        </div>
      {/each}
    </div>
  {/if}
  {#if items.length}<h4>Pozycje spoza bazy</h4>{/if}
  <div class="rows">
    {#each items as i (key(i))}
      {@const sugg = suggestions(i)}
      <div class="row">
        <span class="chip">{KIND_LABEL[i.kind]}{i.owner ? ` · ${(i.owner === "weapon" ? store.weapons : store.armour)[i.index ?? 0]?.name ?? ""}` : ""}</span>
        <b class="name">{i.name}</b>
        <input
          list={`pdf-sugg-${key(i)}`}
          value={selected(i)}
          oninput={(e) => (choice[key(i)] = e.currentTarget.value)}
          placeholder="Pozycja z bazy…"
          aria-label={`Dopasuj ${i.name}`}
        />
        <datalist id={`pdf-sugg-${key(i)}`}>
          {#each sugg as s (s)}<option value={s}></option>{/each}
        </datalist>
        <button class="btn-sm primary" disabled={!selected(i)} onclick={() => apply(i)}>Dopasuj</button>
        <button class="btn-sm ghost" onclick={() => store.keepPdfItem(i)}>Zostaw jako własne</button>
      </div>
    {/each}
  </div>
  {#if error}<p class="val-danger">{error}</p>{/if}
  {#snippet footer()}
    <button class="ghost" onclick={keepAll}>Zamknij (pozostałe bez zmian)</button>
  {/snippet}
</Modal>

<style>
  .rows {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    max-height: 60vh;
    overflow-y: auto;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    padding-bottom: var(--space-2);
    border-bottom: 1px solid var(--border);
  }
  h4 {
    margin: var(--space-2) 0 0;
    color: var(--accent-strong);
  }
  .name {
    min-width: calc(140px * var(--ui-scale));
  }
  .row input {
    flex: 1;
    min-width: calc(180px * var(--ui-scale));
  }
</style>
