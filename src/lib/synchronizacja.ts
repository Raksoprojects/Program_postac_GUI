/**
 * Synchronizacja danych między urządzeniami przez GitHub: zaszyfrowany plik w gałęzi „userdata”.
 *
 * Ten sam plik jest w Generator_NPC, Cennik_Warhammer_4ed i Program_postac_GUI (zmieniasz jeden –
 * skopiuj do pozostałych). Programy stoją pod wspólnym adresem raksoprojects.github.io, więc hasło
 * i token wpisane w jednym działają na tym urządzeniu we wszystkich, także w Kompendium.
 *
 * - Hasło nie jest nigdzie zapisywane. W IndexedDB leży nieeksportowalny klucz AES-GCM wyliczony z hasła.
 * - Token GitHub (tylko Contents: Read and write dla jednego repo) leży w localStorage urządzenia.
 * - Każda pozycja ma własny czas zmiany; przy scalaniu wygrywa nowsza, usunięcia też się przenoszą.
 */

/** Dane jednego programu: klucz pozycji -> zawartość dająca się zapisać w JSON. */
export type Pozycje = Record<string, unknown>;

export interface Program {
  /** Nazwa pliku w gałęzi (bez rozszerzenia) i przedrostek kluczy w localStorage. */
  id: string;
  czytaj(): Pozycje;
  /** Zapisuje komplet pozycji; `zmienione` to klucze zmienione lub usunięte względem tego urządzenia. */
  zapisz(pozycje: Pozycje, zmienione: string[]): void;
  /** Czytelna nazwa pozycji do pytania przy pierwszym połączeniu. */
  nazwa(klucz: string, wartosc: unknown): string;
  /** Klucze, przy których pierwsze połączenie bierze wersję z chmury bez pytania. */
  bezPytania?: string[];
}

export interface Polaczenie {
  owner: string;
  repo: string;
  branch: string;
  token: string;
}

export interface StanSynchronizacji {
  gotowe: boolean;
  odblokowane: boolean;
  polaczone: boolean;
  trwa: boolean;
  tekst: string;
  blad: boolean;
  /** Pozycje różne na urządzeniu i w chmurze przy pierwszym połączeniu – decyduje użytkownik. */
  konflikt: string[] | null;
}

export type Decyzja = "chmura" | "urzadzenie";

interface Wpis {
  t: number;
  /** Brak `v` = pozycja usunięta. */
  v?: unknown;
}
export interface Dokument {
  wersja: 1;
  pozycje: Record<string, Wpis>;
}
/** Miejsce na zaszyfrowany plik: GitHub (niżej) albo inny serwer (Program_postac_GUI, kod gracza). */
export interface Magazyn {
  przygotuj(): Promise<void>;
  /** `sha` to znacznik wersji pliku; wraca w `wyslij`. */
  pobierz(plik: string, klucz: CryptoKey): Promise<{ dok: Dokument | null; sha?: string }>;
  /** false = ktoś zapisał w międzyczasie; trzeba pobrać i scalić jeszcze raz. */
  wyslij(plik: string, klucz: CryptoKey, dok: Dokument, sha?: string): Promise<boolean>;
}
/** Co to urządzenie widziało przy ostatniej synchronizacji: czas i skrót treści (null = nie ma jej tutaj). */
interface Slad {
  t: number;
  h: string | null;
}

export const DOMYSLNE: Polaczenie = { owner: "Raksoprojects", repo: "Kompedium_zasad_WFRP", branch: "userdata", token: "" };

// Jawne parametry klucza – te same co w Kompendium (data/crypto.json). Po zmianie hasła tam skopiuj tu nowe wartości.
const SOL = "EIRYoaXgWTiSHum0+ViKJQ==";
const ITERACJE = 250_000;
const PROBKA = "S1dFMVLXZ4H6TTFYYErPcHrOcYZxZxPjyslfu5EmYCODuW/eJHEU++lSCwhdQUpIcL51Ou7IsM90fPxQ49pPpId9GQ==";
const TRESC_PROBKI = "kompendium-ok";
const ZNAK = "KWE1";
const LS_POLACZENIE = "kompendium.sync";

// ---------- kodowanie i szyfrowanie ----------
export const zB64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s.replace(/\n/g, "")), (c) => c.charCodeAt(0));
export function doB64(u8: Uint8Array): string {
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function kluczZHasla(haslo: string, sol = SOL, iteracje = ITERACJE): Promise<CryptoKey> {
  const baza = await crypto.subtle.importKey("raw", new TextEncoder().encode(haslo), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: zB64(sol), iterations: iteracje }, baza, { name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt"
  ]);
}

