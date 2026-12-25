/**
 * Kod gracza: synchronizacja postaci bez konta. Program losuje kod, a z niego wylicza
 * adres pliku na serwerze i klucz szyfrujacy. Serwer (serwer/worker.js) widzi tylko adres
 * i zaszyfrowana tresc. Kod lezy w localStorage, zeby dalo sie go pokazac na drugim urzadzeniu.
 */

import {
  czytajLS,
  doB64,
  odszyfruj,
  piszLS,
  Synchronizacja,
  zaszyfruj,
  zB64,
  type Dokument,
  type Magazyn
} from "./synchronizacja";

/** Adres Workera Cloudflare, bez ukosnika na koncu. Pusty = kody sa wylaczone i gracze ich nie widza. */
export const SERWER: string = import.meta.env?.VITE_SERWER_KODOW ?? "https://warhammer.warhammer-fantasy.workers.dev";

const LS_KOD = "wfrp4e:kod";
/** Bez I, L, O, U: nie myla sie przy przepisywaniu. */
const ZNAKI = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const DLUGOSC = 24; // 120 losowych bitow

export function losujKod(): string {
  return [...crypto.getRandomValues(new Uint8Array(DLUGOSC))].map((b) => ZNAKI[b & 31]).join("");
}
/** Kod w grupach po cztery znaki. */
export const ladnyKod = (kod: string): string => kod.match(/.{1,4}/g)?.join("-") ?? "";
/** Czyta kod wpisany recznie albo wklejony caly link; "" = to nie jest kod. */
export function odczytajKod(tekst: string): string {
  const kod = (tekst.match(/#kod=([^&\s]*)/)?.[1] ?? tekst)
    .toUpperCase()
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1")
    .replace(/[^0-9A-Z]/g, "");
  return kod.length === DLUGOSC && [...kod].every((z) => ZNAKI.includes(z)) ? kod : "";
}
/** Link do QR. Czesc po # nie jest wysylana do zadnego serwera. */
export const linkZKodem = (kod: string, strona = location.href): string => `${strona.split(/[?#]/)[0]}#kod=${ladnyKod(kod)}`;

export async function kluczeZKodu(kod: string): Promise<{ id: string; klucz: CryptoKey }> {
  // Kod jest losowy i dlugi, wiec wystarcza HKDF (bez spowalniania jak przy hasle).
  const baza = await crypto.subtle.importKey("raw", new TextEncoder().encode(kod), "HKDF", false, ["deriveBits", "deriveKey"]);
  const p = (info: string) => ({ name: "HKDF", hash: "SHA-256", salt: new TextEncoder().encode("wfrp4e-karta-postaci"), info: new TextEncoder().encode(info) });
  const id = new Uint8Array(await crypto.subtle.deriveBits(p("adres"), baza, 256));
  const klucz = await crypto.subtle.deriveKey(p("klucz"), baza, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return { id: [...id].map((b) => b.toString(16).padStart(2, "0")).join(""), klucz };
}

class SerwerKodow implements Magazyn {
  constructor(
    private adres: string,
    private id: string
  ) {}

  private async zapytaj(init: RequestInit = {}): Promise<Response> {
    const res = await fetch(`${this.adres}/v1/${this.id}`, { ...init, cache: "no-store" });
    if (res.ok || res.status === 404 || res.status === 409) return res;
    const powod: Record<number, string> = {
      413: "lista postaci jest za duża – usuń z niej zbędne",
      429: "serwer ma chwilowo za dużo zapytań – spróbuj za kilka minut"
    };
    throw new Error(powod[res.status] ?? `serwer kodów nie działa (kod ${res.status}) – postacie są bezpieczne na tym urządzeniu, spróbuj później`);
  }

  async przygotuj(): Promise<void> {}

  async pobierz(_plik: string, klucz: CryptoKey): Promise<{ dok: Dokument | null; sha?: string }> {
    const res = await this.zapytaj();
    if (res.status === 404) return { dok: null };
    const b = (await res.json()) as { rev: number; dane: string };
    return { dok: (await odszyfruj(klucz, zB64(b.dane))) as Dokument, sha: String(b.rev) };
  }

  async wyslij(_plik: string, klucz: CryptoKey, dok: Dokument, sha?: string): Promise<boolean> {
    const body = JSON.stringify({ rev: Number(sha ?? 0), dane: doB64(await zaszyfruj(klucz, dok)) });
    const res = await this.zapytaj({ method: "PUT", headers: { "Content-Type": "application/json" }, body });
    return res.ok;
  }
}

/** Synchronizacja karty: kodem gracza, a bez kodu – kontem GitHub mistrza gry. */
export class SynchronizacjaKarty extends Synchronizacja {
  private serwer: SerwerKodow | null = null;
  /** Adres serwera; w testach podmieniany. */
  adres = SERWER;

  /** Kod tego urzadzenia albo "". */
  kod(): string {
    return this.adres ? (czytajLS<string>(LS_KOD) ?? "") : "";
  }

  protected override magazyn(): Magazyn | null {
    return this.serwer ?? super.magazyn();
  }

  protected override async wczytajKlucz(): Promise<void> {
    const kod = this.kod();
    this.serwer = null;
    if (!kod) return super.wczytajKlucz();
    const { id, klucz } = await kluczeZKodu(kod);
    this.serwer = new SerwerKodow(this.adres, id);
    this.klucz = klucz;
  }

  private async przelacz(kod: string | null): Promise<void> {
    await this.odNowa();
    piszLS(LS_KOD, kod);
    await this.wczytajKlucz();
    this.ustaw({ odblokowane: Boolean(this.klucz), polaczone: Boolean(this.magazyn()), tekst: "", blad: false, konflikt: null });
    await this.teraz();
  }

  /** Nowy kod dla postaci z tego urzadzenia. Rzuca blad, gdy serwer nie przyjal pliku. */
  async utworzKod(): Promise<void> {
    const kod = losujKod();
    const { id, klucz } = await kluczeZKodu(kod);
    if (!(await new SerwerKodow(this.adres, id).wyslij("", klucz, { wersja: 1, pozycje: {} }))) throw new Error("nie udało się utworzyć kodu – spróbuj ponownie");
    await this.przelacz(kod);
  }

  /** Laczy urzadzenie z istniejacym kodem. Rzuca blad, gdy kodu nie ma na serwerze (np. literowka). */
  async uzyjKodu(kod: string): Promise<void> {
    const { id, klucz } = await kluczeZKodu(kod);
    const { dok } = await new SerwerKodow(this.adres, id).pobierz("", klucz);
    if (!dok) throw new Error("nie ma takiego kodu – sprawdź, czy przepisany jest dokładnie");
    await this.przelacz(kod);
  }

  /** Zapomina kod na tym urzadzeniu; postacie zostaja tu i na serwerze. */
  odlaczKod(): Promise<void> {
    return this.przelacz(null);
  }
}
