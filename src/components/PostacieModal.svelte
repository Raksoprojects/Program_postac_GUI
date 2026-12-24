<script lang="ts">
  // Lista postaci na tym urzadzeniu i panel synchronizacji.
  import { sync } from "../lib/chmura";
  import { SERWER } from "../lib/kod";
  import { store } from "../lib/store.svelte";
  import Modal from "./Modal.svelte";
  import PanelKodu from "./PanelKodu.svelte";
  import PanelSynchronizacji from "./PanelSynchronizacji.svelte";
  import PomocSynchronizacji from "./PomocSynchronizacji.svelte";

  let { onClose, kodZLinku = "" }: { onClose: () => void; kodZLinku?: string } = $props();

  let pomoc = $state(false);
  /** Mistrz gry: urzadzenie polaczone haslem i tokenem GitHub, bez kodu gracza. */
  let github = $derived($sync.polaczone && !sync.kod());
  let kod = $derived($sync && sync.kod());

  function open(id: string) {
    store.otworzPostac(id);
    onClose();
  }
  function remove(id: string, name: string) {
    if (confirm(`Usunąć postać „${name}” z listy na wszystkich połączonych urządzeniach?`)) store.usunPostac(id);
  }
</script>

<Modal title="Postacie i synchronizacja" {onClose}>
  <h4>Postacie</h4>
  <ul>
    {#each store.postacie as p (p.id)}
      <li>
        <span class="who"><b>{p.name}</b>{#if p.career}<span class="text-dim"> · {p.career}</span>{/if}</span>
        {#if p.id === store.characterId}
          <span class="text-dim">otwarta</span>
        {:else}
          <button onclick={() => open(p.id)}>Otwórz</button>
          <button class="ghost" aria-label="Usuń postać {p.name}" onclick={() => remove(p.id, p.name)}>Usuń</button>
        {/if}
      </li>
    {:else}
      <li class="text-dim">Lista jest pusta. Utwórz albo wczytaj postać – zapisze się tu sama.</li>
    {/each}
  </ul>
  {#if SERWER}
    <div class="naglowek">
      <h4>Synchronizacja komputera i telefonu</h4>
      <button class="pytajnik" title="Jak zsynchronizować urządzenia" aria-label="Jak zsynchronizować urządzenia" aria-expanded={pomoc} onclick={() => (pomoc = !pomoc)}>?</button>
    </div>
    {#if pomoc}<PomocSynchronizacji />{/if}
    {#if !github || kodZLinku}<PanelKodu {sync} {kodZLinku} />{/if}
  {/if}
  {#if !kod}
    <details open={github}>
      <summary>Mistrz gry: synchronizacja hasłem i tokenem GitHub</summary>
      <PanelSynchronizacji {sync} />
    </details>
    {#if SERWER && github && !kodZLinku}
      <details>
        <summary>Użyj zamiast tego kodu gracza</summary>
        <PanelKodu {sync} />
      </details>
    {/if}
  {/if}
</Modal>

<style>
  h4 { margin: 0 0 var(--space-2); }
  ul { list-style: none; margin: 0 0 var(--space-4); padding: 0; }
  li { display: flex; align-items: center; gap: var(--space-2); padding: var(--space-1) 0; border-bottom: 1px solid var(--border); }
  .naglowek { display: flex; align-items: center; gap: var(--space-2); }
  .naglowek h4 { margin: 0; }
  .pytajnik { width: 2.2em; min-height: 2.2em; padding: 0; border-radius: 50%; font-weight: 700; }
  summary { cursor: pointer; padding: var(--space-1) 0; }
  .who { flex: 1; min-width: 0; overflow-wrap: anywhere; }
</style>