export async function zaszyfruj(klucz: CryptoKey, dane: unknown): Promise<Uint8Array> {
  const gz = new Blob([JSON.stringify(dane)]).stream().pipeThrough(new CompressionStream("gzip"));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const szyfr = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, klucz, await new Response(gz).arrayBuffer()));
  const out = new Uint8Array(16 + szyfr.length);
  out.set(new TextEncoder().encode(ZNAK), 0);
  out.set(iv, 4);
  out.set(szyfr, 16);
  return out;
}

export async function odszyfruj(klucz: CryptoKey, bajty: Uint8Array<ArrayBuffer>): Promise<unknown> {
  const jawne = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bajty.slice(4, 16) }, klucz, bajty.slice(16));
  const tekst = await new Response(new Blob([jawne]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  return JSON.parse(tekst);
}

async function hasloPasuje(klucz: CryptoKey): Promise<boolean> {
  try {
    return (await odszyfruj(klucz, zB64(PROBKA))) === TRESC_PROBKI;
  } catch {
    return false;
  }
}

// ---------- klucz w IndexedDB (wspólny z Kompendium) ----------
function baza(): Promise<IDBDatabase> {
  return new Promise((ok, zle) => {
    const r = indexedDB.open("kompendium", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("keys");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => zle(r.error);
  });
}
async function zapiszKlucz(klucz: CryptoKey | null): Promise<void> {
  const d = await baza();
  await new Promise<void>((ok, zle) => {
    const tx = d.transaction("keys", "readwrite");
    if (klucz) tx.objectStore("keys").put(klucz, "main");
    else tx.objectStore("keys").delete("main");
    tx.oncomplete = () => ok();
    tx.onerror = () => zle(tx.error);
  });
  d.close();
}
async function wczytajKlucz(): Promise<CryptoKey | null> {
  const d = await baza();
  const k = await new Promise<CryptoKey | null>((ok) => {
    const r = d.transaction("keys").objectStore("keys").get("main");
    r.onsuccess = () => ok((r.result as CryptoKey) ?? null);
    r.onerror = () => ok(null);
  });
  d.close();
  return k;
}

// ---------- localStorage ----------
export function czytajLS<T>(klucz: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(klucz) ?? "null") as T | null;
  } catch {
    return null;
  }
}
export function piszLS(klucz: string, wartosc: unknown): void {
  try {
    if (wartosc === null) localStorage.removeItem(klucz);
    else localStorage.setItem(klucz, JSON.stringify(wartosc));
  } catch {
    /* brak dostępu – działa do zamknięcia karty */
  }
}

