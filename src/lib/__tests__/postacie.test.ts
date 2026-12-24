import { describe, expect, it } from "vitest";
import { idForLoaded, listPostacie, type Postacie } from "../postacie";
import type { AutosaveSnapshot } from "../storage";

const snap = (character_name: string, v = 0) => ({ character: { character_name, v }, history: [] }) as unknown as AutosaveSnapshot;

describe("lista postaci", () => {
  it("plik o znanej nazwie aktualizuje wpis i zostawia poprzednia wersje", () => {
    const p: Postacie = { x: snap("Gretchen", 1), y: snap("Otto") };
    const r = idForLoaded(p, "Gretchen", () => "nowy");
    expect(r.id).toBe("x");
    expect(listPostacie(r.list).map((e) => e.name)).toEqual(["Gretchen", "Gretchen (poprzednia wersja)", "Otto"]);
    // Kolejne wczytanie nie mnozy kopii.
    expect(Object.keys(idForLoaded(r.list, "Gretchen", () => "nowy").list)).toHaveLength(3);
  });
  it("nowa nazwa dostaje nowy wpis", () => {
    expect(idForLoaded({ x: snap("Otto") }, "Gretchen", () => "nowy")).toEqual({ id: "nowy", list: { x: snap("Otto") } });
  });
});
