<script lang="ts">
  import { store } from "../lib/store.svelte";
  import * as gameData from "../lib/gameData";

  // Opis postaci z karty (albo kreatora) - do poprawienia, gdy program zle odczytal
  // pole albo go brakowalo. Zapis w JSON i na karcie PDF.
  let open = $state(false);
  // Lista ras dopiero po rozwinieciu (panel renderuje sie przed wczytaniem danych gry).
  let races = $derived(open && gameData.isGameDataLoaded() ? gameData.allRaceNames() : []);
  const FIELDS: { key: string; label: string; wide?: boolean }[] = [
    { key: "age", label: "Wiek" },
    { key: "height", label: "Wzrost" },
    { key: "hair", label: "Włosy" },
    { key: "eyes", label: "Oczy" },
    { key: "status", label: "Status" },
    { key: "ambitionShort", label: "Ambicja krótkoterminowa", wide: true },
    { key: "ambitionLong", label: "Ambicja długoterminowa", wide: true },
    { key: "partyAmbitionShort", label: "Ambicja drużyny krótkoterminowa", wide: true },
    { key: "partyAmbitionLong", label: "Ambicja drużyny długoterminowa", wide: true }
  ];

  let d = $derived(store.details);
  let summary = $derived(
    [
      store.characterSpecies,
      store.characterSex === "K" ? "kobieta" : store.characterSex === "M" ? "mężczyzna" : "",
      d.age ? `${d.age} lat` : "",
      d.height ? `${d.height}` : "",
      d.hair ? `włosy: ${d.hair}` : "",
      d.eyes ? `oczy: ${d.eyes}` : "",
      d.status ? `status: ${d.status}` : ""
    ]
      .filter(Boolean)
      .join(" · ")
  );
</script>

<div class="details panel">
  <div class="head">
    <span class="lbl text-dim">Opis postaci</span>
    <span class="sum">{summary || "— brak danych —"}</span>
    <button class="btn-sm ghost" onclick={() => (open = !open)} aria-expanded={open}>{open ? "Zwiń" : "✎ Edytuj"}</button>
  </div>
  {#if open}
    <div class="grid">
      <label class="fld">
        <span>Imię</span>
        <input value={store.characterName} onchange={(e) => store.setCharacterName(e.currentTarget.value)} />
      </label>
      <label class="fld">
        <span>Rasa</span>
        <input list="det-races" value={store.characterSpecies} onchange={(e) => store.setCharacterSpecies(e.currentTarget.value)} />
        <datalist id="det-races">{#each races as r (r)}<option value={r}></option>{/each}</datalist>
      </label>
      <label class="fld">
        <span>Płeć (forma nazw profesji)</span>
        <select value={store.characterSex} onchange={(e) => store.setCharacterSex(e.currentTarget.value as "" | "M" | "K")}>
          <option value="">—</option>
          <option value="M">mężczyzna</option>
          <option value="K">kobieta</option>
        </select>
      </label>
      {#each FIELDS as f (f.key)}
        <label class="fld" class:wide={f.wide}>
          <span>{f.label}</span>
          <input value={d[f.key] ?? ""} onchange={(e) => store.setDetail(f.key, e.currentTarget.value)} />
        </label>
      {/each}
    </div>
  {/if}
</div>

<style>
  .details {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .lbl {
    font-size: var(--fs-sm);
  }
  .sum {
    flex: 1;
    min-width: 0;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(calc(160px * var(--ui-scale)), 1fr));
    gap: var(--space-2) var(--space-3);
  }
  .fld {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: var(--fs-sm);
    color: var(--text-muted);
  }
  .fld.wide {
    grid-column: span 2;
  }
  @media (max-width: 640px) {
    .fld.wide {
      grid-column: auto;
    }
  }
</style>
