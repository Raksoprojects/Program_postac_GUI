<script lang="ts">
  import { store } from "../lib/store.svelte";
  import * as gameData from "../lib/gameData";
  import {
    LOCATIONS,
    armourFromDef,
    armourPoints,
    damageLabel,
    damageValue,
    shieldValue,
    totalEnc,
    weaponFromDef
  } from "../lib/equipment";
  import type { CharArmour, CharWeapon } from "../lib/types";
  import Modal from "./Modal.svelte";

  const catalog = gameData.getWeaponsData();
  /** Pozycje katalogu bez wylaczonej tresci opcjonalnej (Nacje Ludzkosci). */
  const shown = <T extends { optional?: string }>(rec: Record<string, T>) =>
    Object.entries(rec).filter(([, d]) => store.optionalVisible(d.optional));
  let meleeGroups = $derived([...new Set(shown(catalog.melee).map(([, w]) => w.group))]);
  let rangedGroups = $derived([...new Set(shown(catalog.ranged).map(([, w]) => w.group))]);
  let armourTypes = $derived([...new Set(shown(catalog.armour).map(([, a]) => a.type))]);

  let weapons = $derived(store.weapons);
  let armour = $derived(store.armour);
  let st = $derived(store.strengthToughness);
  let ap = $derived(armourPoints(armour, store.modifiers));
  let shield = $derived(shieldValue(weapons));

  const describe = (q: string) => gameData.equipmentQualityDescription(q);

  // --- Pozostale wyposazenie i pieniadze ---
  let newTrapping = $state("");
  const MONEY = [
    { key: "zk", label: "Złote korony (ZK)" },
    { key: "s", label: "Srebrne szylingi (s)" },
    { key: "p", label: "Brązowe pensy (p)" }
  ] as const;

  function addTrapping() {
    if (!newTrapping.trim()) return;
    store.setTrappings([...store.trappings, newTrapping]);
    newTrapping = "";
  }
  /** Pusta nazwa usuwa pozycje. */
  function editTrapping(i: number, value: string) {
    store.setTrappings(store.trappings.map((t, j) => (j === i ? value : t)));
  }

  // --- Okno dodawania z katalogu ---
  let picker = $state<"weapon" | "armour" | null>(null);
  let search = $state("");
  let groupFilter = $state("");
  let sel = $state<string | null>(null);

  const PRICE_HELP =
    "Cena bazowa ze Skarbca Imperium (cena wytwórcy). Nie uwzględnia miejsca, marży kupca, popytu ani wydarzeń. " +
    "Cenę u konkretnego kupca podaje Skarbiec. Pozycje spoza Skarbca mają cenę z podręcznika.";
  let priceHelp = $state(false);

  /** Zasady domowe: ceny bazowe ze Skarbca Imperium zamiast podrecznikowych. */
  let homePrices = $derived(store.ruleset === "domowe");
  function priceInfo(d: { price?: string; basePrice?: string }): string {
    const fromTreasury = !!d.basePrice && (homePrices || !d.price);
    const price = fromTreasury ? d.basePrice : d.price;
    if (!price) return "";
    if (fromTreasury === homePrices) return ` · ${price}`;
    return ` · ${price} (${fromTreasury ? "Skarbiec" : "podręcznik"})`;
  }

  type Entry = { name: string; kind: "melee" | "ranged" | "armour"; group: string; info: string };
  let entries = $derived.by((): Entry[] => {
    if (picker === "armour") {
      return shown(catalog.armour).map(([name, a]) => ({
        name, kind: "armour" as const, group: a.type,
        info: `PP ${a.ap} · ${a.locations.join(", ") || "dowolna Lokacja"}${a.qualities.length ? ` · ${a.qualities.join(", ")}` : ""}${
          a.enc ? ` · Obc. ${a.enc}` : ""}${priceInfo(a)}`
      }));
    }
    if (picker !== "weapon") return [];
    const list = (kind: "melee" | "ranged") =>
      shown(catalog[kind]).map(([name, w]) => ({
        name, kind, group: w.group,
        info: `${damageLabel(w)} · ${kind === "ranged" ? (w.range ? `${w.range} m` : "") : (w.reach ?? "")}${
          w.qualities.length || w.flaws.length ? ` · ${[...w.qualities, ...w.flaws].join(", ")}` : ""}${
          w.enc ? ` · Obc. ${w.enc}` : ""}${priceInfo(w)}`
      }));
    return [...list("melee"), ...list("ranged")];
  });
  let filtered = $derived(
    entries.filter(
      (e) =>
        (!groupFilter || `${e.kind}:${e.group}` === groupFilter || (picker === "armour" && e.group === groupFilter)) &&
        (!search.trim() || e.name.toLowerCase().includes(search.trim().toLowerCase()))
    )
  );

  function openPicker(kind: "weapon" | "armour") {
    picker = kind;
    search = "";
    groupFilter = "";
    sel = null;
  }

  function addSelected() {
    const e = entries.find((x) => x.name === sel);
    if (!e) return;
    if (e.kind === "armour") store.addArmour(armourFromDef(e.name, catalog.armour[e.name]));
    else store.addWeapon(weaponFromDef(e.name, catalog[e.kind][e.name], e.kind));
    picker = null;
  }

  // --- Wlasna bron / pancerz ---
  let custom = $state<"weapon" | "armour" | null>(null);
  let cName = $state("");
  let cKind = $state<"melee" | "ranged">("melee");
  let cGroup = $state("Podstawowa");
  let cDamage = $state(4);
  let cSb = $state(true);
  let cReach = $state("");
  let cQualities = $state("");
  let cEnc = $state("1");
  let cLocations = $state<string[]>(["korpus"]);
  let cAp = $state(1);

  function openCustom(kind: "weapon" | "armour") {
    custom = kind;
    cName = "";
    cQualities = "";
    cReach = "";
  }

  const splitList = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

  function addCustom() {
    if (!cName.trim()) return;
    if (custom === "weapon") {
      const w: CharWeapon = {
        name: cName.trim(), kind: cKind, group: cGroup.trim() || "Podstawowa", damage: Number(cDamage) || 0, sb: cSb,
        reach: cReach.trim(), qualities: splitList(cQualities), flaws: [], enc: cEnc.trim(), carried: true
      };
      store.addWeapon(w);
    } else {
      const a: CharArmour = {
        name: cName.trim(), locations: [...cLocations], ap: Number(cAp) || 0, qualities: splitList(cQualities),
        enc: cEnc.trim(), worn: true
      };
      store.addArmour(a);
    }
    custom = null;
  }

  const ARMOUR_LOCS = ["głowa", "ramiona", "korpus", "nogi"];

  /** Opis magii przedmiotu (runa, zaklęcie); pusty usuwa oznaczenie. */
  function editMagic(kind: "weapon" | "armour", i: number, current?: string) {
    const v = prompt("Magia przedmiotu (np. Runa Kamienia, zaklęcie). Puste pole usuwa oznaczenie:", current ?? "");
    if (v === null) return;
    const magic = v.trim() || undefined;
    if (kind === "weapon") store.updateWeapon(i, { magic });
    else store.updateArmour(i, { magic });
  }
