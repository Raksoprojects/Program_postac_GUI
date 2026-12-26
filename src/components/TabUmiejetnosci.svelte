<script lang="ts">
  import { store, ATTRIBUTE_FULL_NAMES, type PhantomEntry } from "../lib/store.svelte";
  import type { ChoiceSlot } from "../lib/types";
  import { ATTRIBUTES } from "../lib/rules";
  import { characteristicToCode, getSkillDef, specPlaceholderInfo } from "../lib/gameData";
  import Modal from "./Modal.svelte";
  import Autocomplete from "./Autocomplete.svelte";
  import SpecializationModal from "./SpecializationModal.svelte";
  import {
    parseSpecialization,
    needsSpecialization,
    type SpecInfo
  } from "../lib/specialization";

  const PROF_LABEL = { scheme: "✕ Prof.", excluded: "⊘ Prof.", override: "★ Prof.", none: "☆ Prof." } as const;
  const PROF_TITLE = {
    scheme: "Z profesji — kliknij, by wyłączyć z rozwoju profesji (błąd lub decyzja MG)",
    excluded: "Wyłączona z rozwoju profesji — kliknij, by przywrócić",
    override: "Dodana ręcznie do rozwoju profesji — kliknij, by usunąć",
    none: "Oznacz jako rozwój profesyjny (per postać)"
  } as const;

  let textFilter = $state("");
  let attrFilter = $state("");
  let onlyDevelopable = $state(false);

  // Modal dodawania umiejetnosci
  let showAdd = $state(false);
  let newName = $state("");
  let newAttr = $state<string>("Int");
  let newAdv = $state(0);
  let addError = $state("");

  // Modal specjalizacji (pkt 9/10/21). Gdy specSlot ustawiony - wybor jest
  // zapamietywany jako czesc profesji (slot "(Dowolna)" / "albo").
  let specInfo = $state<SpecInfo | null>(null);
  let specSlot = $state<ChoiceSlot | null>(null);
  let specError = $state("");

  const norm = (s: string) => s.trim().toLowerCase();

  let allRows = $derived(store.skillRows());

  let rows = $derived(
    allRows.filter((r) => {
      if (onlyDevelopable && !r.developable) return false;
      if (attrFilter && characteristicToCode(r.attribute) !== attrFilter) return false;
      if (textFilter.trim()) {
        const q = norm(textFilter);
        return norm(r.name).includes(q) || norm(r.attribute).includes(q);
      }
      return true;
    })
  );

  // Pkt 5/14: umiejętności rozwijalne (jeszcze nieposiadane) pokazujemy ZAWSZE,
  // niezależnie od filtra „tylko rozwijalne", z uwzględnieniem filtra cechy i tekstu.
  let phantoms = $derived(
    store.phantomSkills().filter(({ name }) => {
      if (attrFilter && (store.skillBaseAttr(name) ?? "") !== attrFilter) return false;
      if (textFilter.trim()) return norm(name).includes(norm(textFilter));
      return true;
    })
  );
  let skillSuggestions = $derived(store.availableSkillNames());

  function clearFilters() {
    textFilter = "";
    attrFilter = "";
    onlyDevelopable = false;
  }

  function openAdd() {
    newName = "";
    newAttr = "Int";
    newAdv = 0;
    addError = "";
    showAdd = true;
  }

  function onPickSkill(name: string) {
    const code = store.skillBaseAttr(name);
    if (code) newAttr = code;
  }

  function addPhantom(ph: PhantomEntry) {
    const info = parseSpecialization(ph.name);
    if (ph.slot || needsSpecialization(info)) {
      specInfo = info;
      specSlot = ph.slot ?? null;
      specError = "";
      return;
    }
    doAddSkill(ph.name);
  }

  function doAddSkill(name: string) {
    const code = store.skillBaseAttr(name) ?? "Int";
    store.addSkill(name, code);
  }

  function closeSpec() {
    specInfo = null;
    specSlot = null;
    specError = "";
  }

  function onSpecConfirm(fullName: string) {
    if (specSlot) {
      let r = store.chooseSkillSlot(specSlot, fullName);
      if (!r.ok && r.duplicate && confirm(`${r.reason}\n\nWybrać mimo to? To jednorazowa decyzja.`)) {
        r = store.chooseSkillSlot(specSlot, fullName, true);
      }
      if (!r.ok) {
        specError = r.reason ?? "Nie udało się zapisać wyboru.";
        return;
      }
    } else {
      doAddSkill(fullName);
    }
    closeSpec();
  }

  function submitAdd() {
    const name = newName.trim();
    if (!name) {
      addError = "Podaj nazwę umiejętności.";
      return;
    }
    // Szablon "Język (...)" -> okno wyboru specjalizacji z podpowiedziami.
    const tpl = specPlaceholderInfo(name);
    if (tpl) {
      showAdd = false;
      specInfo = tpl;
      specSlot = null;
      specError = "";
      return;
    }
    const ok = store.addSkill(name, newAttr, Math.max(0, Math.trunc(newAdv)));
    if (!ok) {
      addError = "Taka umiejętność już istnieje.";
      return;
    }
    showAdd = false;
  }
