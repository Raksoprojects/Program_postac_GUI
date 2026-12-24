/**
 * Kod gracza na prawdziwym kodzie serwera (serwer/worker.js) i atrapie bazy D1.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../../serwer/worker.js";
import { kluczeZKodu, ladnyKod, linkZKodem, losujKod, odczytajKod, SynchronizacjaKarty } from "../kod";
import type { Pozycje, StanSynchronizacji } from "../synchronizacja";

interface Wiersz {
  rev: number;
  dane: string;
}
let baza: Map<string, Wiersz>;
const DB = {
  prepare: (sql: string) => ({
    p: [] as unknown[],
    bind(...p: unknown[]) {
      this.p = p;
      return this;
    },
    async first() {
      return baza.get(this.p[0] as string) ?? null;
    },
    async run() {
      let changes = 0;
      if (sql.startsWith("INSERT") && !baza.has(this.p[0] as string)) {
        baza.set(this.p[0] as string, { rev: 1, dane: this.p[1] as string });
        changes = 1;
      } else if (sql.startsWith("UPDATE")) {
        const w = baza.get(this.p[2] as string);
        if (w && w.rev === this.p[3]) {
          baza.set(this.p[2] as string, { rev: w.rev + 1, dane: this.p[0] as string });
          changes = 1;
        }
      }
      return { meta: { changes } };
    }
  })
};
const serwer = (url: string, init?: RequestInit) => worker.fetch(new Request(url, init), { DB }) as Promise<Response>;

class Urzadzenie {
  ls = new Map<string, string>();
  sync: SynchronizacjaKarty;
  stan!: StanSynchronizacji;
  constructor(public dane: Pozycje) {
    this.sync = new SynchronizacjaKarty({
      id: "test",
      czytaj: () => structuredClone(this.dane),
      zapisz: (p) => (this.dane = structuredClone(p)),
      nazwa: (k) => k
    });
    this.sync.adres = "http://localhost";
    this.sync.subscribe((s) => (this.stan = s));
  }
  aktywuj(): SynchronizacjaKarty {
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => this.ls.get(k) ?? null,
      setItem: (k: string, v: string) => void this.ls.set(k, v),
      removeItem: (k: string) => void this.ls.delete(k)
    });
    return this.sync;
  }
}

beforeEach(() => {
  baza = new Map();
  vi.stubGlobal("fetch", serwer);
  vi.stubGlobal("navigator", { onLine: true });
});
afterEach(() => vi.unstubAllGlobals());

describe("kod gracza", () => {
  it("czyta kod z linku, z malych liter i z pomylonych znakow", () => {
    const kod = losujKod();
    expect(kod).toHaveLength(24);
    expect(odczytajKod(ladnyKod(kod).toLowerCase())).toBe(kod);
    expect(odczytajKod(linkZKodem(kod, "https://x.pl/Karta/?a=1#stare"))).toBe(kod);
    expect(linkZKodem(kod, "https://x.pl/Karta/?a=1#stare")).toMatch(/^https:\/\/x\.pl\/Karta\/#kod=/);
    expect(odczytajKod("oil0-0000-0000-0000-0000-0000")).toBe("011000000000000000000000");
    expect(odczytajKod(ladnyKod(kod).slice(1))).toBe("");
  });

  it("laczy dwa urzadzenia jednego gracza i nie miesza graczy", async () => {
    const pc = new Urzadzenie({ a: { imie: "Gretchen" } });
    await pc.aktywuj().utworzKod();
    expect(pc.stan).toMatchObject({ polaczone: true, blad: false });
    const kod = pc.sync.kod();

    const tel = new Urzadzenie({ b: { imie: "Otto" } });
    await tel.aktywuj().uzyjKodu(kod);
    await pc.aktywuj().teraz();
    expect(tel.dane).toEqual({ a: { imie: "Gretchen" }, b: { imie: "Otto" } });
    expect(pc.dane).toEqual(tel.dane);

    const inny = new Urzadzenie({ c: { imie: "Obcy" } });
    await inny.aktywuj().utworzKod();
    await pc.aktywuj().teraz();
    expect(pc.dane).not.toHaveProperty("c");
    expect(inny.dane).toEqual({ c: { imie: "Obcy" } });
  });

  it("serwer nie widzi kodu ani tresci", async () => {
    const pc = new Urzadzenie({ a: { imie: "Gretchen" } });
    await pc.aktywuj().utworzKod();
    const [[id, w]] = [...baza];
    expect(id).toBe((await kluczeZKodu(pc.sync.kod())).id);
    expect(id).not.toContain(pc.sync.kod().toLowerCase());
    expect(atob(w.dane)).not.toContain("Gretchen");
  });

  it("literowka w kodzie nie tworzy nowego miejsca", async () => {
    const tel = new Urzadzenie({});
    await expect(tel.aktywuj().uzyjKodu(losujKod())).rejects.toThrow("nie ma takiego kodu");
    expect(tel.sync.kod()).toBe("");
    expect(baza.size).toBe(0);
  });

  it("odlaczenie zostawia postacie; mistrz gry wraca do GitHuba", async () => {
    const pc = new Urzadzenie({ a: 1 });
    await pc.aktywuj().utworzKod();
    await pc.sync.odlaczKod();
    expect(pc.sync.kod()).toBe("");
    expect(pc.stan.polaczone).toBe(false);
    expect(pc.dane).toEqual({ a: 1 });
    pc.ls.set("kompendium.sync", JSON.stringify({ token: "t" }));
    await pc.sync.utworzKod(); // kod dziala mimo tokenu GitHub i go nie rusza
    expect(baza.size).toBe(2);
    await pc.sync.odlaczKod();
    expect(pc.sync.polaczenie()?.token).toBe("t");
  });

  it("awaria serwera nie gubi zmian", async () => {
    const pc = new Urzadzenie({ a: 1 });
    await pc.aktywuj().utworzKod();
    pc.dane = { a: 2 };
    vi.stubGlobal("fetch", async () => new Response("", { status: 503 }));
    await pc.sync.teraz();
    expect(pc.stan.tekst).toContain("serwer kodów nie działa");
    vi.stubGlobal("fetch", serwer);
    await pc.sync.teraz();
    const tel = new Urzadzenie({});
    await tel.aktywuj().uzyjKodu(pc.ls.get("wfrp4e:kod")!.replace(/"/g, ""));
    expect(tel.dane).toEqual({ a: 2 });
  });
});

describe("serwer", () => {
  const id = "a".repeat(64);
  const put = (rev: unknown, dane: unknown = "x") => serwer(`http://s/v1/${id}`, { method: "PUT", body: JSON.stringify({ rev, dane }) });
  it("odrzuca nieaktualny zapis i zle dane", async () => {
    expect((await serwer(`http://s/v1/${id}`)).status).toBe(404);
    expect((await put(0)).status).toBe(200);
    expect((await put(0)).status).toBe(409);
    expect((await put(1)).status).toBe(200);
    expect((await put(1)).status).toBe(409);
    expect((await put("1")).status).toBe(400);
    expect((await put(2, "x".repeat(1_000_001))).status).toBe(413);
    expect((await serwer("http://s/v1/krotkie")).status).toBe(404);
  });
  it("wpuszcza tylko strone programu i localhost", async () => {
    const cors = async (Origin: string) => (await serwer("http://s/", { headers: { Origin } })).headers.get("Access-Control-Allow-Origin");
    expect(await cors("http://localhost:4300")).toBe("http://localhost:4300");
    expect(await cors("https://zla.strona")).toBe("https://raksoprojects.github.io");
  });
});