// ---------- scalanie (czysta logika) ----------
/** JSON z kluczami w stałej kolejności, żeby ta sama treść dawała ten sam skrót na każdym urządzeniu. */
function stalyJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map((x) => stalyJson(x ?? null)).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stalyJson(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v) ?? "null";
}
/** Krótki skrót treści (53 bity, bez zastosowań w bezpieczeństwie). */
export function skrot(v: unknown): string {
  const s = stalyJson(v);
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${s.length}-${(4294967296 * (2097151 & b) + (a >>> 0)).toString(36)}`;
}

export interface Wynik {
  pozycje: Record<string, Wpis>;
  /** Klucze, które trzeba zmienić na tym urządzeniu. */
  lokalnie: string[];
  /** Czy chmura potrzebuje zapisu. */
  wyslij: boolean;
  /** Klucze do rozstrzygnięcia przez użytkownika (tylko pierwsze połączenie). */
  konflikt: string[];
}

/**
 * Scala dane urządzenia z chmurą. `slady` = null oznacza pierwsze połączenie tego urządzenia:
 * nie wiadomo wtedy, która wersja jest nowsza, więc różnice trafiają do `konflikt`, chyba że podano `decyzja`.
 * `teraz` to czas nadawany zmianom z tego urządzenia.
 */
export function scal(
  lokalne: Pozycje,
  chmura: Record<string, Wpis>,
  slady: Record<string, Slad> | null,
  teraz: number,
  decyzja?: Decyzja,
  bezPytania: string[] = []
): Wynik {
  const w: Wynik = { pozycje: {}, lokalnie: [], wyslij: false, konflikt: [] };
  // Zegary urządzeń mogą się różnić o minuty: nowa zmiana musi być późniejsza niż to, co już widzieliśmy.
  const poTym = (t: number) => Math.max(teraz, t + 1);
  for (const k of new Set([...Object.keys(chmura), ...Object.keys(lokalne), ...Object.keys(slady ?? {})])) {
    const r = chmura[k] as Wpis | undefined;
    const slad = slady?.[k];
    const jest = lokalne[k] !== undefined;
    const h = jest ? skrot(lokalne[k]) : null;

    let l: Wpis | undefined;
    if (slad) l = h === slad.h ? { t: slad.t, v: lokalne[k] } : { t: poTym(slad.t), v: lokalne[k] };
    else if (jest) l = { t: teraz, v: lokalne[k] };

    if (!l) {
      if (!r) continue;
      w.pozycje[k] = r;
      if (r.v !== undefined) w.lokalnie.push(k);
      continue;
    }
    if (!r) {
      w.pozycje[k] = l;
      w.wyslij = true;
      continue;
    }
    const taSama = l.v === undefined || r.v === undefined ? l.v === r.v : h === skrot(r.v);
    if (taSama) {
      w.pozycje[k] = r;
      continue;
    }
    if (!slad && r.v !== undefined) {
      const wybor = bezPytania.includes(k) ? "chmura" : decyzja;
      if (!wybor) {
        w.konflikt.push(k);
        w.pozycje[k] = r;
        continue;
      }
      l.t = wybor === "chmura" ? -1 : poTym(r.t);
    }
    if (r.t >= l.t) {
      w.pozycje[k] = r;
      w.lokalnie.push(k);
    } else {
      w.pozycje[k] = l;
      w.wyslij = true;
    }
  }
  return w;
}

// ---------- GitHub ----------
class Repo implements Magazyn {
  constructor(private c: Polaczenie) {}

  /** Ścieżka pusta = samo repo; ukośnik na końcu adresu daje w GitHub API błąd 404. */
  private async gh(sciezka: string, init: RequestInit = {}): Promise<Response> {
    return fetch(`https://api.github.com/repos/${this.c.owner}/${this.c.repo}${sciezka ? `/${sciezka}` : ""}`, {
      ...init,
      cache: "no-store", // inaczej przeglądarka przez minutę oddaje stary stan
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${this.c.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(init.headers ?? {})
      }
    });
  }

  private async musi(res: Response): Promise<Response> {
    if (res.ok) return res;
    const powod: Record<number, string> = {
      401: "token jest nieprawidłowy albo wygasł – wygeneruj nowy i wklej go tutaj",
      403: "token nie ma prawa zapisu – ustaw w nim Contents: Read and write",
      404: "brak repozytorium albo token nie ma do niego dostępu – sprawdź właściciela, nazwę repo i wybór repo w tokenie"
    };
    throw new Error(powod[res.status] ?? `GitHub odpowiedział kodem ${res.status}`);
  }

  /** Tworzy pustą gałąź na zaszyfrowane pliki (bez historii programu), jeśli jej nie ma. */
  async przygotuj(): Promise<void> {
    const jest = await this.gh(`git/ref/heads/${this.c.branch}`);
    if (jest.ok) return;
    if (jest.status !== 404) await this.musi(jest);
    await this.musi(await this.gh(""));
    const post = async (s: string, dane: unknown) => (await this.musi(await this.gh(s, { method: "POST", body: JSON.stringify(dane) }))).json();
    const content = "Zaszyfrowane dane użytkownika (synchronizacja między urządzeniami). Nie edytuj ręcznie.\n";
    const drzewo = await post("git/trees", { tree: [{ path: "README.md", mode: "100644", type: "blob", content }] });
    const commit = await post("git/commits", { message: "Start synchronizacji", tree: drzewo.sha, parents: [] });
    const res = await this.gh("git/refs", { method: "POST", body: JSON.stringify({ ref: `refs/heads/${this.c.branch}`, sha: commit.sha }) });
    if (!res.ok && res.status !== 422) await this.musi(res); // 422: drugie urządzenie zdążyło ją utworzyć
  }

  async pobierz(plik: string, klucz: CryptoKey): Promise<{ dok: Dokument | null; sha?: string }> {
    const res = await this.gh(`contents/${plik}?ref=${encodeURIComponent(this.c.branch)}`);
    if (res.status === 404) return { dok: null };
    const b = await (await this.musi(res)).json();
    // Plik ponad 1 MB przychodzi bez treści – trzeba go pobrać osobno.
    const bajty =
      b.encoding === "base64"
        ? zB64(b.content)
        : new Uint8Array(await (await this.musi(await this.gh(`git/blobs/${b.sha}`, { headers: { Accept: "application/vnd.github.raw+json" } }))).arrayBuffer());
    try {
      return { dok: (await odszyfruj(klucz, bajty)) as Dokument, sha: b.sha };
    } catch {
      throw new Error("nie da się odszyfrować zapisu – na drugim urządzeniu użyto innego hasła");
    }
  }

  async wyslij(plik: string, klucz: CryptoKey, dok: Dokument, sha?: string): Promise<boolean> {
    const content = doB64(await zaszyfruj(klucz, dok));
    const res = await this.gh(`contents/${plik}`, {
      method: "PUT",
      body: JSON.stringify({ message: `Synchronizacja: ${plik}`, branch: this.c.branch, content, ...(sha ? { sha } : {}) })
    });
    if (res.status === 409 || res.status === 422) return false;
    await this.musi(res);
    return true;
  }
}

