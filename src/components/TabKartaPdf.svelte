<script lang="ts">
  import { onDestroy } from "svelte";
  import { store } from "../lib/store.svelte";

  // Karta generowana tylko po wejsciu w zakladke (komponent montowany przy
  // otwarciu) i przyciskiem "Odswiez" - nie spowalnia pozostalych zakladek.
  let url = $state("");
  let busy = $state(false);
  let error = $state("");
  let generatedAt = $state("");

  async function generate() {
    busy = true;
    error = "";
    try {
      const bytes = await store.buildPdf();
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
      generatedAt = new Date().toLocaleTimeString("pl-PL");
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  generate();
  onDestroy(() => {
    if (url) URL.revokeObjectURL(url);
  });
</script>

<section class="tab">
  <header class="head">
    <div>
      <h2 class="section-title">Karta PDF</h2>
      <p class="section-sub">
        Podgląd karty z bieżącym stanem postaci{store.pdfFileName ? ` (wzorzec: ${store.pdfFileName})` : " (pusta karta jako wzorzec)"}.
        Liczona przy wejściu w zakładkę{generatedAt ? ` — ${generatedAt}` : ""}.
      </p>
    </div>
    <div class="actions">
      <button onclick={generate} disabled={busy}>{busy ? "Generowanie…" : "↻ Odśwież"}</button>
      {#if url}<a class="btn" href={url} target="_blank" rel="noopener">Otwórz w nowej karcie</a>{/if}
    </div>
  </header>
  {#if error}<p class="val-danger">{error}</p>{/if}
  {#if url}
    <iframe class="pdf" src={url} title="Karta postaci PDF"></iframe>
    <p class="text-dim small">
      Na telefonach przeglądarka często nie wyświetla PDF w stronie — wtedy użyj „Otwórz w nowej karcie”.
    </p>
  {:else if busy}
    <p class="text-dim">Generowanie karty…</p>
  {/if}
</section>

<style>
  .tab {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-end;
    gap: var(--space-2);
  }
  .actions {
    display: flex;
    gap: var(--space-2);
  }
  a.btn {
    display: inline-flex;
    align-items: center;
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg-panel-2);
    color: inherit;
    text-decoration: none;
  }
  .pdf {
    width: 100%;
    height: 80vh;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: #fff;
  }
  .small {
    font-size: var(--fs-sm);
    margin: 0;
  }
</style>
