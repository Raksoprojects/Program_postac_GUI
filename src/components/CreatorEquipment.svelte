<script lang="ts">
  import { store } from "../lib/store.svelte";
  import { moneyLabel, rollMoney, weaponChoices, type KitItem, type MoneyRule } from "../lib/creationCareer";
  import type { Money } from "../lib/types";

  let {
    race,
    rule,
    cash,
    kit = $bindable(),
    money = $bindable()
  }: {
    race: string;
    /** Zasada pieniedzy wg Statusu; null = Status nierozpoznany. */
    rule: MoneyRule | null;
    /** Gotowka wsrod wyposazenia profesji (doliczana do pieniedzy). */
    cash: Money;
    kit: KitItem[];
    /** null = jeszcze nie rzucono. */
    money: Money | null;
  } = $props();

  const COINS = [
    { key: "zk", label: "ZK" },
    { key: "s", label: "s" },
    { key: "p", label: "p" }
  ] as const;

  const hasCash = $derived(cash.zk + cash.s + cash.p > 0);
  const groups = $derived(
    (["klasa", "profesja"] as const).map((from) => ({
      from,
      items: kit.map((item, i) => ({ item, i })).filter((x) => x.item.from === from)
    }))
  );

  function setCoin(key: "zk" | "s" | "p", value: string): void {
    money = { ...(money ?? { zk: 0, s: 0, p: 0 }), [key]: Math.max(0, Math.trunc(Number(value)) || 0) };
  }
</script>

<div class="panel box">
  <h4>Pieniądze</h4>
  {#if rule}
    <p class="text-dim small">
      {#if rule.fromIncome}
        Liczone z Dochodu profesji ({rule.status}), nie z Pozycji: {rule.label}.
      {:else}
        Status {rule.status}: {rule.label} (podręcznik podstawowy, s. 37).
      {/if}
    </p>
  {:else}
    <p class="text-dim small">Status tej profesji nie jest rozpoznany — wpisz pieniądze ręcznie.</p>
  {/if}
  <div class="row">
    {#if rule && !rule.fixed}
      <button class={money ? "ghost" : "primary"} onclick={() => (money = rollMoney(rule))}>🎲 Rzuć {rule.label}</button>
    {/if}
    {#each COINS as c (c.key)}
      <label class="coin">
        <input type="number" min="0" value={money?.[c.key] ?? ""} onchange={(e) => setCoin(c.key, e.currentTarget.value)} />
        {c.label}
      </label>
    {/each}
  </div>
  {#if hasCash}
    <p class="small">Do tego {moneyLabel(cash)} z wyposażenia profesji.</p>
  {/if}
</div>

{#each groups as g (g.from)}
  {#if g.items.length}
    <div class="panel box">
      <h4>{g.from === "klasa" ? "Wyposażenie klasy" : "Wyposażenie profesji"}</h4>
      <ul>
        {#each g.items as { item, i } (i)}
          {@const choices = weaponChoices(item.options[item.option], race, (o) => store.optionalVisible(o))}
          <li>
            {#if item.options.length > 1}
              <select
                value={item.option}
                aria-label={`Wybierz: ${item.raw}`}
                onchange={(e) => {
                  kit[i].option = Number(e.currentTarget.value);
                  kit[i].weapon = "";
                }}
              >
                {#each item.options as o, n (n)}<option value={n}>{o}</option>{/each}
              </select>
            {:else}
              <span>{item.options[0]}</span>
            {/if}
            {#if choices.length}
              <select value={item.weapon} aria-label={`Broń: ${item.raw}`} onchange={(e) => (kit[i].weapon = e.currentTarget.value)}>
                <option value="">— wybierz broń —</option>
                {#each choices as w (w)}<option value={w}>{w}</option>{/each}
              </select>
            {/if}
          </li>
        {/each}
      </ul>
    </div>
  {/if}
{/each}
<p class="text-dim small">
  Broń i pancerz o nazwie z katalogu trafią do zakładki „Broń i pancerz” z pełnymi danymi, reszta na listę wyposażenia.
  Listę można potem swobodnie zmieniać.
</p>

<style>
  .box {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3);
  }
  h4 {
    margin: 0;
    font-size: var(--fs-base);
    color: var(--accent-strong);
  }
  p {
    margin: 0;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }
  .coin {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .coin input {
    width: calc(64px * var(--ui-scale));
  }
  ul {
    margin: 0;
    padding-left: var(--space-4);
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  select {
    max-width: 100%;
  }
  .small {
    font-size: var(--fs-sm);
  }
</style>
