/**
 * Synchronizacja programu: lista postaci (kazda osobno) i globalne ustawienia.
 */

import { loadPostacie, postacName, savePostacie, type Postacie } from "./postacie";
import { loadSettings, type AppSettings, type AutosaveSnapshot } from "./storage";
import { store } from "./store.svelte";
import { SynchronizacjaKarty } from "./kod";
import type { Pozycje, Program } from "./synchronizacja";

const PREFIX = "postac:";

export const program: Program = {
  id: "karta-postaci",
  czytaj() {
    const p: Pozycje = {};
    for (const [id, s] of Object.entries(loadPostacie())) p[PREFIX + id] = s;
    const s = loadSettings();
    if (Object.keys(s).length) p.ustawienia = s;
    return p;
  },
  zapisz(p, zmienione) {
    const list: Postacie = {};
    for (const [k, v] of Object.entries(p)) if (k.startsWith(PREFIX)) list[k.slice(PREFIX.length)] = v as AutosaveSnapshot;
    savePostacie(list);
    store.wczytajZChmury(
      zmienione.filter((k) => k.startsWith(PREFIX)).map((k) => k.slice(PREFIX.length)),
      zmienione.includes("ustawienia") ? ((p.ustawienia as AppSettings | undefined) ?? {}) : null
    );
  },
  nazwa: (k, v) => (k === "ustawienia" ? "Ustawienia programu" : `Postać: ${postacName(k.slice(PREFIX.length), v as AutosaveSnapshot)}`),
  bezPytania: ["ustawienia"]
};

export const sync = new SynchronizacjaKarty(program);
store.poZapisie = () => sync.zmiana();
