/**
 * Karty wczytane z PDF o innym ukladzie niz wzorzec (np. bez strony zaklec,
 * z dodatkowa strona notatek): zapis zachowuje strony, pola i wpisy spoza
 * programu, a zmiany trafiaja we wlasciwe pola.
 */

import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { PDFDocument, PDFTextField, PDFCheckBox, PDFDropdown } from "pdf-lib";
import { loadTestGameData } from "./loadData";
import { DataManager } from "../character";
import * as gd from "../gameData";

const here = dirname(fileURLToPath(import.meta.url));
const dataDir = resolve(here, "../../../public/data");
const CARDS = ["Zaawansowana_karta_postaci_zwykła.pdf", "Zaawansowana_karta_postaci_MAGIA.pdf"].filter((f) =>
  existsSync(resolve(dataDir, f))
);

beforeAll(loadTestGameData);

async function values(bytes: Uint8Array): Promise<{ pages: number; fields: Record<string, string> }> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const fields: Record<string, string> = {};
  for (const f of doc.getForm().getFields()) {
    if (f instanceof PDFTextField) fields[f.getName()] = f.getText() ?? "";
    else if (f instanceof PDFCheckBox) fields[f.getName()] = f.isChecked() ? "x" : "";
    else if (f instanceof PDFDropdown) fields[f.getName()] = f.getSelected().join("|");
  }
  return { pages: doc.getPageCount(), fields };
}

const ZWYKLA = resolve(dataDir, "Zaawansowana_karta_postaci_zwykła.pdf");

describe("karta bez strony zaklec", () => {
  it.runIf(existsSync(ZWYKLA))("zapis z zakleciami dolacza strone zaklec; notatki i reszta stron bez zmian", async () => {
    const src = new Uint8Array(readFileSync(ZWYKLA));
    // Notatka na stronie "Zagadnienia" (pole spoza programu).
    const pre = await PDFDocument.load(src, { ignoreEncryption: true });
    pre.getForm().getTextField("Zagadnienie1").setText("Dlug u Hansa: 5 ZK");
    const withNote = await pre.save({ updateFieldAppearances: false });
    const before = await values(withNote);

    const dm = new DataManager();
    expect(await dm.loadFromPdf(withNote)).toBe(true);
    const spell = gd.getSpellsData().spells.find((s) => s.lore === "Ognia")!;
    dm.spells[spell.name] = { ...spell, cost: 100, is_new: false };
    dm.addSkill("Atletyka", "Zw", 30, 5);
    const empty = new Uint8Array(readFileSync(resolve(dataDir, "empty_card.pdf")));
    const out = await dm.exportToPdf(undefined, 0, async () => empty);
    const after = await values(out);

    expect(after.pages).toBe(before.pages + 1);
    expect(after.fields["Zagadnienie1"]).toBe("Dlug u Hansa: 5 ZK");
    expect(Object.entries(after.fields).some(([k, v]) => /^NazwCzaru\d+$/.test(k) && v === spell.name)).toBe(true);
    // Wszystkie pola karty zostaja (strona zaklec tylko dochodzi).
    for (const k of Object.keys(before.fields)) expect(k in after.fields, k).toBe(true);
    // Kolejny zapis nie dokleja drugiej strony zaklec.
    await dm.rebasePdf(out);
    const again = await values(await dm.exportToPdf(undefined, 0, async () => empty));
    expect(again.pages).toBe(after.pages);
    expect(again.fields["Zagadnienie1"]).toBe("Dlug u Hansa: 5 ZK");
  }, 120000);

  it.runIf(existsSync(ZWYKLA))("bez zaklec karta zostaje bez strony zaklec", async () => {
    const src = new Uint8Array(readFileSync(ZWYKLA));
    const dm = new DataManager();
    await dm.loadFromPdf(src);
    let fetched = false;
    const out = await dm.exportToPdf(undefined, 0, async () => {
      fetched = true;
      return new Uint8Array(readFileSync(resolve(dataDir, "empty_card.pdf")));
    });
    expect((await values(out)).pages).toBe((await values(src)).pages);
    expect(fetched).toBe(false);
  }, 60000);
});

describe.each(CARDS)("karta %s", (card) => {
  it("zapis bez zmian zachowuje strony i wartosci pol", async () => {
    const src = new Uint8Array(readFileSync(resolve(dataDir, card)));
    const before = await values(src);
    const dm = new DataManager();
    expect(await dm.loadFromPdf(src)).toBe(true);
    const after = await values(await dm.exportToPdf());
    expect(after.pages).toBe(before.pages);
    expect(Object.keys(after.fields).sort()).toEqual(Object.keys(before.fields).sort());
    const diff = Object.keys(before.fields).filter((k) => (before.fields[k] ?? "").trim() !== (after.fields[k] ?? "").trim());
    expect(diff.map((k) => `${k}: "${before.fields[k]}" -> "${after.fields[k]}"`)).toEqual([]);
  }, 60000);
});
