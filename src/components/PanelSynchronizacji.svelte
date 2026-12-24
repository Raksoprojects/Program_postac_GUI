<script lang="ts">
  // Panel synchronizacji – ten sam plik w Generator_NPC, Cennik_Warhammer_4ed i Program_postac_GUI.
  import { DOMYSLNE, type Synchronizacja } from "../lib/synchronizacja";

  let { sync }: { sync: Synchronizacja } = $props();

  // svelte-ignore state_referenced_locally (obiekt `sync` jest jeden na cały program)
  const zapisane = sync.polaczenie() ?? DOMYSLNE;
  let haslo = $state("");
  let zleHaslo = $state(false);
  let sprawdzam = $state(false);
  let token = $state("");
  let owner = $state(zapisane.owner);
  let repo = $state(zapisane.repo);
  let branch = $state(zapisane.branch);

  async function odblokuj(e: SubmitEvent) {
    e.preventDefault();
    sprawdzam = true;
    zleHaslo = !(await sync.odblokuj(haslo.trim()));
    sprawdzam = false;
    haslo = "";
  }
  function polacz(e: SubmitEvent) {
    e.preventDefault();
    void sync.polacz({ owner: owner.trim(), repo: repo.trim(), branch: branch.trim() || DOMYSLNE.branch, token: token.trim() || (sync.polaczenie()?.token ?? "") });
    token = "";
  }
  function rozlacz() {
    if (confirm("Usunąć z tego urządzenia hasło i token? Dotyczy to też pozostałych programów i Kompendium. Zapisane dane zostaną.")) void sync.rozlacz();
  }
</script>

<div class="sync">
  <p class="opis">
    Dane tego programu zapisują się zaszyfrowane na Twoim GitHubie i wracają na każde połączone urządzenie.
    Hasło i token wpisujesz raz na urządzenie – działają we wszystkich programach i w Kompendium.
    <a href="https://github.com/Raksoprojects/Kompedium_zasad_WFRP/blob/main/docs/SYNCHRONIZACJA.md" target="_blank" rel="noreferrer">Instrukcja krok po kroku</a>
  </p>

  <ol>
    <li class:zrobione={$sync.odblokowane}>
      <b>Hasło</b>
      {#if $sync.odblokowane}
        <span>✓ zapamiętane na tym urządzeniu</span>
      {:else}
        <form onsubmit={odblokuj}>
          <input type="password" bind:value={haslo} placeholder="To samo hasło co w Kompendium" aria-label="Hasło" autocomplete="current-password" />
          <button disabled={!haslo.trim() || sprawdzam}>{sprawdzam ? "Sprawdzam…" : "Zapamiętaj"}</button>
        </form>
        {#if zleHaslo}<span class="blad" role="alert">Złe hasło.</span>{/if}
      {/if}
    </li>
    <li class:zrobione={$sync.polaczone}>
      <b>Token GitHub</b>
      {#if $sync.polaczone}<span>✓ zapisany na tym urządzeniu</span>{/if}
      <details open={!$sync.polaczone}>
        <summary>{$sync.polaczone ? "Zmień token lub repozytorium" : "Wklej token"}</summary>
        <form onsubmit={polacz}>
          <input type="password" bind:value={token} placeholder="github_pat_…" aria-label="Token GitHub" autocomplete="off" />
          <button disabled={!token.trim() && !$sync.polaczone}>Połącz</button>
        </form>
        <details>
          <summary>Repozytorium na dane (zwykle bez zmian)</summary>
          <div class="pola">
            <label>Właściciel <input bind:value={owner} /></label>
            <label>Repozytorium <input bind:value={repo} /></label>
            <label>Gałąź <input bind:value={branch} /></label>
          </div>
        </details>
      </details>
    </li>
  </ol>

  {#if $sync.konflikt}
    <div class="wybor" role="alert">
      <b>Te dane różnią się na tym urządzeniu i w chmurze:</b>
      <ul>{#each $sync.konflikt.slice(0, 12) as n, i (i)}<li>{n}</li>{/each}</ul>
      {#if $sync.konflikt.length > 12}<p>…i jeszcze {$sync.konflikt.length - 12}.</p>{/if}
      <p>Którą wersję zachować? Pozostałe dane połączą się same.</p>
      <div class="rzad">
        <button onclick={() => sync.teraz("chmura")}>Wersja z chmury</button>
        <button onclick={() => sync.teraz("urzadzenie")}>Wersja z tego urządzenia</button>
      </div>
    </div>
  {/if}

  {#if $sync.tekst}<p class:blad={$sync.blad} role="status">{$sync.tekst}</p>{/if}
  {#if $sync.odblokowane && $sync.polaczone}
    <div class="rzad">
      <button disabled={$sync.trwa || Boolean($sync.konflikt)} onclick={() => sync.teraz()}>Synchronizuj teraz</button>
      <button onclick={rozlacz}>Odłącz to urządzenie</button>
    </div>
    <p class="opis">Zmiany wysyłają się same po kilku sekundach, a pobierają przy otwarciu programu i po powrocie do niego.</p>
  {/if}
</div>

<style>
  .sync { display: flex; flex-direction: column; gap: 0.8em; max-width: 46em; }
  .sync p { margin: 0; }
  .opis { opacity: 0.8; font-size: 0.92em; }
  ol { margin: 0; padding-left: 1.4em; display: flex; flex-direction: column; gap: 0.8em; }
  .zrobione > span { margin-left: 0.5em; opacity: 0.85; }
  form, .rzad { display: flex; flex-wrap: wrap; gap: 0.5em; margin-top: 0.4em; }
  form input { flex: 1 1 14em; min-width: 0; }
  .pola { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 12em), 1fr)); gap: 0.5em; margin-top: 0.4em; }
  .pola input { width: 100%; }
  details { margin-top: 0.3em; }
  summary { cursor: pointer; }
  .wybor { border: 1px solid currentColor; border-radius: 8px; padding: 0.8em; }
  .wybor ul { margin: 0.4em 0; }
  .blad { color: #e58a7f; }
</style>
