<script lang="ts">
  // Synchronizacja kodem gracza: utworzenie kodu, QR dla telefonu, polaczenie istniejacym kodem.
  import qrcode from "qrcode-generator";
  import { ladnyKod, linkZKodem, odczytajKod, type SynchronizacjaKarty } from "../lib/kod";

  let { sync, kodZLinku = "" }: { sync: SynchronizacjaKarty; kodZLinku?: string } = $props();

  let kod = $derived($sync && sync.kod());
  // svelte-ignore state_referenced_locally (link tylko wypelnia pole)
  let wpisany = $state(ladnyKod(odczytajKod(kodZLinku)) || kodZLinku);
  let blad = $state("");
  let trwa = $state(false);
  let skopiowano = $state(false);
  let nowyZLinku = $derived(Boolean(kodZLinku) && odczytajKod(kodZLinku) !== kod);

  let qr = $derived.by(() => {
    if (!kod) return "";
    const q = qrcode(0, "M");
    q.addData(linkZKodem(kod));
    q.make();
    return q.createSvgTag({ scalable: true, margin: 4 });
  });

  /** Mistrz gry polaczony przez GitHub: kod przelacza program na inne miejsce i laczy listy postaci. */
  function zgoda(): boolean {
    if (kod) return confirm("To urządzenie ma już inny kod. Przełączyć na nowy? Postacie z tego urządzenia dołączą do postaci zapisanych pod nowym kodem.");
    if (!sync.polaczenie()) return true;
    return confirm("To urządzenie synchronizuje się przez GitHub. Kod zastąpi tu GitHub (tylko w tym programie) i połączy Twoje postacie z zapisanymi pod kodem. Kontynuować?");
  }
  async function zrob(akcja: () => Promise<void>) {
    blad = "";
    trwa = true;
    try {
      await akcja();
      kodZLinku = "";
    } catch (e) {
      blad = `Błąd: ${e instanceof TypeError ? "nie ma połączenia z serwerem" : (e as Error).message}.`;
    }
    trwa = false;
  }
  function utworz() {
    if (zgoda()) void zrob(() => sync.utworzKod());
  }
  function polacz(e: SubmitEvent) {
    e.preventDefault();
    const k = odczytajKod(wpisany);
    if (!k) blad = "To nie jest pełny kod. Kod ma 24 znaki w sześciu grupach po cztery.";
    else if (zgoda()) void zrob(() => sync.uzyjKodu(k));
  }
  function odlacz() {
    if (confirm("Odłączyć to urządzenie? Postacie zostaną tutaj i na pozostałych urządzeniach. Zapisz kod, jeśli chcesz wrócić do synchronizacji.")) void sync.odlaczKod();
  }
  async function kopiuj() {
    try {
      await navigator.clipboard.writeText(ladnyKod(kod));
      skopiowano = true;
      setTimeout(() => (skopiowano = false), 2000);
    } catch {
      blad = "Nie udało się skopiować. Przepisz kod ręcznie.";
    }
  }
</script>

<div class="panel-kodu">
  {#if !kod || nowyZLinku}
    {#if nowyZLinku}
      <p><b>Kod z linku.</b> Kliknij „Połącz”, aby mieć te same postacie na tym urządzeniu.</p>
    {:else}
      <p>Miej te same postacie na komputerze i telefonie. Bez zakładania konta.</p>
      <div><button class="primary" disabled={trwa} onclick={utworz}>Utwórz kod</button></div>
      <p class="text-dim">Masz już kod z drugiego urządzenia? Wpisz go tutaj:</p>
    {/if}
    <form onsubmit={polacz}>
      <input bind:value={wpisany} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" aria-label="Kod gracza" autocomplete="off" autocapitalize="characters" spellcheck="false" />
      <button disabled={trwa || !wpisany.trim()}>{trwa ? "Łączę…" : "Połącz"}</button>
    </form>
  {/if}

  {#if kod}
    <div class="kod">
      <!-- eslint-disable-next-line svelte/no-at-html-tags (SVG z wlasnego kodu, bez danych z zewnatrz) -->
      <div class="qr" role="img" aria-label="Kod QR do zeskanowania telefonem">{@html qr}</div>
      <div class="obok">
        <span>Zeskanuj aparatem telefonu albo wpisz kod na drugim urządzeniu:</span>
        <code>{ladnyKod(kod)}</code>
        <div><button onclick={kopiuj}>{skopiowano ? "✓ Skopiowano" : "Kopiuj kod"}</button></div>
        <span class="text-dim">Kod działa jak hasło: pokazuj go tylko sobie i zapisz w bezpiecznym miejscu.</span>
      </div>
    </div>

    {#if $sync.konflikt}
      <div class="wybor" role="alert">
        <b>Te dane różnią się na tym urządzeniu i pod kodem:</b>
        <ul>{#each $sync.konflikt as n, i (i)}<li>{n}</li>{/each}</ul>
        <span>Którą wersję zachować? Pozostałe postacie połączą się same.</span>
        <div class="rzad">
          <button onclick={() => sync.teraz("chmura")}>Wersja spod kodu</button>
          <button onclick={() => sync.teraz("urzadzenie")}>Wersja z tego urządzenia</button>
        </div>
      </div>
    {/if}
    {#if $sync.tekst}<p class:blad={$sync.blad} role="status">{$sync.tekst}</p>{/if}
    <div class="rzad">
      <button disabled={$sync.trwa || Boolean($sync.konflikt)} onclick={() => sync.teraz()}>Synchronizuj teraz</button>
      <button class="ghost" onclick={odlacz}>Odłącz to urządzenie</button>
    </div>
  {/if}
  {#if blad}<p class="blad" role="alert">{blad}</p>{/if}
</div>

<style>
  .panel-kodu { display: flex; flex-direction: column; gap: var(--space-3); }
  p { margin: 0; }
  form, .rzad { display: flex; flex-wrap: wrap; gap: var(--space-2); }
  form input { flex: 1 1 16em; min-width: 0; font-family: monospace; }
  .kod { display: flex; flex-wrap: wrap; gap: var(--space-3); align-items: center; }
  .qr { flex: 0 0 auto; width: min(13rem, 100%); background: #fff; border-radius: var(--radius); overflow: hidden; line-height: 0; }
  .qr :global(svg) { width: 100%; height: auto; }
  .obok { flex: 1 1 14rem; min-width: 0; display: flex; flex-direction: column; gap: var(--space-2); }
  code { font-size: 1.1em; overflow-wrap: anywhere; user-select: all; }
  .wybor { border: 1px solid var(--border); border-radius: var(--radius); padding: var(--space-3); display: flex; flex-direction: column; gap: var(--space-2); }
  .wybor ul { margin: 0; }
  .blad { color: #e58a7f; }
</style>
