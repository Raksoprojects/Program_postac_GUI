/**
 * Synchronizacja na udawanym GitHubie: dwa urzadzenia, konflikty, usuwanie i bledy.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { kluczZHasla, scal, skrot, Synchronizacja, type Pozycje, type StanSynchronizacji } from "../synchronizacja";

class FakeGitHub {
  galaz = "";
  plik: { sha: string; content: string } | null = null;
  n = 0;
  zapisy = 0;
  /** Powyzej 1 MB GitHub nie podaje tresci w tej odpowiedzi. */
  duzy = false;
  przedZapisem: (() => Promise<void>) | null = null;

  fetch = async (url: string, init: RequestInit = {}): Promise<Response> => {
    const json = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });
    if ((init.headers as Record<string, string>).Authorization !== "Bearer dobry") return json(401);
    const s = url.replace("https://api.github.com/repos/Raksoprojects/Kompedium_zasad_WFRP", "");
    const body = init.body ? JSON.parse(init.body as string) : {};
    if (s === "") return json(200);
    if (s === "/git/ref/heads/userdata") return json(this.galaz ? 200 : 404);
    if (s === "/git/trees") return json(201, { sha: "drzewo" });
    if (s === "/git/commits") return json(201, { sha: "commit" });
    if (s === "/git/refs") {
      this.galaz = body.sha;
      return json(201);
    }
    if (s.startsWith("/git/blobs/")) return new Response(Uint8Array.from(atob(this.plik!.content), (c) => c.charCodeAt(0)));
    if (s.startsWith("/contents/test.bin")) {
      if ((init.method ?? "GET") === "GET") {
        if (!this.plik) return json(404);
        return json(200, this.duzy ? { sha: this.plik.sha, encoding: "none", content: "" } : { ...this.plik, encoding: "base64" });
      }
      const hak = this.przedZapisem;
      this.przedZapisem = null;
      await hak?.();
      if (this.plik?.sha !== body.sha) return json(409);
      this.plik = { sha: `s${++this.n}`, content: body.content };
      this.zapisy++;
      return json(200);
    }
    return json(404); // takze adres z ukosnikiem na koncu, jak w prawdziwym API
  };
}

let hub: FakeGitHub;
let klucz: CryptoKey;

/** Urzadzenie z wlasnym localStorage; dane to zwykly obiekt. */
class Urzadzenie {
  ls = new Map<string, string>();
  dane: Pozycje;
  sync: Synchronizacja;
  stan!: StanSynchronizacji;
  constructor(dane: Pozycje, token = "dobry", k = klucz) {
    this.dane = dane;
    this.ls.set("kompendium.sync", JSON.stringify({ token }));
    this.sync = new Synchronizacja({
      id: "test",
      czytaj: () => structuredClone(this.dane),
      zapisz: (p) => (this.dane = structuredClone(p)),
      nazwa: (x) => x,
      bezPytania: ["ustawienia"]
    });
    (this.sync as unknown as { klucz: CryptoKey }).klucz = k;
    this.sync.subscribe((s) => (this.stan = s));
  }
  /** Od teraz kod dziala "na tym urzadzeniu". */
  aktywuj() {
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => this.ls.get(k) ?? null,
      setItem: (k: string, v: string) => void this.ls.set(k, v),
      removeItem: (k: string) => void this.ls.delete(k)
    });
  }
  zmien(dane: Pozycje) {
    this.aktywuj();
    this.dane = dane;
    this.sync.zmiana();
  }
  async teraz(d?: "chmura" | "urzadzenie") {
    this.aktywuj();
    await this.sync.teraz(d);
    return this.stan;
  }
}

