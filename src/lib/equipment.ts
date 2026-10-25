/**
 * Bron i pancerz postaci: przeniesienie pozycji z katalogu (weapons.json),
 * Obrazenia z Bonusem z Sily, umiejetnosc i wartosc testu, PP na lokacjach.
 * Funkcje czyste - bez stanu.
 */

import * as gameData from "./gameData";
import type { PdfRawArmour, PdfRawWeapon } from "./pdfIo";
import type { ArmourDef, CharArmour, CharWeapon, WeaponDef } from "./types";

/** Lokacje karty w kolejnosci (klucz -> etykieta). */
export const LOCATIONS = [
  { key: "glowa", label: "Głowa" },
  { key: "lreka", label: "Lewa ręka" },
  { key: "preka", label: "Prawa ręka" },
  { key: "korpus", label: "Korpus" },
  { key: "lnoga", label: "Lewa noga" },
  { key: "pnoga", label: "Prawa noga" }
] as const;

export type LocationKey = (typeof LOCATIONS)[number]["key"];

/** Lokacje z danych ("ramiona", "nogi") -> lokacje karty. */
const LOCATION_MAP: Record<string, LocationKey[]> = {
  "głowa": ["glowa"],
  "ramiona": ["lreka", "preka"],
  "ręce": ["lreka", "preka"],
  "korpus": ["korpus"],
  "nogi": ["lnoga", "pnoga"]
};

export function weaponFromDef(name: string, def: WeaponDef, kind: "melee" | "ranged"): CharWeapon {
  return {
    name,
    kind,
    group: def.group,
    damage: def.damage,
    sb: def.sb,
    reach: kind === "ranged" ? (def.range ? `${def.range} m` : "") : (def.reach ?? ""),
    qualities: [...def.qualities],
    flaws: [...def.flaws],
    enc: def.enc ?? "",
    shield: def.shield,
    carried: true,
    note: def.note
  };
}

export function armourFromDef(name: string, def: ArmourDef): CharArmour {
  return {
    name,
    locations: [...def.locations],
    ap: def.ap,
    qualities: [...def.qualities],
    enc: def.enc ?? "",
    worn: true,
    penalty: def.penalty
  };
}

/** Grupy broni zasiegowej (do rozpoznania wiersza karty spoza katalogu). */
const RANGED_GROUPS = ["łuk", "kusza", "proca", "miotana", "oplątująca", "prochowa", "eksperymentalna", "inżynieryjna"];

const splitList = (s: string) => s.split(/[,;]/).map((x) => x.trim()).filter(Boolean);

/** Pozycja katalogu po nazwie (bez wielkosci liter i polskich znakow). */
function catalogWeapon(name: string): { def: WeaponDef; kind: "melee" | "ranged"; name: string } | undefined {
  const c = gameData.getWeaponsData();
  const n = gameData.normalize(name);
  for (const kind of ["melee", "ranged"] as const) {
    const key = Object.keys(c[kind]).find((k) => gameData.normalize(k) === n);
    if (key) return { def: c[kind][key], kind, name: key };
  }
  return undefined;
}

/**
 * Wiersz broni z karty PDF -> bron postaci. Pozycja z katalogu bierze z niego
 * Obrazenia i BS (karta ma Obrazenia juz policzone); pozostale pola z karty.
 */
export function weaponFromPdfRow(row: PdfRawWeapon): CharWeapon {
  const hit = catalogWeapon(row.name);
  const dmgText = row.damage.replace(/\s/g, "");
  const dmgNum = Number.parseInt(dmgText.replace(/^\+?BS/i, "").replace(/^\+/, ""), 10);
  const base: CharWeapon = hit
    ? weaponFromDef(hit.name, hit.def, hit.kind)
    : {
        name: row.name,
        kind: RANGED_GROUPS.includes(row.group.trim().toLowerCase()) ? "ranged" : "melee",
        group: row.group.trim() || "Podstawowa",
        damage: Number.isFinite(dmgNum) ? dmgNum : 0,
        sb: /BS/i.test(dmgText),
        reach: row.reach,
        qualities: [],
        flaws: [],
        enc: row.enc,
        carried: true
      };
  const fromCard = splitList(row.qualities);
  return {
    ...base,
    name: row.name,
    group: row.group.trim() || base.group,
    reach: row.reach || base.reach,
    // Karta laczy Zalety i Wady w jednym polu - nieznany podzial zostawiamy jako Zalety.
    qualities: hit && fromCard.length === 0 ? base.qualities : hit ? fromCard.filter((q) => !base.flaws.includes(q)) : fromCard,
    flaws: hit ? base.flaws : [],
    enc: row.enc || base.enc,
    carried: row.carried
  };
}

/** Lokacje z karty ("Ramiona, Korpus", "ręce", "glowa") -> lokacje z danych. */
function parseLocations(text: string): string[] {
  const out = new Set<string>();
  for (const part of splitList(text.replace(/\s+i\s+/gi, ","))) {
    const n = gameData.normalize(part);
    if (/^(wszystk|cal)/.test(n)) ["głowa", "ramiona", "korpus", "nogi"].forEach((l) => out.add(l));
    else if (/^(glow|helm)/.test(n)) out.add("głowa");
    else if (/^(ram|rec|reka)/.test(n)) out.add("ramiona");
    else if (/^(korp|tul)/.test(n)) out.add("korpus");
    else if (/^(nog|nogi)/.test(n)) out.add("nogi");
  }
  return [...out];
}