</script>

<section class="tab">
  <header class="tab-head">
    <div>
      <h2 class="section-title">Umiejętności</h2>
      <p class="section-sub">
        Filtruj po nazwie lub atrybucie i sprawdzaj, ile rozwinięć da się jeszcze kupić.
      </p>
    </div>
  </header>

  <div class="controls panel">
    <div class="row1">
      <input
        type="text"
        placeholder="Wpisz fragment nazwy lub atrybut, np. Int albo Plotkowanie"
        bind:value={textFilter}
        class="grow"
      />
      <select bind:value={attrFilter} aria-label="Filtr po cesze">
        <option value="">Wszystkie cechy</option>
        {#each ATTRIBUTES as code (code)}
          <option value={code}>{ATTRIBUTE_FULL_NAMES[code]} ({code})</option>
        {/each}
      </select>
      <button class="ghost" onclick={clearFilters}>Wyczyść filtr</button>
      <button class="primary" onclick={openAdd}>Dodaj umiejętność</button>
    </div>
    <div class="row2">
      <label class="check">
        <input type="checkbox" bind:checked={onlyDevelopable} />
        Tylko rozwijalne (+)
      </label>
      <label class="check">
        <input type="checkbox" bind:checked={store.attrGmApproved} />
        Zgoda MG (spoza profesji ×1)
      </label>
      <span class="count text-dim">Wyświetlane: {rows.length} / {allRows.length}</span>
    </div>
  </div>

  <div class="rows">
    {#each rows as row (row.name)}
      <div class="row panel" class:dev-row={row.developable}>
        <div class="name">
          <strong class:earning={row.earning}>{row.name}</strong>
          {#if getSkillDef(row.name)?.note}<span class="chip tag" title={getSkillDef(row.name)?.note}>[dom]</span>{/if}
          <span class="text-dim">({row.attribute}){row.developable ? " +" : ""}</span>
          {#if row.entry.is_new}<span class="chip accent tag">nowa</span>{/if}
          {#if row.earning}<span class="chip tag earning-tag" title="Umiejętność zarobkowa profesji">zarobkowa</span>{/if}
        </div>
        <div class="stats">
          <span><span class="text-dim">Pocz:</span> {row.entry.initial}</span>
          <span><span class="text-dim">Rozw:</span> <b class="val-accent">{row.entry.advanced}</b></span>
          <span><span class="text-dim">Suma:</span> <b>{row.total}</b></span>
          <span><span class="text-dim">Maks:</span> <b class="val-warning">{row.maxBuy}</b></span>
        </div>
        <div class="btns">
          <button class="btn-sm" disabled={row.maxBuy < 1} onclick={() => store.increaseSkill(row.name, 1)}>+1</button>
          <button class="btn-sm" disabled={row.maxBuy < 5} onclick={() => store.increaseSkill(row.name, 5)}>+5</button>
          {#if row.entry.is_new}
            <button class="btn-sm ghost" disabled={row.entry.advanced <= 0} onclick={() => store.decreaseSkill(row.name, 1)}>−1</button>
          {:else}
            <button class="btn-sm ghost" disabled={row.entry.advanced <= row.entry.base_advanced} onclick={() => store.decreaseSkill(row.name, 1)}>−1</button>
          {/if}
          <button
            class="btn-sm prof"
            class:on={row.prof === "override"}
            class:off={row.prof === "excluded"}
            title={PROF_TITLE[row.prof]}
            onclick={() => store.toggleProf("skill", row.name)}
          >
            {PROF_LABEL[row.prof]}
          </button>
          {#if row.entry.is_new}
            <button class="btn-sm danger" onclick={() => store.removeNewSkill(row.name)}>Usuń</button>
          {/if}
        </div>
      </div>
    {/each}
    {#each phantoms as ph (ph.slot?.key ?? ph.name)}
      <div class="row panel dev-row phantom">
        <div class="name">
          <strong class:earning={store.isEarningSkill(ph.name)}>{ph.name}</strong> <span class="text-dim">+</span>
          {#if getSkillDef(ph.name)?.note}<span class="chip tag" title={getSkillDef(ph.name)?.note}>[dom]</span>{/if}
          {#if ph.slot}<span class="chip tag" title="Wybór zostanie zapamiętany jako umiejętność profesji">wybór · poz. {ph.slot.level}</span>{/if}
          {#if store.isEarningSkill(ph.name)}<span class="chip tag earning-tag" title="Umiejętność zarobkowa profesji">zarobkowa</span>{/if}
        </div>
        <div class="stats text-dim">
          {ph.slot
            ? "Do wyboru z profesji – wybierz specjalizację (możesz przypisać posiadaną)."
            : "Umiejętność z profesji – jeszcze nieposiadana."}
        </div>
        <div class="btns">
          <button class="btn-sm success" onclick={() => addPhantom(ph)}>{ph.slot ? "Wybierz…" : "+ Dodaj"}</button>
          {#if !ph.slot}
            <button class="btn-sm ghost" title={PROF_TITLE.scheme} onclick={() => store.toggleProf("skill", ph.name)}>✕</button>
          {/if}
        </div>
      </div>
    {/each}
    {#if allRows.length === 0 && phantoms.length === 0}
      <p class="text-dim empty">Brak umiejętności. Dodaj pierwszą przyciskiem „Dodaj umiejętność".</p>
    {:else if rows.length === 0 && phantoms.length === 0}
      <p class="text-dim empty">Brak umiejętności spełniających filtr.</p>
    {/if}
  </div>
</section>

{#if showAdd}
  <Modal title="Dodaj umiejętność" onClose={() => (showAdd = false)}>
    <label class="fld">
      <span>Nazwa umiejętności</span>
      <Autocomplete
        bind:value={newName}
        options={skillSuggestions}
        placeholder="np. Wiedza (Medycyna) – zacznij pisać"
        onpick={onPickSkill}
      />
    </label>
    <label class="fld">
      <span>Atrybut</span>
      <select bind:value={newAttr}>
        {#each ATTRIBUTES as code (code)}
          <option value={code}>{ATTRIBUTE_FULL_NAMES[code]} ({code})</option>
        {/each}
      </select>
    </label>
    <label class="fld">
      <span>Rozwinięcia (kupowane od razu)</span>
      <input type="number" min="0" bind:value={newAdv} />
    </label>
    <p class="text-dim">Wartość początkowa będzie równa wartości przypisanej cechy.</p>
    {#if addError}<p class="val-danger">{addError}</p>{/if}
    {#snippet footer()}
      <button class="ghost" onclick={() => (showAdd = false)}>Anuluj</button>
      <button class="primary" onclick={submitAdd}>Dodaj</button>
    {/snippet}
  </Modal>
{/if}

{#if specInfo}
  <SpecializationModal
    info={specInfo}
    owned={specSlot ? store.slotCandidates(specSlot, "skill") : []}
    error={specError}
    note={specSlot ? `Wybór zostanie zapamiętany dla: ${specSlot.profession}, poziom ${specSlot.level}.` : ""}
    onConfirm={onSpecConfirm}
    onClose={closeSpec}
  />
{/if}

<style>
  .tab {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .controls {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3);
  }

  .row1,
  .row2 {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }

  .grow {
    flex: 1;
    min-width: calc(200px * var(--ui-scale));
  }

  .count {
    margin-left: auto;
    font-size: var(--fs-sm);
  }

  .rows {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-3);
  }

  .name {
    min-width: calc(200px * var(--ui-scale));
    flex: 1;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex-wrap: wrap;
  }

  .tag {
    font-size: calc(11px * var(--ui-scale));
  }

  .earning,
  .earning-tag {
    color: var(--success-strong, #7fbf7f);
  }

  .earning-tag {
    border-color: currentColor;
    font-weight: 600;
  }

  .stats {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    font-variant-numeric: tabular-nums;
  }

  .btns {
    display: flex;
    gap: var(--space-1);
    margin-left: auto;
    flex-wrap: wrap;
  }

  .prof.on {
    border-color: var(--dev-border);
    background: var(--dev-bg);
    color: var(--info-strong);
  }

  .prof.off {
    border-color: var(--danger);
    color: var(--danger-strong);
  }

  .empty {
    padding: var(--space-3);
  }

  .fld {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  .fld span {
    font-size: var(--fs-sm);
    color: var(--text-muted);
  }

  @media (max-width: 640px) {
    .btns {
      margin-left: 0;
      width: 100%;
    }
    .count {
      margin-left: 0;
    }
  }
</style>