beforeEach(async () => {
  hub = new FakeGitHub();
  klucz ??= await kluczZHasla("haslo", undefined, 1000);
  vi.stubGlobal("fetch", hub.fetch);
  vi.stubGlobal("navigator", { onLine: true });
  vi.useFakeTimers({ toFake: ["Date"], now: 1_000_000 });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const minelo = () => vi.setSystemTime(Date.now() + 60_000);

describe("synchronizacja dwoch urzadzen", () => {
  it("pierwsze polaczenie laczy dane obu urzadzen", async () => {
    const pc = new Urzadzenie({ a: { v: 1 } });
    const tel = new Urzadzenie({ b: { v: 2 } });
    expect((await pc.teraz()).blad).toBe(false);
    await tel.teraz();
    await pc.teraz();
    expect(pc.dane).toEqual({ a: { v: 1 }, b: { v: 2 } });
    expect(tel.dane).toEqual(pc.dane);
    const zapisy = hub.zapisy;
    await pc.teraz();
    await tel.teraz();
    expect(hub.zapisy).toBe(zapisy); // bez zmian nie ma nowych zapisow
  });

  it("nowsza zmiana wygrywa, a usuniecie sie przenosi", async () => {
    const pc = new Urzadzenie({ a: { v: 1 }, b: { v: 1 } });
    const tel = new Urzadzenie({});
    await pc.teraz();
    await tel.teraz();
    minelo();
    pc.dane.a = { v: "pc" };
    await pc.teraz();
    minelo();
    await tel.teraz();
    tel.dane.a = { v: "telefon" };
    delete tel.dane.b;
    await tel.teraz();
    await pc.teraz();
    expect(pc.dane).toEqual({ a: { v: "telefon" } });
  });

  it("zmiana na opoznionym zegarze tez wygrywa z tym, co urzadzenie juz widzialo", async () => {
    const pc = new Urzadzenie({ a: { v: 1 } });
    await pc.teraz();
    const tel = new Urzadzenie({});
    await tel.teraz();
    vi.setSystemTime(10); // zegar telefonu daleko w tyle
    tel.dane.a = { v: 2 };
    await tel.teraz();
    await pc.teraz();
    expect(pc.dane.a).toEqual({ v: 2 });
  });

  it("starsza zmiana bez internetu nie nadpisuje pozniejszej z drugiego urzadzenia", async () => {
    const pc = new Urzadzenie({ a: 1, b: 1 });
    const tel = new Urzadzenie({});
    await pc.teraz();
    await tel.teraz();
    minelo();
    pc.zmien({ a: "pc, poniedzialek", b: "pc" }); // bez internetu
    minelo();
    tel.zmien({ a: "telefon, wtorek", b: 1 });
    await tel.teraz();
    minelo();
    await pc.teraz();
    await tel.teraz();
    expect(pc.dane).toEqual({ a: "telefon, wtorek", b: "pc" });
    expect(tel.dane).toEqual(pc.dane);
  });

  it("rozna tresc przy pierwszym polaczeniu czeka na decyzje, ustawienia nie", async () => {
    await new Urzadzenie({ a: { v: "pc" }, ustawienia: 1 }).teraz();
    const tel = new Urzadzenie({ a: { v: "tel" }, ustawienia: 2 });
    expect((await tel.teraz()).konflikt).toEqual(["a"]);
    expect(tel.dane.a).toEqual({ v: "tel" });
    await tel.teraz("urzadzenie");
    expect(tel.dane).toEqual({ a: { v: "tel" }, ustawienia: 1 });
    const tel2 = new Urzadzenie({ a: { v: "inne" } });
    await tel2.teraz();
    await tel2.teraz("chmura");
    expect(tel2.dane.a).toEqual({ v: "tel" });
  });

  it("zapis innego urzadzenia w tej samej chwili nie ginie", async () => {
    const pc = new Urzadzenie({ a: 1 });
    const tel = new Urzadzenie({ b: 2 });
    hub.przedZapisem = async () => {
      await tel.teraz();
      pc.aktywuj();
    };
    await pc.teraz();
    expect(pc.dane).toEqual({ a: 1, b: 2 });
    await tel.teraz();
    expect(tel.dane).toEqual({ a: 1, b: 2 });
  });

  it("program moze uzupelnic pola bez wywolania nowego zapisu", async () => {
    await new Urzadzenie({ a: { v: 1 } }).teraz();
    const tel = new Urzadzenie({});
    const zapisz = (p: Pozycje) => (tel.dane = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, { ...(v as object), pole: 0 }])));
    (tel.sync as unknown as { program: { zapisz: typeof zapisz } }).program.zapisz = zapisz;
    await tel.teraz();
    const zapisy = hub.zapisy;
    await tel.teraz();
    expect(hub.zapisy).toBe(zapisy);
  });

  it("plik ponad 1 MB pobiera osobno", async () => {
    await new Urzadzenie({ a: "x".repeat(1000) }).teraz();
    hub.duzy = true;
    const tel = new Urzadzenie({});
    await tel.teraz();
    expect(tel.dane.a).toHaveLength(1000);
  });

  it("mowi, co jest nie tak", async () => {
    expect((await new Urzadzenie({ a: 1 }, "zly").teraz()).tekst).toContain("token jest nieprawidłowy");
    await new Urzadzenie({ a: 1 }).teraz();
    const inne = new Urzadzenie({}, "dobry", await kluczZHasla("inne", undefined, 1000));
    expect((await inne.teraz()).tekst).toContain("innego hasła");
    expect(inne.dane).toEqual({});
  });
});

describe("scalanie", () => {
  it("skrot nie zalezy od kolejnosci pol i pomija puste", () => {
    expect(skrot({ a: 1, b: [1, { c: 2, d: undefined }] })).toBe(skrot({ b: [1, { c: 2 }], a: 1 }));
    expect(skrot({ a: 1 })).not.toBe(skrot({ a: 2 }));
  });
  it("brak pozycji bez sladu to nie usuniecie", () => {
    const w = scal({}, { a: { t: 5, v: 1 } }, {}, 10);
    expect(w.lokalnie).toEqual(["a"]);
    expect(w.wyslij).toBe(false);
  });
});