/** Wiersz pancerza z karty PDF -> element pancerza postaci (katalog jako uzupelnienie). */
export function armourFromPdfRow(row: PdfRawArmour): CharArmour {
  const c = gameData.getWeaponsData();
  const key = Object.keys(c.armour).find((k) => gameData.normalize(k) === gameData.normalize(row.name));
  const def = key ? c.armour[key] : undefined;
  const locations = parseLocations(row.locations);
  const ap = Number.parseInt(row.ap, 10);
  return {
    name: row.name,
    locations: locations.length ? locations : [...(def?.locations ?? [])],
    ap: Number.isFinite(ap) ? ap : (def?.ap ?? 0),
    qualities: splitList(row.qualities).length ? splitList(row.qualities) : [...(def?.qualities ?? [])],
    enc: row.enc || (def?.enc ?? ""),
    worn: row.worn,
    penalty: def?.penalty
  };
}

/** Zapis Obrazen jak w podreczniku: "+BS+4" albo "+8". */
export function damageLabel(w: Pick<CharWeapon, "damage" | "sb">): string {
  const n = w.damage >= 0 ? `+${w.damage}` : `${w.damage}`;
  return w.sb ? `+BS${n}` : n;
}

/** Obrazenia liczbowo dla Bonusu z Sily postaci. */
export function damageValue(w: Pick<CharWeapon, "damage" | "sb">, strengthBonus: number): number {
  return w.damage + (w.sb ? strengthBonus : 0);
}

/** Umiejetnosc, ktora testuje sie atak bronia. */
export function weaponSkill(w: Pick<CharWeapon, "kind" | "group">): string {
  return `${w.kind === "ranged" ? "Broń Zasięgowa" : "Broń Biała"} (${w.group})`;
}

export interface WeaponTest {
  skill: string;
  value: number;
  /** Z Zaletami broni (umiejetnosc z wlasciwa specjalizacja). */
  trained: boolean;
  /** Czy w ogole mozna wykonac test. */
  canUse: boolean;
  note: string;
}

/**
 * Test ataku bronia wg podrecznika (s. 297): umiejetnosc z grupy broni.
 * Bron biala bez specjalizacji - sama WW, bez Zalet (korbacze: + Wada
 * Niebezpieczna). Zasiegowa bez specjalizacji - nie mozna strzelac; wyjatki:
 * Eksperymentalna z Broni Zasiegowej (Prochowej) bez Zalet, Prochowa
 * z Broni Zasiegowej (Eksperymentalnej) bez kary.
 */
export function weaponTestFor(
  dm: { skills: Record<string, { current: number }>; attributes: Record<string, { current: number }> },
  w: CharWeapon
): WeaponTest {
  const skill = weaponSkill(w);
  const own = (name: string) => gameData.findOwnedName(dm.skills, name);
  const owned = own(skill);
  if (owned) return { skill: owned, value: dm.skills[owned].current, trained: true, canUse: true, note: "" };
  if (w.kind === "melee") {
    const flail = gameData.normalize(w.group) === gameData.normalize("Korbacz");
    return {
      skill,
      value: dm.attributes.WW?.current ?? 0,
      trained: false,
      canUse: true,
      note: `Bez umiejętności: test Walki Wręcz, bez Zalet broni${flail ? ", Wada Niebezpieczna" : ""}.`
    };
  }
  const group = gameData.normalize(w.group);
  const alt =
    group === gameData.normalize("Eksperymentalna") ? own("Broń Zasięgowa (Prochowa)") :
    group === gameData.normalize("Prochowa") ? own("Broń Zasięgowa (Eksperymentalna)") : null;
  if (alt) {
    const noQualities = group === gameData.normalize("Eksperymentalna");
    return {
      skill: alt,
      value: dm.skills[alt].current,
      trained: !noQualities,
      canUse: true,
      note: noQualities ? "Broń Zasięgowa (Prochowa): bez Zalet broni." : ""
    };
  }
  return { skill, value: 0, trained: false, canUse: false, note: `Bez umiejętności ${skill} nie można strzelać z tej broni.` };
}

/** Laczne PP pancerza (zalozonego) na kazdej lokacji. */
export function armourPoints(armour: CharArmour[]): Record<LocationKey, number> {
  const out = Object.fromEntries(LOCATIONS.map((l) => [l.key, 0])) as Record<LocationKey, number>;
  for (const a of armour) {
    if (!a.worn) continue;
    for (const loc of a.locations) {
      for (const k of LOCATION_MAP[loc.toLowerCase()] ?? []) out[k] += a.ap;
    }
  }
  return out;
}

/** Najwyzsza Tarcza z broni noszonej przy sobie. */
export function shieldValue(weapons: CharWeapon[]): number {
  return weapons.reduce((m, w) => (w.carried && w.shield ? Math.max(m, w.shield) : m), 0);
}

/** Etykieta lokacji pancerza do tabeli ("ramiona, korpus"). */
export function locationsLabel(a: Pick<CharArmour, "locations">): string {
  return a.locations.join(", ");
}

/** Suma Obciazenia (liczby w polu enc; puste = 0). */
export function totalEnc(items: { enc: string }[], filter: (i: { enc: string }) => boolean = () => true): number {
  return items.filter(filter).reduce((s, i) => s + (Number.parseFloat(i.enc.replace(",", ".")) || 0), 0);
}
