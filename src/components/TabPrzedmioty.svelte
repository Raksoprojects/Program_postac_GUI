<script lang="ts">
  import ArtefactCard from "./ArtefactCard.svelte";
  import { categoryChoices, categoryList, rollArtefact, type Artefact, type ArtefactOptions } from "../lib/artefacts";
  import * as gameData from "../lib/gameData";
  import { store } from "../lib/store.svelte";

  type Mode = "losowy" | "polLosowy" | "wlasny";
  const MODES: { id: Mode; label: string; hint: string }[] = [
    { id: "losowy", label: "Losowy", hint: "Kategoria i przedmiot z tabel k100 — jedno kliknięcie." },
    { id: "polLosowy", label: "Pół-losowy", hint: "Wybierz kategorię albo liczbę przedmiotów, resztę wylosujemy." },
    { id: "wlasny", label: "Własny", hint: "Wybierasz kategorię i konkretny przedmiot; losują się tylko jego szczegóły." }
  ];

  // Dane generatora ladowane leniwie (ok. 190 kB) przy pierwszym otwarciu zakladki.
  let ready = $state(gameData.getArtefacts() !== null);
  let loadError = $state(false);
  if (!gameData.getArtefacts()) {
    gameData.loadArtefactData().then((ok) => {
      ready = ok;
      loadError = !ok;
    });
  }

  let mode = $state<Mode>("losowy");
  let category = $state("");
  let item = $state("");
  let count = $state(1);
  let allowCursed = $state(true);

  let categories = $derived(ready ? categoryList() : []);
  let choices = $derived(ready && category ? categoryChoices(category) : []);
  let intro = $derived(ready && category ? gameData.getArtefacts()?.categories[category]?.intro : undefined);

  // W trybie wlasnym zawsze jest kategoria i pozycja.
  $effect(() => {
    if (mode !== "wlasny" || !categories.length) return;
    if (!category) category = categories[0].key;
    if (!choices.includes(item)) item = choices[0] ?? "";
  });

  interface Entry {
    id: number;
    spec: ArtefactOptions;
    artefact: Artefact;
    saved: boolean;
  }
  let results = $state<Entry[]>([]);
  let nextId = 0;

  function spec(): ArtefactOptions {
    if (mode === "losowy") return {};
    if (mode === "polLosowy") return { category: category || undefined, allowCursed };
    return { category, item };
  }

  function generate() {
    const s = spec();
    const n = mode === "polLosowy" ? count : 1;
    const fresh = Array.from({ length: n }, () => ({ id: nextId++, spec: s, artefact: rollArtefact(s), saved: false }));
    results = [...fresh, ...results].slice(0, 30);
  }

  function reroll(id: number) {
    results = results.map((e) => (e.id === id ? { ...e, artefact: rollArtefact(e.spec), saved: false } : e));
  }

  function remove(id: number) {
    results = results.filter((e) => e.id !== id);
  }

  function save(e: Entry) {
    store.addMagicItem(e.artefact);
    results = results.map((x) => (x.id === e.id ? { ...x, saved: true } : x));
  }

  let owned = $derived(store.magicItems);
  // Reczne wpisanie przedmiotu (spisanego z karty albo od MG) - bez trybu MG.
  let cName = $state("");
  let cDesc = $state("");
  function addCustom() {
    store.addCustomMagicItem(cName, cDesc);
    cName = "";
    cDesc = "";
  }
  /** Bron i pancerz z magia (runy, zaklecia) - pokazywane takze tutaj. */
  let magicGear = $derived([
    ...store.weapons.map((w, index) => ({ kind: "weapon" as const, index, name: w.name, magic: w.magic ?? "" })),
    ...store.armour.map((a, index) => ({ kind: "armour" as const, index, name: a.name, magic: a.magic ?? "" }))
  ].filter((g) => g.magic));
</script>

