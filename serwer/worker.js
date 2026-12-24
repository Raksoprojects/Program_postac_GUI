// @ts-nocheck
/**
 * Serwer synchronizacji postaci graczy: Cloudflare Worker z baza D1 podpieta jako "DB".
 * Instrukcja uruchomienia: README.md w tym folderze.
 *
 * Serwer trzyma tylko zaszyfrowane pliki. Adres pliku i klucz szyfrujacy program wylicza
 * z kodu gracza, a sam kod nigdy tu nie trafia.
 *
 *   GET /v1/<id>                  -> { rev, dane } albo 404
 *   PUT /v1/<id> { rev, dane }    -> { rev } albo 409, gdy ktos zapisal w miedzyczasie (rev 0 = nowy plik)
 */

const STRONA = "https://raksoprojects.github.io";
const LOKALNIE = /^http:\/\/localhost(:\d+)?$/;
/** Postac to kilkanascie kB; limit chroni darmowe konto przed zapelnieniem. */
const MAX_ZNAKOW = 1_000_000;

let tabelaGotowa = false;

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") ?? "";
    const naglowki = {
      "Access-Control-Allow-Origin": origin === STRONA || LOKALNIE.test(origin) ? origin : STRONA,
      "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
      "Cache-Control": "no-store"
    };
    const odp = (status, tresc) => Response.json(tresc, { status, headers: naglowki });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: naglowki });

    const sciezka = new URL(request.url).pathname;
    if (sciezka === "/") return odp(200, { ok: Boolean(env.DB), info: env.DB ? "Serwer działa." : "Brak bazy: dodaj powiązanie D1 o nazwie DB." });
    const id = sciezka.match(/^\/v1\/([0-9a-f]{64})$/)?.[1];
    if (!id) return odp(404, { blad: "zły adres" });

    try {
      if (!tabelaGotowa) {
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS pliki (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, dane TEXT NOT NULL, czas INTEGER NOT NULL)").run();
        tabelaGotowa = true;
      }
      if (request.method === "GET") {
        const w = await env.DB.prepare("SELECT rev, dane FROM pliki WHERE id = ?").bind(id).first();
        return w ? odp(200, w) : odp(404, { blad: "nie ma takiego pliku" });
      }
      if (request.method === "PUT") {
        const tekst = await request.text();
        if (tekst.length > MAX_ZNAKOW) return odp(413, { blad: "plik jest za duży" });
        let b;
        try {
          b = JSON.parse(tekst);
        } catch {
          b = null;
        }
        if (!Number.isInteger(b?.rev) || b.rev < 0 || typeof b.dane !== "string" || !b.dane) return odp(400, { blad: "złe dane" });
        const zapytanie = b.rev
          ? env.DB.prepare("UPDATE pliki SET rev = rev + 1, dane = ?, czas = ? WHERE id = ? AND rev = ?").bind(b.dane, Date.now(), id, b.rev)
          : env.DB.prepare("INSERT INTO pliki (id, rev, dane, czas) VALUES (?, 1, ?, ?) ON CONFLICT (id) DO NOTHING").bind(id, b.dane, Date.now());
        const { meta } = await zapytanie.run();
        return meta.changes ? odp(200, { rev: b.rev + 1 }) : odp(409, { blad: "jest już nowsza wersja" });
      }
      return odp(405, { blad: "zła metoda" });
    } catch (e) {
      console.error(e);
      return odp(500, { blad: "błąd bazy" });
    }
  }
};