</script>

<section class="tab">
  <header class="tab-head">
    <h2 class="section-title">Broń i pancerz</h2>
    <p class="section-sub">
      Bonus z Siły {st.sb}, Bonus z Wytrzymałości {st.tb}. Obrażenia i PP liczone na bieżąco; zapis w pliku postaci i na karcie PDF (strona 2).
    </p>
  </header>

  <div class="panel block">
    <div class="head">
      <h3>Broń</h3>
      <div class="actions">
        <button class="primary btn-sm" onclick={() => openPicker("weapon")}>+ Z katalogu</button>
        <button class="btn-sm ghost" onclick={() => openCustom("weapon")}>+ Własna</button>
      </div>
    </div>
    {#if weapons.length}
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Nazwa</th><th>Grupa</th><th>Test</th><th>Obrażenia</th><th>Dł./Zasięg</th><th>Zalety i Wady</th><th>Obc.</th><th title="Przy sobie">✓</th><th></th></tr>
          </thead>
          <tbody>
            {#each weapons as w, i (i)}
              {@const t = store.weaponTest(w)}
              <tr>
                <td><b>{w.name}</b>{#if w.magic} <span class="chip accent" title={w.magic}>✦ {w.magic}</span>{/if}{#if w.note}<div class="text-dim small">{w.note}</div>{/if}</td>
                <td>{w.kind === "ranged" ? "Zasięgowa" : "Biała"} ({w.group})</td>
                <td title={t.note || t.skill}>
                  {#if t.canUse}<b>{t.value}</b>{:else}<b class="val-danger">—</b>{/if}
                  {#if !t.canUse}<div class="val-danger small">brak umiej.</div>
                  {:else if !t.trained}<div class="val-warning small">bez Zalet</div>{/if}
                </td>
                <td title={damageLabel(w)}>+{damageValue(w, st.sb)}{#if w.sb} <span class="text-dim small">({damageLabel(w)})</span>{/if}</td>
                <td>{w.reach}</td>
                <td>
                  {#each w.qualities as q (q)}<span class="chip success" title={describe(q)}>{q}</span>{/each}
                  {#each w.flaws as q (q)}<span class="chip warning" title={describe(q)}>{q}</span>{/each}
                </td>
                <td><input class="enc" value={w.enc} onchange={(e) => store.updateWeapon(i, { enc: e.currentTarget.value })} aria-label="Obciążenie" /></td>
                <td><input type="checkbox" checked={w.carried} onchange={(e) => store.updateWeapon(i, { carried: e.currentTarget.checked })} aria-label="Przy sobie" /></td>
                <td class="act"><button class="btn-sm ghost" title="Magia przedmiotu (runa, zaklęcie) — pokazuje go w Przedmiotach magicznych" onclick={() => editMagic("weapon", i, w.magic)}>✦</button><button class="btn-sm ghost" onclick={() => store.removeWeapon(i)} aria-label="Usuń">✕</button></td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <p class="text-dim small">Obciążenie broni przy sobie: {totalEnc(weapons.filter((w) => w.carried))}{shield ? ` · Tarcza ${shield}` : ""}</p>
    {:else}
      <p class="text-dim small">Brak broni.</p>
    {/if}
  </div>

  <div class="panel block">
    <div class="head">
      <h3>Pancerz</h3>
      <div class="actions">
        <button class="primary btn-sm" onclick={() => openPicker("armour")}>+ Z katalogu</button>
        <button class="btn-sm ghost" onclick={() => openCustom("armour")}>+ Własny</button>
      </div>
    </div>
    {#if armour.length}
      <div class="table-wrap">
        <table>
          <thead><tr><th>Nazwa</th><th>Lokacje</th><th>PP</th><th>Zalety i Wady</th><th>Obc.</th><th title="Założony">Na sobie</th><th></th></tr></thead>
          <tbody>
            {#each armour as a, i (i)}
              <tr class:off={!a.worn}>
                <td><b>{a.name}</b>{#if a.magic} <span class="chip accent" title={a.magic}>✦ {a.magic}</span>{/if}{#if a.penalty}<div class="val-warning small">{a.penalty}</div>{/if}</td>
                <td>{a.locations.join(", ")}</td>
                <td>{a.ap}</td>
                <td>{#each a.qualities as q (q)}<span class="chip" title={describe(q)}>{q}</span>{/each}</td>
                <td><input class="enc" value={a.enc} onchange={(e) => store.updateArmour(i, { enc: e.currentTarget.value })} aria-label="Obciążenie" /></td>
                <td><input type="checkbox" checked={a.worn} onchange={(e) => store.updateArmour(i, { worn: e.currentTarget.checked })} aria-label="Na sobie" /></td>
                <td class="act"><button class="btn-sm ghost" title="Magia przedmiotu (runa, zaklęcie) — pokazuje go w Przedmiotach magicznych" onclick={() => editMagic("armour", i, a.magic)}>✦</button><button class="btn-sm ghost" onclick={() => store.removeArmour(i)} aria-label="Usuń">✕</button></td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {:else}
      <p class="text-dim small">Brak pancerza.</p>
    {/if}
    <div class="locs">
      {#each LOCATIONS as l (l.key)}
        <div class="loc" title="PP pancerza i modyfikatorów / PP + Bonus z Wytrzymałości">
          <span class="text-dim small">{l.label}</span>
          <b>{ap[l.key]}</b><span class="text-dim small">/ {ap[l.key] + st.tb}</span>
        </div>
      {/each}
      {#if shield}<div class="loc"><span class="text-dim small">Tarcza</span><b>{shield}</b></div>{/if}
    </div>
  </div>

  <div class="panel block">
    <h3>Pieniądze i wyposażenie</h3>
    <div class="money">
      {#each MONEY as m (m.key)}
        <label class="fld">
          <span class="text-dim small">{m.label}</span>
          <input type="number" min="0" value={store.money[m.key]}
            onchange={(e) => store.setMoney({ [m.key]: Math.max(0, Math.trunc(+e.currentTarget.value) || 0) })} />
        </label>
      {/each}
    </div>
    <ul class="things">
      {#each store.trappings as t, i (i)}
        <li>
          <input value={t} onchange={(e) => editTrapping(i, e.currentTarget.value)} aria-label="Przedmiot" />
          <button class="btn-sm ghost" onclick={() => editTrapping(i, "")} aria-label={`Usuń: ${t}`}>✕</button>
        </li>
      {/each}
      <li>
        <input placeholder="Nowy przedmiot…" bind:value={newTrapping} onkeydown={(e) => e.key === "Enter" && addTrapping()} aria-label="Nowy przedmiot" />
        <button class="btn-sm" onclick={addTrapping} disabled={!newTrapping.trim()} aria-label="Dodaj przedmiot">+</button>
      </li>
    </ul>
  </div>
</section>

{#if picker}
  <Modal title={picker === "weapon" ? "Dodaj broń z katalogu" : "Dodaj pancerz z katalogu"} onClose={() => (picker = null)}>
    <div class="row">
      <input class="grow" type="search" placeholder="Szukaj…" bind:value={search} />
      <select bind:value={groupFilter} aria-label="Grupa">
        <option value="">— wszystkie —</option>
        {#if picker === "weapon"}
          <optgroup label="Broń Biała">{#each meleeGroups as g (g)}<option value={`melee:${g}`}>{g}</option>{/each}</optgroup>
          <optgroup label="Broń Zasięgowa">{#each rangedGroups as g (g)}<option value={`ranged:${g}`}>{g}</option>{/each}</optgroup>
        {:else}
          {#each armourTypes as g (g)}<option value={g}>{g}</option>{/each}
        {/if}
      </select>
      <label class="check" title="Broń i pancerze z fanowskiego dodatku „Nacje Ludzkości” — opcjonalne, domyślnie ukryte">
        <input type="checkbox" checked={store.showNations} onchange={(e) => { store.setShowNations(e.currentTarget.checked); groupFilter = ""; }} />
        Nacje Ludzkości
      </label>
      {#if homePrices}
        <button class="btn-sm ghost help" aria-expanded={priceHelp} title={PRICE_HELP} onclick={() => (priceHelp = !priceHelp)}>Ceny bazowe ?</button>
      {/if}
    </div>
    {#if homePrices && priceHelp}
      <p class="text-dim small">{PRICE_HELP}</p>
    {/if}
    <div class="pick-list">
      {#each filtered as e (e.kind + e.name)}
        <button class="pick-item" class:sel={sel === e.name} onclick={() => (sel = e.name)} ondblclick={() => { sel = e.name; addSelected(); }}>
          <span><b>{e.name}</b> <span class="text-dim small">· {e.group}</span></span>
          <span class="text-dim small">{e.info}</span>
        </button>
      {:else}
        <p class="text-dim">Brak wyników.</p>
      {/each}
    </div>
    {#snippet footer()}
      <button class="ghost" onclick={() => (picker = null)}>Anuluj</button>
      <button class="primary" disabled={!sel} onclick={addSelected}>Dodaj</button>
    {/snippet}
  </Modal>
{/if}

{#if custom}
  <Modal title={custom === "weapon" ? "Własna broń" : "Własny pancerz"} onClose={() => (custom = null)}>
    <div class="form">
      <label class="fld"><span>Nazwa</span><input bind:value={cName} /></label>
      {#if custom === "weapon"}
        <label class="fld"><span>Rodzaj</span>
          <select bind:value={cKind}><option value="melee">Broń Biała</option><option value="ranged">Broń Zasięgowa</option></select>
        </label>
        <label class="fld"><span>Grupa</span>
          <input bind:value={cGroup} list="eq-groups" />
          <datalist id="eq-groups">{#each cKind === "ranged" ? rangedGroups : meleeGroups as g (g)}<option value={g}></option>{/each}</datalist>
        </label>
        <label class="fld"><span>Obrażenia</span><input type="number" bind:value={cDamage} /></label>
        <label class="check"><input type="checkbox" bind:checked={cSb} /> + Bonus z Siły</label>
        <label class="fld"><span>{cKind === "ranged" ? "Zasięg" : "Długość"}</span><input bind:value={cReach} /></label>
      {:else}
        <fieldset class="fld"><span>Lokacje</span>
          <div class="row">
            {#each ARMOUR_LOCS as l (l)}
              <label class="check"><input type="checkbox" checked={cLocations.includes(l)} onchange={(e) => (cLocations = e.currentTarget.checked ? [...cLocations, l] : cLocations.filter((x) => x !== l))} /> {l}</label>
            {/each}
          </div>
        </fieldset>
        <label class="fld"><span>PP</span><input type="number" min="0" bind:value={cAp} /></label>
      {/if}
      <label class="fld"><span>Zalety i Wady (po przecinku)</span><input bind:value={cQualities} /></label>
      <label class="fld"><span>Obciążenie</span><input bind:value={cEnc} /></label>
    </div>
    {#snippet footer()}
      <button class="ghost" onclick={() => (custom = null)}>Anuluj</button>
      <button class="primary" disabled={!cName.trim()} onclick={addCustom}>Dodaj</button>
    {/snippet}
  </Modal>
{/if}

<style>
  .tab {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .block {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3);
  }
  .head,
  .row,
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .head {
    justify-content: space-between;
  }
  h3 {
    margin: 0;
    font-size: var(--fs-base);
    color: var(--accent-strong);
  }
  .small {
    font-size: var(--fs-sm);
  }
  .money {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(calc(100px * var(--ui-scale)), 1fr));
    gap: var(--space-2);
  }
  .money input {
    width: 100%;
  }
  .things {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, calc(260px * var(--ui-scale))), 1fr));
    gap: var(--space-1) var(--space-3);
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .things li {
    display: flex;
    gap: var(--space-1);
  }
  .things input {
    flex: 1;
    min-width: 0;
  }
  .table-wrap {
    overflow-x: auto;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--fs-sm);
  }
  th,
  td {
    text-align: left;
    padding: var(--space-1) var(--space-2);
    border-bottom: 1px solid var(--border);
    vertical-align: top;
  }
  th {
    color: var(--text-muted);
    font-weight: 600;
  }
  td.act {
    white-space: nowrap;
  }
  tr.off {
    opacity: 0.55;
  }
  input.enc {
    width: calc(44px * var(--ui-scale));
  }
  .locs {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .loc {
    display: flex;
    align-items: baseline;
    gap: var(--space-1);
    padding: var(--space-1) var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg-panel-2);
  }
  .grow {
    flex: 1;
  }
  .pick-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-height: 50vh;
    overflow-y: auto;
    margin-top: var(--space-2);
  }
  .pick-item {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    text-align: left;
    background: transparent;
    border: 1px solid transparent;
  }
  .pick-item.sel {
    border-color: var(--accent);
    background: var(--bg-panel-2);
  }
  .form {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .fld {
    display: flex;
    flex-direction: column;
    gap: 2px;
    border: none;
    padding: 0;
    margin: 0;
  }
</style>