<section class="tab">
  <div class="panel owned">
    <h3>Przedmioty magiczne postaci</h3>
    {#each magicGear as g (g.kind + g.index)}
      <div class="gear">
        <span class="icon">✦</span>
        <b>{g.name}</b>
        <span class="text-dim small">{g.kind === "weapon" ? "Broń" : "Pancerz"} (zakładka Broń i pancerz)</span>
        <div class="small">{g.magic}</div>
      </div>
    {/each}
    {#if owned.length}
      {#each owned as a, i (i)}
        <ArtefactCard
          artefact={a}
          compact
          onremove={store.gmMode || a.category === "wlasny" ? () => store.removeMagicItem(i) : undefined}
        />
      {/each}
    {:else if !magicGear.length}
      <p class="text-dim small">
        Brak.{store.gmMode ? " Wylosuj przedmiot poniżej i kliknij „Dodaj do postaci” — zapisze się w pliku postaci (JSON)." : ""}
        Magiczną broń lub pancerz oznaczysz przyciskiem ✦ w zakładce Broń i pancerz.
      </p>
    {/if}
    <div class="custom">
      <input placeholder="Nazwa przedmiotu (np. Amulet z karty)" bind:value={cName} aria-label="Nazwa przedmiotu" />
      <input class="grow" placeholder="Opis działania" bind:value={cDesc} aria-label="Opis przedmiotu" />
      <button class="btn-sm" disabled={!cName.trim()} onclick={addCustom}>+ Dodaj ręcznie</button>
    </div>
  </div>

  {#if store.gmMode}
  <div class="panel controls">
    <h3>Generator przedmiotów magicznych</h3>
    {#if loadError}
      <p class="val-danger">Nie udało się wczytać danych generatora (artefacts.json).</p>
    {:else if !ready}
      <p class="text-dim">Wczytywanie danych…</p>
    {:else}
      <div class="mode-row">
        <div class="seg" role="group" aria-label="Metoda losowania">
          {#each MODES as m (m.id)}
            <button class:on={mode === m.id} aria-pressed={mode === m.id} onclick={() => (mode = m.id)}>{m.label}</button>
          {/each}
        </div>
        <span class="text-dim small">{MODES.find((m) => m.id === mode)?.hint}</span>
      </div>

      {#if mode !== "losowy"}
        <div class="form">
          <label>Kategoria
            <select bind:value={category}>
              {#if mode === "polLosowy"}<option value="">— losowa (k100) —</option>{/if}
              {#each categories as c (c.key)}<option value={c.key}>{c.name}</option>{/each}
            </select>
          </label>
          {#if mode === "wlasny"}
            <label>Przedmiot
              <select bind:value={item}>
                {#each choices as c (c)}<option value={c}>{c}</option>{/each}
              </select>
            </label>
          {:else}
            <label>Liczba przedmiotów
              <select bind:value={count}>
                {#each [1, 2, 3, 4, 5, 6] as n (n)}<option value={n}>{n}</option>{/each}
              </select>
            </label>
            <label class="check"><input type="checkbox" bind:checked={allowCursed} /> Dopuszczaj przedmioty przeklęte</label>
          {/if}
        </div>
        {#if intro}<p class="text-dim small">{intro}</p>{/if}
      {/if}

      <div class="buttons">
        <button class="primary" onclick={generate}>✦ Losuj przedmiot{mode === "polLosowy" && count > 1 ? "y" : ""}</button>
        {#if results.length}<button class="ghost" onclick={() => (results = [])}>Wyczyść</button>{/if}
      </div>
      <p class="text-dim small">
        Źródło: nieoficjalne kompendium <i>Treasure &amp; Artefacts</i> (przełożone); zaklęcia z bazy programu, runy krasnoludzkie z
        <i>Podręcznika Gracza: Krasnoludy</i>, Broń Chaosu z <i>Warriors of Chaos</i>. Magiczne przedmioty to rzadkość — wiele z nich jest przeklętych.
      </p>
    {/if}
  </div>

  {#each results as e (e.id)}
    <ArtefactCard artefact={e.artefact} saved={e.saved} onsave={() => save(e)} onreroll={() => reroll(e.id)} onremove={() => remove(e.id)} />
  {/each}
  {/if}
</section>

<style>
  .custom {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-2);
  }
  .custom .grow {
    flex: 1;
    min-width: calc(180px * var(--ui-scale));
  }
  .gear {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-2);
    padding: var(--space-2) 0;
    border-bottom: 1px solid var(--border);
  }
  .gear .icon {
    color: var(--accent-strong);
  }
  .gear .small {
    flex-basis: 100%;
  }
  .tab {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .controls,
  .owned {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3);
  }
  h3 {
    margin: 0;
    font-size: var(--fs-base);
    color: var(--accent-strong);
  }
  .mode-row,
  .buttons {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .small {
    font-size: var(--fs-sm);
    margin: 0;
  }
  .seg {
    display: inline-flex;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    overflow: hidden;
  }
  .seg button {
    border: none;
    border-radius: 0;
    background: transparent;
  }
  .seg button.on {
    background: var(--accent);
    color: var(--accent-contrast);
  }
  .form {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(calc(200px * var(--ui-scale)), 1fr));
    gap: var(--space-2) var(--space-3);
    align-items: end;
  }
  .form label:not(.check) {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: var(--fs-sm);
    color: var(--text-muted);
  }
</style>
