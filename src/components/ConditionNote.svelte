<script lang="ts">
  import { mentionedConditions } from "../lib/gameData";

  /** Podglad Stanow spoza podrecznika podstawowego wspomnianych w opisie (np. Przymus). */
  let { text }: { text: string } = $props();
  let conditions = $derived(mentionedConditions(text));
</script>

{#each conditions as c (c.name)}
  <details class="condition">
    <summary>Stan {c.name}: zasady</summary>
    <p class="text-dim">{c.effect} <i>(Źródło: {c.source})</i></p>
  </details>
{/each}

<style>
  .condition {
    font-size: var(--fs-sm);
  }

  .condition summary {
    cursor: pointer;
    font-weight: 600;
  }

  .condition p {
    margin: var(--space-1) 0 0;
    white-space: normal;
  }
</style>