// ---------- silnik ----------
const PO_ZMIANIE_MS = 5000;
const PO_POWROCIE_MS = 30_000;

export class Synchronizacja {
  protected stan: StanSynchronizacji = { gotowe: false, odblokowane: false, polaczone: false, trwa: false, tekst: "", blad: false, konflikt: null };
  private sluchacze = new Set<(s: StanSynchronizacji) => void>();
  protected klucz: CryptoKey | null = null;
  private jeszczeRaz = false;
  private zegar: ReturnType<typeof setTimeout> | undefined;
  private ostatnio = 0;
  private lsSlady: string;
  private lsZapis: string;

  constructor(protected program: Program) {
    this.lsSlady = `sync:${program.id}`;
    this.lsZapis = `sync:${program.id}:zapis`;
  }

  /** Zgodne ze sklepem Svelte: w komponencie `$sync`. */
  subscribe = (fn: (s: StanSynchronizacji) => void): (() => void) => {
    this.sluchacze.add(fn);
    fn(this.stan);
    return () => this.sluchacze.delete(fn);
  };
  protected ustaw(zmiana: Partial<StanSynchronizacji>): void {
    this.stan = { ...this.stan, ...zmiana };
    for (const fn of this.sluchacze) fn(this.stan);
  }

  polaczenie(): Polaczenie | null {
    const c = czytajLS<Polaczenie>(LS_POLACZENIE);
    return c?.token ? { ...DOMYSLNE, ...c } : null;
  }

  /** Gdzie zapisywać; null = to urządzenie nie jest połączone. */
  protected magazyn(): Magazyn | null {
    const c = this.polaczenie();
    return c && new Repo(c);
  }

  protected async wczytajKlucz(): Promise<void> {
    const k = await wczytajKlucz().catch(() => null);
    this.klucz = k && (await hasloPasuje(k)) ? k : null;
  }

