<script lang="ts">
  // Lista postaci na tym urzadzeniu i panel synchronizacji.
  import { sync } from "../lib/chmura";
  import { store } from "../lib/store.svelte";
  import Modal from "./Modal.svelte";
  import PanelSynchronizacji from "./PanelSynchronizacji.svelte";

  let { onClose }: { onClose: () => void } = $props();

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
  <h4>Synchronizacja między urządzeniami</h4>
  <PanelSynchronizacji {sync} />
</Modal>

<style>
  h4 { margin: 0 0 var(--space-2); }
  ul { list-style: none; margin: 0 0 var(--space-4); padding: 0; }
  li { display: flex; align-items: center; gap: var(--space-2); padding: var(--space-1) 0; border-bottom: 1px solid var(--border); }
  .who { flex: 1; min-width: 0; overflow-wrap: anywhere; }
</style>
