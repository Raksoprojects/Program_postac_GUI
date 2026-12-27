import { beforeAll, describe, expect, it } from "vitest";
import { loadTestGameData } from "./loadData";
import * as gd from "../gameData";
import { DataManager } from "../character";
import { PendingEngine } from "../pending";
import { STONE_CURSE_ID, stoneArmour, wouldTurnToStone } from "../stoneCurse";

/** Klatwa Kamienia: Warriors of Chaos s. 46. */
beforeAll(() => loadTestGameData());

const spells = (lore: string) => gd.getSpellsData().spells.filter((s) => s.lore === lore);
const entry = (s: ReturnType<typeof spells>[number]) => ({
  name: s.name, lore: s.lore, cn: s.cn, range: s.range, target: s.target,
  duration: s.duration, description: s.description, cost: 100, is_new: true
});

function sorcerer(agility: number, movement = 3) {
  const dm = new DataManager();
  dm.createNewCharacter("Czarnoksiężnik");
  dm.attributes.Zw.initial = agility;
  dm.stats.movement = movement;
  dm.experience = { available: 5000, spent: 0, total: 5000 };
  dm.recompute();
  const engine = new PendingEngine(dm);
  const learn = (n: number, lore = "Hashuta") => {
    for (const s of spells(lore).filter((x) => !(x.name in dm.spells)).slice(0, n)) engine.learn("spell", entry(s));
  };
  return { dm, engine, learn, curse: () => dm.modifiers.find((m) => m.id === STONE_CURSE_ID) };
}

describe("Klatwa Kamienia", () => {
  it("−5 Zw za zaklecie Tradycji, −1 za proste, nic za inne", () => {
    const { dm, learn, curse } = sorcerer(30);
    learn(1, "Ognia");
    expect(curse()).toBeUndefined();
    learn(2);
    learn(1, "Prosta (Hashut)");
    expect(dm.attributes.Zw.current).toBe(19);
    expect(dm.stats.movement).toBe(3);
    expect(curse()?.locationArmour).toBeUndefined();
  });

  it("po Zw 0 kolejne zaklecia zabieraja Szybkosc i daja PP z tabeli", () => {
    const { dm, learn } = sorcerer(10);
    const ap = () => dm.pdfEquipment().armourPoints;
    learn(2);
    expect([dm.attributes.Zw.current, dm.stats.movement]).toEqual([0, 3]);
    expect([ap()!.lnoga.ap, ap()!.korpus.ap]).toEqual([1, 0]);
    learn(1);
    expect(dm.stats.movement).toBe(2);
    expect([ap()!.lnoga.ap, ap()!.korpus.ap, ap()!.lreka.ap]).toEqual([2, 1, 0]);
    learn(2);
    expect(dm.stats.movement).toBe(0);
    expect([ap()!.pnoga.ap, ap()!.korpus.ap, ap()!.preka.ap, ap()!.glowa.ap]).toEqual([4, 3, 2, 1]);
    expect(wouldTurnToStone("Hashuta", dm.rawAgility(), dm.stats.movement)).toBe(true);
    expect(wouldTurnToStone("Ognia", dm.rawAgility(), dm.stats.movement)).toBe(false);
    // Zaklecie ponad miare zostaje bez kary, a cofniecie nie dodaje Szybkosci.
    learn(1);
    expect(Object.values(dm.spells).filter((s) => !s.curse)).toHaveLength(1);
    expect(dm.stats.movement).toBe(0);
  });

  it("cofniecie i odrzucenie zmian oddaje dokladnie to, co zabraly", () => {
    const { dm, engine, learn, curse } = sorcerer(10);
    learn(4);
    const last = Object.keys(dm.spells).pop()!;
    engine.unlearn("spell", last);
    expect(dm.stats.movement).toBe(2);
    // Rozwiniecie Zw po klatwie nie zwraca utraconej Szybkosci.
    dm.attributes.Zw.advanced = 20;
    dm.recompute();
    dm.syncStoneCurse();
    expect(dm.stats.movement).toBe(2);
    dm.attributes.Zw.advanced = 0;
    engine.revert();
    expect([dm.attributes.Zw.current, dm.stats.movement, curse()]).toEqual([10, 3, undefined]);
  });

  it("stara postac: kary dopiero na zadanie, usuniecie modyfikatora ich nie przywraca", () => {
    const { dm, learn, curse } = sorcerer(30);
    for (const s of spells("Hashuta").slice(0, 2)) dm.spells[s.name] = { ...entry(s), is_new: false };
    learn(1);
    expect(dm.attributes.Zw.current).toBe(25);
    dm.applyStoneCurse(Object.keys(dm.spells));
    expect(dm.attributes.Zw.current).toBe(15);
    dm.removeModifier(STONE_CURSE_ID);
    dm.syncStoneCurse();
    expect(curse()).toBeUndefined();
    expect(dm.attributes.Zw.current).toBe(30);
  });

  it("zapis i odczyt nie zmienia wartosci", () => {
    const { dm, learn } = sorcerer(10);
    learn(3);
    const copy = new DataManager();
    copy.loadFromJson(dm.toJson());
    expect([copy.attributes.Zw.current, copy.stats.movement]).toEqual([0, 2]);
    expect(copy.modifiers).toEqual(dm.modifiers);
    expect(copy.pdfEquipment().armourPoints).toEqual(dm.pdfEquipment().armourPoints);
  });

  it("tabela PP", () => {
    expect(stoneArmour(0)).toEqual({});
    expect(stoneArmour(3)).toEqual({ nogi: 3, korpus: 2, ramiona: 1 });
    expect(stoneArmour(9)).toEqual(stoneArmour(4));
  });
});
