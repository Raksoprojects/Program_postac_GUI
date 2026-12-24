/**
 * Lista postaci zapisanych na tym urzadzeniu (localStorage). Biezaca postac trafia na nia
 * sama przy kazdym zapisie; synchronizacja przenosi cala liste miedzy urzadzeniami.
 */

import type { AutosaveSnapshot } from "./storage";

const LIST_KEY = "wfrp4e:postacie";
const CURRENT_KEY = "wfrp4e:biezaca";
/** Kopia postaci sprzed wczytania pliku o tej samej nazwie (jedna na postac). */
const PREVIOUS = "~poprzednia";

export type Postacie = Record<string, AutosaveSnapshot>;

export interface PostacNaLiscie {
  id: string;
  name: string;
  career: string;
}

export function loadPostacie(): Postacie {
  try {
    const v = JSON.parse(localStorage.getItem(LIST_KEY) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

export function savePostacie(p: Postacie): void {
  try {
    localStorage.setItem(LIST_KEY, JSON.stringify(p));
  } catch (e) {
    console.warn("Zapis listy postaci nieudany:", e);
  }
}

export function loadCurrentId(): string {
  try {
    return localStorage.getItem(CURRENT_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveCurrentId(id: string): void {
  try {
    localStorage.setItem(CURRENT_KEY, id);
  } catch {
    /* brak localStorage */
  }
}

interface Naglowek {
  character_name?: string;
  current_career?: string;
}
const head = (s: AutosaveSnapshot | undefined): Naglowek => (s?.character ?? {}) as Naglowek;

export function postacName(id: string, s: AutosaveSnapshot | undefined): string {
  const name = head(s).character_name || "Bez nazwy";
  return id.endsWith(PREVIOUS) ? `${name} (poprzednia wersja)` : name;
}

export function listPostacie(p: Postacie): PostacNaLiscie[] {
  return Object.entries(p)
    .map(([id, s]) => ({ id, name: postacName(id, s), career: head(s).current_career ?? "" }))
    .sort((a, b) => a.name.localeCompare(b.name, "pl"));
}

/**
 * Wpis dla postaci wczytanej z pliku: ta sama nazwa = ta sama postac, a jej
 * dotychczasowa wersja zostaje na liscie jako "poprzednia". Nowa nazwa = nowy wpis.
 */
export function idForLoaded(p: Postacie, name: string, newId: () => string): { id: string; list: Postacie } {
  const hit = Object.keys(p).find((id) => !id.endsWith(PREVIOUS) && head(p[id]).character_name === name);
  if (!hit) return { id: newId(), list: p };
  return { id: hit, list: { ...p, [hit + PREVIOUS]: p[hit] } };
}