  /** Wywołaj raz, gdy program wczytał swoje dane. */
  async start(): Promise<void> {
    await this.wczytajKlucz();
    this.ustaw({ gotowe: true, odblokowane: Boolean(this.klucz), polaczone: Boolean(this.magazyn()) });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        if (Date.now() - this.ostatnio > PO_POWROCIE_MS) void this.teraz();
      } else if (this.zegar) void this.teraz(); // wyjście z aplikacji: nie czekaj z wysłaniem zmian
    });
    addEventListener("online", () => void this.teraz());
    await this.teraz();
  }

  /** Program zapisał zmianę na urządzeniu – wyślij ją za chwilę. */
  zmiana(): void {
    piszLS(this.lsZapis, Date.now());
    if (!this.klucz || !this.stan.polaczone) return;
    clearTimeout(this.zegar);
    this.zegar = setTimeout(() => void this.teraz(), PO_ZMIANIE_MS);
  }

  async odblokuj(haslo: string): Promise<boolean> {
    const k = await kluczZHasla(haslo);
    if (!(await hasloPasuje(k))) return false;
    this.klucz = k;
    await zapiszKlucz(k).catch(() => undefined);
    this.ustaw({ odblokowane: true });
    await this.teraz();
    return true;
  }

  async polacz(c: Polaczenie): Promise<void> {
    piszLS(LS_POLACZENIE, c);
    this.ustaw({ polaczone: true });
    await this.teraz();
  }

  /** Czeka na koniec trwającej synchronizacji i zapomina, co to urządzenie już widziało. */
  protected async odNowa(): Promise<void> {
    clearTimeout(this.zegar);
    this.zegar = undefined;
    while (this.stan.trwa) await new Promise((ok) => setTimeout(ok, 100));
    this.klucz = null;
    piszLS(this.lsSlady, null);
    piszLS(this.lsZapis, null);
  }

  /** Usuwa z urządzenia hasło i token (dotyczy też pozostałych programów); dane zostają. */
  async rozlacz(): Promise<void> {
    await this.odNowa();
    piszLS(LS_POLACZENIE, null);
    await zapiszKlucz(null).catch(() => undefined);
    this.ustaw({ odblokowane: false, polaczone: false, tekst: "", blad: false, konflikt: null });
  }

  async teraz(decyzja?: Decyzja): Promise<void> {
    clearTimeout(this.zegar);
    this.zegar = undefined;
    const m = this.magazyn();
    if (!m || !this.klucz) return;
    if (this.stan.konflikt && !decyzja) return;
    if (!navigator.onLine) return this.ustaw({ tekst: "Brak internetu – zmiany czekają na tym urządzeniu.", blad: false });
    if (this.stan.trwa) {
      this.jeszczeRaz = true;
      return;
    }
    this.ustaw({ trwa: true, tekst: "Synchronizacja…", blad: false });
    try {
      const konflikt = await this.przebieg(m, this.klucz, decyzja);
      this.ostatnio = Date.now();
      this.ustaw(
        konflikt.length
          ? { konflikt, tekst: "Wybierz, którą wersję zachować." }
          : { konflikt: null, tekst: `Zsynchronizowano o ${new Date().toLocaleTimeString("pl-PL")}.` }
      );
    } catch (e) {
      // TypeError z fetch: serwer nie odpowiedział (treść zależy od przeglądarki).
      this.ustaw({ blad: true, tekst: `Błąd: ${e instanceof TypeError ? "nie ma połączenia z serwerem" : (e as Error).message}.` });
    } finally {
      this.ustaw({ trwa: false });
      if (this.jeszczeRaz) {
        this.jeszczeRaz = false;
        this.zmiana();
      }
    }
  }

  private async przebieg(magazyn: Magazyn, klucz: CryptoKey, decyzja?: Decyzja): Promise<string[]> {
    const plik = `${this.program.id}.bin`;
    await magazyn.przygotuj();
    for (let proba = 0; proba < 3; proba++) {
      const { dok, sha } = await magazyn.pobierz(plik, klucz);
      // Od odczytu danych programu do ich zapisu nie ma await – zmiana użytkownika nie może wejść w środek.
      const lokalne = this.program.czytaj();
      const slady = czytajLS<Record<string, Slad>>(this.lsSlady);
      // Zmiana sprzed dni zrobiona bez internetu nie może udawać nowszej od późniejszej z innego urządzenia.
      const czas = (slady && czytajLS<number>(this.lsZapis)) || Date.now();
      const w = scal(lokalne, dok?.pozycje ?? {}, slady, czas, decyzja, this.program.bezPytania);
      if (w.konflikt.length) return w.konflikt.map((k) => this.program.nazwa(k, lokalne[k]));
      if (w.lokalnie.length) {
        const nowe: Pozycje = {};
        for (const [k, p] of Object.entries(w.pozycje)) if (p.v !== undefined) nowe[k] = p.v;
        this.program.zapisz(nowe, w.lokalnie);
      }
      // Skrót liczony z tego, co program naprawdę zapisał (mógł uzupełnić pola) – to nie jest zmiana użytkownika.
      const po = this.program.czytaj();
      const noweSlady: Record<string, Slad> = {};
      for (const [k, p] of Object.entries(w.pozycje)) noweSlady[k] = { t: p.t, h: po[k] === undefined ? null : skrot(po[k]) };
      piszLS(this.lsSlady, noweSlady);
      if (!w.wyslij || (await magazyn.wyslij(plik, klucz, { wersja: 1, pozycje: w.pozycje }, sha))) return [];
    }
    throw new Error("drugie urządzenie zapisuje w tej samej chwili – spróbuj ponownie");
  }
}
