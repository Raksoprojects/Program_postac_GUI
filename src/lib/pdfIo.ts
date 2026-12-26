/**
 * Import/eksport karty postaci WFRP 4ed z/do formularza PDF (port pdf_character_io.py).
 *
 * Uzywa pdf-lib zamiast pypdf. Roznice obslugiwane swiadomie:
 *  - flagi "rozwijalne w profesji" czytamy z kolejnosci anotacji checkboxow na
 *    stronie 1 (jak pypdf), poprzez niskopoziomowe API pdf-lib (page.node.Annots).
 *  - przy zapisie ustawiamy surowe /V (PDFHexString UTF-16BE) i NeedAppearances=true,
 *    aby uniknac bledow kodowania polskich znakow przy regeneracji wygladu pol.
 */

import {
  PDFDocument,
  PDFName,
  PDFDict,
  PDFHexString,
  PDFString,
  PDFBool,
  PDFRef,
  type PDFField,
  PDFTextField,
  PDFDropdown,
  PDFCheckBox
} from "pdf-lib";
import {
  ATTRIBUTE_NAME_MAP,
  PDF_ADVANCED_SKILL_ROWS,
  PDF_ATTRIBUTE_FIELDS,
  PDF_BASIC_SKILL_LAYOUT,
  PDF_EXPERIENCE_FIELDS,
  PDF_PAGE_ONE_PROFESSION_CHECKBOX_COUNT,
  PDF_STAT_FIELDS,
  PDF_TALENT_ROWS
} from "./pdfConstants";
import type { AttributeEntry, CharacterStats, Money, SkillEntry } from "./types";

// ---------------------------------------------------------------------------
// Pomocnicze
// ---------------------------------------------------------------------------

/** Klucz wyszukiwania pola: bez akcentow, tylko [0-9a-z] rozdzielone '_'. */
export function normalizePdfFieldName(text: string): string {
  const stripped = text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  return stripped
    .replace(/[^0-9a-zA-Z]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
}

function cleanPdfValue(value: string | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (value === "/Off") return "";
  if (value === "/Yes") return "Tak";
  return String(value).trim();
}

function safeInt(value: string | null | undefined): number {
  const text = cleanPdfValue(value);
  if (!text) return 0;
  const num = Number.parseFloat(text.replace(",", "."));
  return Number.isFinite(num) ? Math.trunc(num) : 0;
}

function canonicalAttribute(value: string): string {
  return ATTRIBUTE_NAME_MAP[normalizePdfFieldName(value)] ?? "";
}

function resolveDisplayName(template: string, specialization: string): string {
  const spec = specialization.trim();
  if (!template.includes("{specialization}")) return template;
  if (spec) return template.replace("{specialization}", spec);
  return template.split(" (")[0];
}

function extractSpecialization(skillName: string): string {
  const match = skillName.match(/\((.*?)\)/);
  return match ? match[1].trim() : "";
}

// ---------------------------------------------------------------------------
// Odczyt wartosci pol
// ---------------------------------------------------------------------------

interface FieldIndex {
  /** znormalizowana nazwa -> rzeczywista nazwa pola */
  lookup: Record<string, string>;
  /** rzeczywista nazwa -> obiekt pola */
  byName: Record<string, PDFField>;
}

function buildFieldIndex(fields: PDFField[]): FieldIndex {
  const lookup: Record<string, string> = {};
  const byName: Record<string, PDFField> = {};
  for (const field of fields) {
    const name = field.getName();
    byName[name] = field;
    const norm = normalizePdfFieldName(name);
    if (!(norm in lookup)) lookup[norm] = name;
  }
  return { lookup, byName };
}

function fieldNameFor(index: FieldIndex, normalizedName: string): string | null {
  return index.lookup[normalizedName] ?? null;
}

/** Odczytuje wartosc pola (text/dropdown/checkbox) jako oczyszczony tekst. */
function readFieldValue(index: FieldIndex, normalizedName: string): string {
  const actual = fieldNameFor(index, normalizedName);
  if (!actual) return "";
  const field = index.byName[actual];
  if (!field) return "";
  try {
    if (field instanceof PDFTextField) return cleanPdfValue(field.getText() ?? "");
    if (field instanceof PDFDropdown) {
      const sel = field.getSelected();
      return cleanPdfValue(sel.length ? sel[0] : "");
    }
    if (field instanceof PDFCheckBox) return field.isChecked() ? "Tak" : "";
  } catch {
    return "";
  }
  return "";
}

/** Stany checkboxow na danej stronie w kolejnosci anotacji (mirror pypdf). */
function pageCheckboxStates(doc: PDFDocument, pageIndex: number): boolean[] {
  const states: boolean[] = [];
  const page = doc.getPage(pageIndex);
  const annots = page.node.Annots();
  if (!annots) return states;
  for (let i = 0; i < annots.size(); i++) {
    const ref = annots.get(i);
    const annot = doc.context.lookup(ref);
    if (!(annot instanceof PDFDict)) continue;
    let ft = annot.get(PDFName.of("FT"));
    if (!ft) {
      const parentRef = annot.get(PDFName.of("Parent"));
      if (parentRef) {
        const parent = doc.context.lookup(parentRef);
        if (parent instanceof PDFDict) ft = parent.get(PDFName.of("FT"));
      }
    }
    if (ft && ft.toString() === "/Btn") {
      const as = annot.get(PDFName.of("AS"));
      states.push(Boolean(as) && as!.toString() === "/Yes");
    }
  }
  return states;
}

/** Nazwa stanu "wlaczony" checkboxa (klucz /AP /N rozny od /Off; domyslnie /Yes). */
function checkboxOnState(annot: PDFDict, doc: PDFDocument): PDFName {
  try {
    const apRef = annot.get(PDFName.of("AP"));
    const ap = apRef instanceof PDFDict ? apRef : doc.context.lookup(apRef);
    if (ap instanceof PDFDict) {
      const nRef = ap.get(PDFName.of("N"));
      const n = nRef instanceof PDFDict ? nRef : doc.context.lookup(nRef);
      if (n instanceof PDFDict) {
        for (const key of n.keys()) {
          if (key.toString() !== "/Off") return key;
        }
      }
    }
  } catch {
    // brak /AP - uzyj domyslnej nazwy
  }
  return PDFName.of("Yes");
}

/**
 * Ustawia stany checkboxow "rozwijalne w profesji" na danej stronie zgodnie z
 * lista flag (kolejnosc anotacji Btn = mirror pageCheckboxStates). Zapisuje /V na
 * polu (lub jego rodzicu) oraz /AS na widgecie, aby zaznaczenie bylo widoczne.
 */
function setPageCheckboxes(doc: PDFDocument, pageIndex: number, flags: boolean[]): void {
  const page = doc.getPage(pageIndex);
  const annots = page.node.Annots();
  if (!annots) return;
  let pos = 0;
  for (let i = 0; i < annots.size(); i++) {
    if (pos >= flags.length) break;
    const ref = annots.get(i);
    const annot = doc.context.lookup(ref);
    if (!(annot instanceof PDFDict)) continue;
    let ft = annot.get(PDFName.of("FT"));
    let field: PDFDict = annot;
    if (!ft) {
      const parentRef = annot.get(PDFName.of("Parent"));
      if (parentRef) {
        const parent = doc.context.lookup(parentRef);
        if (parent instanceof PDFDict) {
          ft = parent.get(PDFName.of("FT"));
          field = parent;
        }
      }
    }
    if (ft && ft.toString() === "/Btn") {
      const state = flags[pos] ? checkboxOnState(annot, doc) : PDFName.of("Off");
      field.set(PDFName.of("V"), state);
      annot.set(PDFName.of("AS"), state);
      pos += 1;
    }
  }
}

/** Wyciaga numer wiersza z nazwy pola typu "skillnamerow12" (po normalizacji). */
function advancedRowIndexFromField(fieldName: string | null | undefined): number | null {
  if (!fieldName) return null;
  const match = normalizePdfFieldName(fieldName).match(/row(\d+)$/);
  return match ? Number.parseInt(match[1], 10) : null;
}

// ---------------------------------------------------------------------------
// Typy wyniku importu
// ---------------------------------------------------------------------------

export interface PdfProfessionInfo {
  class: string;
  profession: string;
  level_text: string;
  path_text: string;
  species: string;
  [key: string]: unknown;
}

export interface PdfRawTalent {
  advances: string;
  description: string;
}

export interface PdfMapping {
  character_name: string | null;
  experience: Record<string, string | null>;
  attributes: Record<string, Record<string, string | null>>;
  skills: Record<string, Record<string, unknown>>;
  /** Wolne (puste) wiersze umiejetnosci zaawansowanych do zapisu NOWYCH umiejetnosci. */
  skills_free: Array<Record<string, string | null>>;
  talents: Record<string, Record<string, unknown>>;
  talents_free: Array<Record<string, string | null>>;
  profession: Record<string, string | null>;
  stats: Record<string, string | null>;
}

export interface PdfExtractResult {
  character_name: string;
  attributes: Record<string, AttributeEntry>;
  skills: Record<string, SkillEntry>;
  talents: Record<string, PdfRawTalent>;
  experience: { available: number; spent: number; total: number };
  stats: CharacterStats;
  /** Znacznik karty zapisanej w programie: w polach Bohatera/Determinacji Bohater ("osobne") albo Stres ("wspolne"). */
  luckMode?: "osobne" | "wspolne";
  profession_info: PdfProfessionInfo;
  pdf_mapping: PdfMapping;
  /** Bron i pancerz ze strony 2 karty. */
  weapons?: PdfRawWeapon[];
  armour?: PdfRawArmour[];
  /** Opis postaci (wiek, wzrost, wlosy, oczy, status, ambicje). */
  details?: Record<string, string>;
  /** Wyposazenie (strona 2, wiersze WyposażenieNazwaN) i pieniadze. */
  trappings?: string[];
  money?: Money;
}

/** Liczba wierszy wyposazenia na karcie. */
const TRAPPING_ROWS = 35;
const trappingField = (row: number): string => `WyposażenieNazwa${row}`;

/** Pola pieniedzy (strona 2). Szylingi maja w szablonie nazwe "___S" ("S" to Sila). */
const PDF_MONEY_FIELDS: Record<keyof Money, string> = { zk: "ZK", s: "___S", p: "P" };

/** Pola opisu postaci na karcie: klucz CharacterDetails -> nazwa pola PDF. */
export const PDF_DETAIL_FIELDS: Record<string, string> = {
  age: "Wiek",
  height: "Wzrost",
  hair: "Włosy",
  eyes: "Oczy",
  status: "Status",
  ambitionShort: "Ambicja krótkoterminowa",
  ambitionLong: "Ambicja długoterminowa",
  partyAmbitionShort: "Ambicja drużyny krótkoterminowa",
  partyAmbitionLong: "Ambicja drużyny długoterminowa"
};

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

/** Slowo kluczowe dokumentu PDF ze sposobem liczenia puli (CharacterStats.luckMode). */
const LUCK_KEYWORD = "karta-postaci-pule:";

function readLuckMode(doc: PDFDocument): "osobne" | "wspolne" | undefined {
  const m = new RegExp(`${LUCK_KEYWORD}(osobne|wspolne)`).exec(doc.getKeywords() ?? "");
  return m ? (m[1] as "osobne" | "wspolne") : undefined;
}

function writeLuckMode(doc: PDFDocument, mode: "osobne" | "wspolne"): void {
  const other = (doc.getKeywords() ?? "").split(/\s+/).filter((k) => k && !k.startsWith(LUCK_KEYWORD));
  doc.setKeywords([...other, `${LUCK_KEYWORD}${mode}`]);
}

/** Wczytuje dane postaci z wypelnionego formularza PDF. */
export async function extractPdfCharacterData(
  bytes: ArrayBuffer | Uint8Array
): Promise<PdfExtractResult> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const form = doc.getForm();
  const index = buildFieldIndex(form.getFields());

  const checkboxStates = pageCheckboxStates(doc, 0);
  let attrFlags: boolean[];
  let basicFlags: boolean[];
  let advancedFlags: boolean[];
  if (checkboxStates.length >= PDF_PAGE_ONE_PROFESSION_CHECKBOX_COUNT) {
    attrFlags = checkboxStates.slice(0, 10);
    basicFlags = checkboxStates.slice(10, 36);
    advancedFlags = checkboxStates.slice(36, 56);
  } else {
    attrFlags = new Array(10).fill(false);
    basicFlags = new Array(PDF_BASIC_SKILL_LAYOUT.length).fill(false);
    advancedFlags = new Array(PDF_ADVANCED_SKILL_ROWS.length).fill(false);
  }

  const experience = {
    available: safeInt(readFieldValue(index, PDF_EXPERIENCE_FIELDS.available)),
    spent: safeInt(readFieldValue(index, PDF_EXPERIENCE_FIELDS.spent)),
    total: safeInt(readFieldValue(index, PDF_EXPERIENCE_FIELDS.total))
  };

  // Drugorzedne statystyki (Zywotnosc, Szybkosc, pule punktow, Motywacja).
  const woundsCurrent = safeInt(readFieldValue(index, PDF_STAT_FIELDS.woundsCurrent));
  const woundsBase = safeInt(readFieldValue(index, PDF_STAT_FIELDS.woundsBase));
  const stats: CharacterStats = {
    wounds: woundsCurrent || woundsBase,
    movement: safeInt(readFieldValue(index, PDF_STAT_FIELDS.movement)),
    fate: safeInt(readFieldValue(index, PDF_STAT_FIELDS.fate)),
    fortune: safeInt(readFieldValue(index, PDF_STAT_FIELDS.fortune)),
    resilience: safeInt(readFieldValue(index, PDF_STAT_FIELDS.resilience)),
    resolve: safeInt(readFieldValue(index, PDF_STAT_FIELDS.resolve)),
    stress: 0,
    motivation: readFieldValue(index, PDF_STAT_FIELDS.motivation)
  };

  const pdfMapping: PdfMapping = {
    character_name: fieldNameFor(index, "imie"),
    experience: {},
    attributes: {},
    skills: {},
    skills_free: [],
    talents: {},
    talents_free: [],
    profession: {
      class_field: fieldNameFor(index, "klasa"),
      profession_field: fieldNameFor(index, "profesja"),
      level_field: fieldNameFor(index, "poziom_profesji"),
      path_field: fieldNameFor(index, "sciezka_profesji"),
      species_field: fieldNameFor(index, "rasa")
    },
    stats: Object.fromEntries(
      Object.entries(PDF_STAT_FIELDS).map(([key, norm]) => [key, fieldNameFor(index, norm)])
    )
  };

  const professionInfo: PdfProfessionInfo = {
    class: readFieldValue(index, "klasa"),
    profession: readFieldValue(index, "profesja"),
    level_text: readFieldValue(index, "poziom_profesji"),
    path_text: readFieldValue(index, "sciezka_profesji"),
    species: readFieldValue(index, "rasa")
  };

  for (const [key, normalizedName] of Object.entries(PDF_EXPERIENCE_FIELDS)) {
    pdfMapping.experience[key] = fieldNameFor(index, normalizedName);
  }

  // Cechy
  const attributes: Record<string, AttributeEntry> = {};
  const attrEntries = Object.entries(PDF_ATTRIBUTE_FIELDS);
  attrEntries.forEach(([attrName, mapping], attrIndex) => {
    const initial = safeInt(readFieldValue(index, mapping.initial));
    const advanced = safeInt(readFieldValue(index, mapping.advanced));
    let current = safeInt(readFieldValue(index, mapping.current));
    if (!current) current = initial + advanced;
    attributes[attrName] = {
      initial,
      advanced,
      current,
      base_advanced: advanced,
      is_new: false,
      profession_available: attrFlags[attrIndex] ?? false
    };
    pdfMapping.attributes[attrName] = {
      initial: fieldNameFor(index, mapping.initial),
      advanced: fieldNameFor(index, mapping.advanced),
      current: fieldNameFor(index, mapping.current)
    };
  });

  // Umiejetnosci podstawowe (staly uklad)
  const skills: Record<string, SkillEntry> = {};
  PDF_BASIC_SKILL_LAYOUT.forEach((layout, layoutIndex) => {
    const specialization = layout.specialization_field
      ? readFieldValue(index, layout.specialization_field)
      : "";
    const skillName = resolveDisplayName(layout.name, specialization);
    const advanced = safeInt(readFieldValue(index, layout.advanced_field));
    let current = safeInt(readFieldValue(index, layout.total_field));
    if (!current) current = (attributes[layout.attribute]?.current ?? 0) + advanced;
    const initial = Math.max(current - advanced, 0);

    skills[skillName] = {
      attribute: layout.attribute,
      initial,
      advanced,
      current,
      base_advanced: advanced,
      is_new: false,
      profession_available: basicFlags[layoutIndex] ?? false
    };
    pdfMapping.skills[skillName] = {
      type: "basic",
      attribute: layout.attribute,
      advanced_field: fieldNameFor(index, layout.advanced_field),
      total_field: fieldNameFor(index, layout.total_field),
      specialization_field: layout.specialization_field
        ? fieldNameFor(index, layout.specialization_field)
        : null,
      specialization_value: specialization
    };
  });

  // Umiejetnosci zaawansowane (wiersze)
  const skillsFree: Array<Record<string, string | null>> = [];
  PDF_ADVANCED_SKILL_ROWS.forEach((rowIndex, rowPosition) => {
    const nameField = `skillnamerow${rowIndex}`;
    const skillName = readFieldValue(index, nameField);
    if (!skillName) {
      // Pusty wiersz -> dostepny dla NOWYCH umiejetnosci przy zapisie.
      skillsFree.push({
        name_field: fieldNameFor(index, nameField),
        attribute_field: fieldNameFor(index, `listboxrow${rowIndex}`),
        advanced_field: fieldNameFor(index, `advrow${rowIndex}`),
        initial_field: fieldNameFor(index, `characteristicrow${rowIndex}`),
        current_field: fieldNameFor(index, `skillrow${rowIndex}`),
        row_index: String(rowIndex)
      });
      return;
    }
    const attribute = canonicalAttribute(readFieldValue(index, `listboxrow${rowIndex}`));
    if (!attribute) return;

    const advanced = safeInt(readFieldValue(index, `advrow${rowIndex}`));
    const initial = safeInt(readFieldValue(index, `characteristicrow${rowIndex}`));
    let current = safeInt(readFieldValue(index, `skillrow${rowIndex}`));
    if (!current) current = initial + advanced;

    skills[skillName] = {
      attribute,
      initial,
      advanced,
      current,
      base_advanced: advanced,
      is_new: false,
      profession_available: advancedFlags[rowPosition] ?? false
    };
    pdfMapping.skills[skillName] = {
      type: "advanced",
      name_field: fieldNameFor(index, nameField),
      attribute_field: fieldNameFor(index, `listboxrow${rowIndex}`),
      advanced_field: fieldNameFor(index, `advrow${rowIndex}`),
      initial_field: fieldNameFor(index, `characteristicrow${rowIndex}`),
      current_field: fieldNameFor(index, `skillrow${rowIndex}`),
      name_value: skillName,
      attribute_value: attribute,
      row_index: rowIndex
    };
  });
  pdfMapping.skills_free = skillsFree;

  // Talenty (wiersze)
  const talents: Record<string, PdfRawTalent> = {};
  const talentsFree: Array<Record<string, string | null>> = [];
  for (const rowIndex of PDF_TALENT_ROWS) {
    const talentName = readFieldValue(index, `talent_namerow${rowIndex}`);
    if (!talentName) {
      talentsFree.push({
        name_field: fieldNameFor(index, `talent_namerow${rowIndex}`),
        advances_field: fieldNameFor(index, `times_takenrow${rowIndex}`),
        description_field: fieldNameFor(index, `descriptionrow${rowIndex}`)
      });
      continue;
    }
    const advances = cleanPdfValue(readFieldValue(index, `times_takenrow${rowIndex}`));
    const description = readFieldValue(index, `descriptionrow${rowIndex}`);
    talents[talentName] = { advances, description };
    pdfMapping.talents[talentName] = {
      name_field: fieldNameFor(index, `talent_namerow${rowIndex}`),
      advances_field: fieldNameFor(index, `times_takenrow${rowIndex}`),
      description_field: fieldNameFor(index, `descriptionrow${rowIndex}`),
      name_value: talentName,
      advances_value: advances,
      description_value: description
    };
  }
  pdfMapping.talents_free = talentsFree;

  const details: Record<string, string> = {};
  for (const [key, field] of Object.entries(PDF_DETAIL_FIELDS)) {
    const v = readFieldValue(index, normalizePdfFieldName(field));
    if (v) details[key] = v;
  }

  return {
    character_name: readFieldValue(index, "imie") || "Brak Imienia",
    details,
    attributes,
    skills,
    talents,
    experience,
    stats,
    luckMode: readLuckMode(doc),
    profession_info: professionInfo,
    pdf_mapping: pdfMapping,
    ...readEquipmentRows(index),
    ...readTrappings(index)
  };
}

/** Wyposazenie i pieniadze z karty (pola po dokladnej nazwie - "P" i "S" koliduja po normalizacji). */
function readTrappings(index: FieldIndex): { trappings: string[]; money: Money } {
  const trappings: string[] = [];
  for (let i = 1; i <= TRAPPING_ROWS; i++) {
    const name = readFieldValue(index, normalizePdfFieldName(trappingField(i)));
    if (name) trappings.push(name);
  }
  const amount = (key: keyof Money): number => {
    const field = index.byName[PDF_MONEY_FIELDS[key]];
    return field instanceof PDFTextField ? Math.max(0, safeInt(field.getText())) : 0;
  };
  return { trappings, money: { zk: amount("zk"), s: amount("s"), p: amount("p") } };
}

/** Wiersz broni z karty PDF (surowy tekst pol). */
export interface PdfRawWeapon {
  name: string;
  group: string;
  enc: string;
  reach: string;
  damage: string;
  qualities: string;
  carried: boolean;
}

/** Wiersz pancerza z karty PDF (surowy tekst pol). */
export interface PdfRawArmour {
  name: string;
  locations: string;
  enc: string;
  ap: string;
  qualities: string;
  worn: boolean;
}

/** Bron (strona 2, wiersze 1-7) i pancerz (wiersze 1-6) z karty. */
function readEquipmentRows(index: FieldIndex): { weapons: PdfRawWeapon[]; armour: PdfRawArmour[] } {
  const rv = (name: string) => readFieldValue(index, normalizePdfFieldName(name));
  const weapons: PdfRawWeapon[] = [];
  for (let i = 1; i <= 7; i++) {
    const name = rv(`NazwaBroń${i}`);
    if (!name) continue;
    weapons.push({
      name,
      group: rv(`KategoriaRow${i}`),
      enc: rv(`ObcBrońRow${i}`) || rv(`ObcBroń${i}`),
      reach: rv(`DługZas${i}`),
      damage: rv(`ObrażBroni${i}`),
      qualities: rv(`CechyBroni${i}`),
      carried: rv(`PrzySobieBroń${i}`) === "Tak"
    });
  }
  // Zaden checkbox "przy sobie" nie zaznaczony (karta wypelniana recznie) - cala bron przy sobie.
  if (!weapons.some((w) => w.carried)) for (const w of weapons) w.carried = true;
  const armour: PdfRawArmour[] = [];
  for (let i = 1; i <= 6; i++) {
    const name = rv(`NazwaRow${i}`);
    if (!name) continue;
    armour.push({
      name,
      locations: rv(`LokacjaRow${i}`),
      enc: rv(`ObcPancBaza${i}`) || rv(`ObcPancerz${i}`),
      ap: rv(`PPRow${i}`),
      qualities: rv(`CechyRow${i}`),
      worn: rv(`NaSobiePanc${i}`) === "Tak"
    });
  }
  // Brak zaznaczen "na sobie" (karta wypelniana recznie) - caly pancerz zalozony.
  if (!armour.some((a) => a.worn)) for (const a of armour) a.worn = true;
  return { weapons, armour };
}

// ---------------------------------------------------------------------------
// Eksport
// ---------------------------------------------------------------------------

/** Dane wejsciowe do zapisu PDF (mirror payload z save_to_pdf/export_to_pdf). */
export interface PdfWritePayload {
  character_name: string;
  attributes: Record<string, AttributeEntry>;
  skills: Record<string, SkillEntry>;
  talents: Record<string, { advances?: number | string; description?: string }>;
  experience: { available: number; spent: number; total: number };
  stats: CharacterStats;
  /** Zasady domowe: Stres wpisywany w pola Bohatera (prog) i Determinacji (obecny). */
  stress?: { limit: number; current: number };
  profession: Record<string, string>;
  /** Wiersze tabeli zaklec karty (zaklecia, cuda, blogoslawienstwa). */
  spells?: PdfSpellRow[];
  /** Dodatkowe wiersze talentow (mutacje, dary, slabosci) - po talentach. */
  extraTalents?: { name: string; advances?: string; description: string }[];
  /** Tekst pola "Mutacje" (krotka lista). */
  mutations?: string;
  /** Opis postaci (klucze PDF_DETAIL_FIELDS); brak klucza = pole bez zmian. */
  details?: Record<string, string>;
  /** Bron (wiersze NazwaBrońN). */
  weapons?: PdfWeaponRow[];
  /** Pancerz (wiersze NazwaRowN). */
  armour?: PdfArmourRow[];
  /** PP na lokacjach: klucz equipment.LOCATIONS -> PP pancerza i PP + BWt. */
  armourPoints?: Record<string, { ap: number; total: number }>;
  /** Wartosc Tarczy. */
  shield?: number;
  encWeapons?: number;
  encArmour?: number;
  /** Pozostale wyposazenie i pieniadze. */
  trappings?: string[];
  money?: Money;
}

export interface PdfWeaponRow {
  name: string;
  group: string;
  enc: string;
  reach: string;
  damage: string;
  qualities: string;
  carried: boolean;
}

export interface PdfArmourRow {
  name: string;
  locations: string;
  enc: string;
  ap: string;
  qualities: string;
  worn: boolean;
}

/** Pola PP karty dla kluczy lokacji (equipment.LOCATIONS). */
const PDF_AP_FIELDS: Record<string, [string, string]> = {
  glowa: ["PP_Głowa", "PP_BWt_Głowa"],
  lreka: ["PP_L_Ręka", "PP_BWt_L_Ręka"],
  preka: ["PP_P_Ręka", "PP_BWt_P_Ręka"],
  korpus: ["PP_Korpus", "PP_BWt_Korpus"],
  lnoga: ["PP_L_Noga", "PP_BWt_L_Noga"],
  pnoga: ["PP_P_Noga", "PP_BWt_P_Noga"]
};

/** Wiersz tabeli "Zaklęcia i modlitwy" karty PDF. */
export interface PdfSpellRow {
  name: string;
  cn: string;
  range: string;
  target: string;
  duration: string;
  effect: string;
}

function stringify(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value);
}

/**
 * Ustawia surowa wartosc /V pola (UTF-16BE dla bezpieczenstwa polskich znakow)
 * i usuwa zapisany wyglad, aby przegladarka/czytnik wygenerowal go ponownie.
 */
function setRawFieldValue(field: PDFField, value: string): void {
  const dict = field.acroField.dict;
  // Wartosci ASCII zostawiamy jako PDFString (krotsze), reszte jako UTF-16BE hex.
  // eslint-disable-next-line no-control-regex
  const isAscii = /^[\x00-\x7F]*$/.test(value);
  dict.set(PDFName.of("V"), isAscii ? PDFString.of(value) : PDFHexString.fromText(value));
  dict.delete(PDFName.of("AP"));
  for (const widget of field.acroField.getWidgets()) {
    widget.dict.delete(PDFName.of("AP"));
  }
}

/** Pelna nazwa pola (T z hierarchii rodzicow) i odwolanie do pola najwyzszego poziomu. */
function topField(doc: PDFDocument, ref: PDFRef): { ref: PDFRef; name: string } {
  const parts: string[] = [];
  let curRef = ref;
  let cur = doc.context.lookup(ref, PDFDict);
  for (let guard = 0; cur && guard < 20; guard++) {
    const t = cur.lookup(PDFName.of("T"));
    if (t instanceof PDFString || t instanceof PDFHexString) parts.unshift(t.decodeText());
    const parent = cur.get(PDFName.of("Parent"));
    if (!(parent instanceof PDFRef)) break;
    curRef = parent;
    cur = doc.context.lookup(parent, PDFDict);
  }
  return { ref: curRef, name: parts.join(".") };
}

/**
 * Dolacza strone zaklec i modlitw ze wzorca (karta bez tej strony, np. "zwykla").
 * Wstawiana po dwoch stronach karty; pozostale strony zostaja bez zmian. Pola,
 * ktore karta juz ma (SW, Ogd, BSW wyswietlane takze na tej stronie), sa pomijane.
 */
async function appendMagicPage(doc: PDFDocument, templateBytes: Uint8Array): Promise<boolean> {
  const tpl = await PDFDocument.load(templateBytes, { ignoreEncryption: true });
  const spellField = tpl.getForm().getFields().find((f) => /^NazwCzaru\d+$/.test(f.getName()));
  const pageRef = spellField?.acroField.getWidgets()[0]?.P();
  const idx = tpl.getPages().findIndex((p) => p.ref === pageRef);
  if (idx < 0) return false;
  const [page] = await doc.copyPages(tpl, [idx]);
  doc.insertPage(Math.min(2, doc.getPageCount()), page);
  const acro = doc.getForm().acroForm;
  const existing = new Set(doc.getForm().getFields().map((f) => f.getName()));
  const annots = page.node.Annots();
  const keep: PDFRef[] = [];
  const added = new Set<string>();
  for (let i = 0; i < (annots?.size() ?? 0); i++) {
    const ref = annots!.get(i);
    if (!(ref instanceof PDFRef)) continue;
    const dict = doc.context.lookup(ref, PDFDict);
    if (dict?.get(PDFName.of("Subtype")) !== PDFName.of("Widget")) {
      keep.push(ref);
      continue;
    }
    const top = topField(doc, ref);
    if (existing.has(top.name)) continue;
    keep.push(ref);
    if (!added.has(top.ref.toString())) {
      acro.addField(top.ref);
      added.add(top.ref.toString());
    }
  }
  page.node.set(PDFName.of("Annots"), doc.context.obj(keep));
  return true;
}

/** Opcje zapisu: wzorzec strony zaklec dla kart bez niej (pobierany tylko w razie potrzeby). */
export interface PdfWriteOptions {
  magicTemplate?: () => Promise<Uint8Array>;
}

/** Zapisuje dane postaci do formularza PDF na podstawie szablonu i mapowania. */
export async function writePdfCharacterData(
  sourceBytes: ArrayBuffer | Uint8Array,
  payload: PdfWritePayload,
  mapping: PdfMapping,
  options: PdfWriteOptions = {}
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  // Karta bez strony zaklec, a postac ma zaklecia/modlitwy - dolaczamy strone ze wzorca.
  if (
    payload.spells?.length &&
    options.magicTemplate &&
    !doc.getForm().getFields().some((f) => /^NazwCzaru\d+$/.test(f.getName()))
  ) {
    await appendMagicPage(doc, await options.magicTemplate());
  }
  const form = doc.getForm();
  const index = buildFieldIndex(form.getFields());

  const updates: Record<string, string> = {};
  const setUpdate = (fieldName: string | null | undefined, value: string) => {
    if (fieldName) updates[fieldName] = value;
  };

  setUpdate(mapping.character_name, stringify(payload.character_name));

  for (const [key, fieldName] of Object.entries(mapping.experience)) {
    setUpdate(fieldName, stringify(payload.experience[key as keyof typeof payload.experience] || ""));
  }

  // Drugorzedne statystyki. Zywotnosc -> bazowa i aktualna; ruch -> Chod/Bieg.
  if (mapping.stats) {
    const s = payload.stats;
    const woundsStr = s.wounds ? String(s.wounds) : "";
    setUpdate(mapping.stats.woundsBase, woundsStr);
    setUpdate(mapping.stats.woundsCurrent, woundsStr);
    setUpdate(mapping.stats.movement, s.movement ? String(s.movement) : "");
    setUpdate(mapping.stats.walk, s.movement ? String(s.movement * 2) : "");
    setUpdate(mapping.stats.run, s.movement ? String(s.movement * 4) : "");
    setUpdate(mapping.stats.fate, s.fate ? String(s.fate) : "");
    setUpdate(mapping.stats.fortune, s.fortune ? String(s.fortune) : "");
    // Zasady domowe: pole Bohatera = prog Stresu, pole Determinacji = obecny Stres.
    const stress = payload.stress;
    setUpdate(mapping.stats.resilience, stress ? String(stress.limit) : s.resilience ? String(s.resilience) : "");
    setUpdate(mapping.stats.resolve, stress ? String(stress.current) : s.resolve ? String(s.resolve) : "");
    writeLuckMode(doc, stress ? "wspolne" : "osobne");
    setUpdate(mapping.stats.motivation, stringify(s.motivation || ""));
  }

  for (const [attrName, attrMapping] of Object.entries(mapping.attributes)) {
    const attrData = payload.attributes[attrName];
    if (!attrData) continue;
    setUpdate(attrMapping.initial, stringify(attrData.initial || ""));
    setUpdate(attrMapping.advanced, stringify(attrData.advanced || ""));
    // Zywa wartosc aktualna (uwzglednia bonusy cech z talentow +cecha).
    const attrCurrent = attrData.current || attrData.initial + attrData.advanced;
    setUpdate(attrMapping.current, stringify(attrCurrent));
  }

  // Wiersz zaawansowany -> nazwa umiejetnosci (do checkboxow rozwijalnosci).
  const advancedRowNames: Record<number, string> = {};

  for (const [skillName, skillMapping] of Object.entries(mapping.skills)) {
    const skillData = payload.skills[skillName];
    if (!skillData) continue;
    // current = cecha + rozwiniecia + modyfikatory (mutacje itp.); fallback dla starszych danych.
    const currentValue = skillData.current || skillData.initial + skillData.advanced;
    setUpdate(skillMapping.advanced_field as string, stringify(skillData.advanced || ""));

    if (skillMapping.type === "basic") {
      const specField = skillMapping.specialization_field as string | null;
      const specValue = (skillMapping.specialization_value as string) ?? "";
      if (specField && extractSpecialization(skillName) !== specValue) {
        setUpdate(specField, stringify(extractSpecialization(skillName)));
      }
      setUpdate(skillMapping.total_field as string, stringify(currentValue || ""));
    } else {
      if (skillMapping.name_field && skillName !== skillMapping.name_value) {
        setUpdate(skillMapping.name_field as string, stringify(skillName));
      }
      if (skillMapping.attribute_field && skillData.attribute !== skillMapping.attribute_value) {
        setUpdate(skillMapping.attribute_field as string, stringify(skillData.attribute));
      }
      setUpdate(skillMapping.initial_field as string, stringify(skillData.initial || ""));
      setUpdate(skillMapping.current_field as string, stringify(currentValue || ""));
      const rowIdx =
        skillMapping.row_index != null
          ? Number(skillMapping.row_index)
          : advancedRowIndexFromField(skillMapping.name_field as string);
      if (rowIdx != null) advancedRowNames[rowIdx] = skillName;
    }
  }

  // Nowe/grupowe umiejetnosci (bez mapowania) -> wolne wiersze zaawansowane.
  const mappedSkills = new Set(Object.keys(mapping.skills));
  const freeSkillRows = [...(mapping.skills_free ?? [])];
  for (const [skillName, skillData] of Object.entries(payload.skills)) {
    if (mappedSkills.has(skillName)) continue;
    const row = freeSkillRows.shift();
    if (!row) break;
    const currentValue = skillData.current || skillData.initial + skillData.advanced;
    setUpdate(row.name_field, stringify(skillName));
    if (row.attribute_field) setUpdate(row.attribute_field, stringify(skillData.attribute));
    setUpdate(row.advanced_field, stringify(skillData.advanced || ""));
    setUpdate(row.initial_field, stringify(skillData.initial || ""));
    setUpdate(row.current_field, stringify(currentValue || ""));
    const rowIdx =
      row.row_index != null
        ? Number(row.row_index)
        : advancedRowIndexFromField(row.name_field);
    if (rowIdx != null) advancedRowNames[rowIdx] = skillName;
  }

  for (const [talentName, talentMapping] of Object.entries(mapping.talents)) {
    const talentData = payload.talents[talentName];
    if (!talentData) {
      setUpdate(talentMapping.name_field as string, "");
      setUpdate(talentMapping.advances_field as string, "");
      setUpdate(talentMapping.description_field as string, "");
      continue;
    }
    if (talentMapping.name_field && talentName !== talentMapping.name_value) {
      setUpdate(talentMapping.name_field as string, stringify(talentName));
    }
    if (
      talentMapping.advances_field &&
      String(talentData.advances ?? "") !== String(talentMapping.advances_value ?? "")
    ) {
      setUpdate(talentMapping.advances_field as string, stringify(talentData.advances ?? ""));
    }
    if (
      talentMapping.description_field &&
      String(talentData.description ?? "") !== String(talentMapping.description_value ?? "")
    ) {
      setUpdate(talentMapping.description_field as string, stringify(talentData.description ?? ""));
    }
  }

  // Nowe talenty -> wolne wiersze karty.
  const mappedTalents = new Set(Object.keys(mapping.talents));
  const freeRows = [...mapping.talents_free];
  for (const [talentName, talentData] of Object.entries(payload.talents)) {
    if (mappedTalents.has(talentName)) continue;
    const row = freeRows.shift();
    if (!row) break;
    setUpdate(row.name_field, stringify(talentName));
    setUpdate(row.advances_field, stringify(talentData.advances ?? ""));
    setUpdate(row.description_field, stringify(talentData.description ?? ""));
  }
  // Mutacje / dary / slabosci -> kolejne wolne wiersze talentow (podpisane i opisane).
  for (const extra of payload.extraTalents ?? []) {
    const row = freeRows.shift();
    if (!row) break;
    setUpdate(row.name_field, extra.name);
    setUpdate(row.advances_field, extra.advances ?? "");
    setUpdate(row.description_field, extra.description);
  }
  if (payload.mutations !== undefined && index.byName["Mutacje"]) {
    setUpdate("Mutacje", payload.mutations);
  }

  // Zaklecia i modlitwy -> tabela na stronie zaklec (wiersze NazwCzaruN).
  if (payload.spells?.length) {
    const rows = Object.keys(index.byName)
      .map((n) => n.match(/^NazwCzaru(\d+)$/))
      .filter((m): m is RegExpMatchArray => Boolean(m))
      .map((m) => Number(m[1]))
      .sort((a, b) => a - b);
    payload.spells.slice(0, rows.length).forEach((s, i) => {
      const n = rows[i];
      setUpdate(`NazwCzaru${n}`, s.name);
      setUpdate(index.byName[`PZ${n}`] ? `PZ${n}` : null, s.cn);
      setUpdate(index.byName[`ZasiegCzaru${n}`] ? `ZasiegCzaru${n}` : null, s.range);
      setUpdate(index.byName[`CelCzaru${n}`] ? `CelCzaru${n}` : null, s.target);
      setUpdate(index.byName[`CzasTrwania${n}`] ? `CzasTrwania${n}` : null, s.duration);
      setUpdate(index.byName[`EfektCzaru${n}`] ? `EfektCzaru${n}` : null, s.effect);
    });
  }

  // Bron i pancerz -> strona 2. Puste listy nie czyszcza karty (np. wpisy reczne w PDF).
  const has = (name: string) =>
    index.byName[name] ? name : fieldNameFor(index, normalizePdfFieldName(name));
  // Opis postaci (wiek, wzrost... ambicje).
  for (const [key, value] of Object.entries(payload.details ?? {})) {
    const field = PDF_DETAIL_FIELDS[key];
    if (field) setUpdate(has(field), value);
  }
  const checks: Record<string, boolean> = {};
  if (payload.weapons?.length) {
    for (let i = 1; i <= 7; i++) {
      const w = payload.weapons[i - 1];
      setUpdate(has(`NazwaBroń${i}`), w?.name ?? "");
      setUpdate(has(`KategoriaRow${i}`), w?.group ?? "");
      setUpdate(has(`ObcBrońRow${i}`), w?.enc ?? "");
      setUpdate(has(`ObcBroń${i}`), w && w.carried ? w.enc : "");
      setUpdate(has(`DługZas${i}`), w?.reach ?? "");
      setUpdate(has(`ObrażBroni${i}`), w?.damage ?? "");
      setUpdate(has(`CechyBroni${i}`), w?.qualities ?? "");
      checks[`PrzySobieBroń${i}`] = Boolean(w?.carried);
    }
    setUpdate(has("SumaObcBroń"), payload.encWeapons ? String(payload.encWeapons) : "");
  }
  if (payload.armour?.length) {
    for (let i = 1; i <= 6; i++) {
      const a = payload.armour[i - 1];
      setUpdate(has(`NazwaRow${i}`), a?.name ?? "");
      setUpdate(has(`LokacjaRow${i}`), a?.locations ?? "");
      setUpdate(has(`ObcPancBaza${i}`), a?.enc ?? "");
      setUpdate(has(`ObcPancerz${i}`), a && a.worn ? a.enc : "");
      setUpdate(has(`PPRow${i}`), a?.ap ?? "");
      setUpdate(has(`CechyRow${i}`), a?.qualities ?? "");
      checks[`NaSobiePanc${i}`] = Boolean(a?.worn);
      checks[`PrzySobiePanc${i}`] = Boolean(a && !a.worn);
    }
    for (const [key, [apField, totalField]] of Object.entries(PDF_AP_FIELDS)) {
      const v = payload.armourPoints?.[key];
      setUpdate(has(apField), v ? String(v.ap) : "");
      setUpdate(has(totalField), v ? String(v.total) : "");
    }
    setUpdate(has("SumaObcPancerz"), payload.encArmour ? String(payload.encArmour) : "");
  }
  if (payload.shield) setUpdate(has("Tarcza"), String(payload.shield));

  // Wyposazenie: pozycje obecne na karcie zostaja w swoich wierszach (Obciazenie obok
  // wpisuje gracz), usuniete zwalniaja wiersz, nowe ida do wolnych.
  if (payload.trappings) {
    const rest = [...payload.trappings];
    const free: number[] = [];
    for (let i = 1; i <= TRAPPING_ROWS; i++) {
      const current = readFieldValue(index, normalizePdfFieldName(trappingField(i)));
      const at = current ? rest.indexOf(current) : -1;
      if (at >= 0) rest.splice(at, 1);
      else free.push(i);
    }
    // Wszystkie wiersze zajete: nowe pozycje dopisujemy do ostatniego, zeby nic nie zginelo.
    if (!free.length && rest.length) {
      const last = readFieldValue(index, normalizePdfFieldName(trappingField(TRAPPING_ROWS)));
      setUpdate(has(trappingField(TRAPPING_ROWS)), [last, ...rest].filter(Boolean).join(", "));
    }
    free.forEach((row, i) => {
      // Ostatni wolny wiersz zbiera nadmiar, zeby nic nie zginelo.
      const text = i === free.length - 1 ? rest.slice(i).join(", ") : (rest[i] ?? "");
      setUpdate(has(trappingField(row)), text);
      setUpdate(has(`WyposażenieObcBaza${row}`), "");
    });
  }
  for (const key of ["zk", "s", "p"] as const) {
    const name = PDF_MONEY_FIELDS[key];
    if (payload.money && index.byName[name]) setUpdate(name, payload.money[key] ? String(payload.money[key]) : "");
  }

  // Profesja / klasa / sciezka.
  const professionFieldMap: Record<string, string> = {
    class: "class_field",
    profession: "profession_field",
    level_text: "level_field",
    path_text: "path_field",
    species: "species_field"
  };
  for (const [valueKey, fieldKey] of Object.entries(professionFieldMap)) {
    const fieldName = mapping.profession[fieldKey];
    if (fieldName && valueKey in payload.profession) {
      setUpdate(fieldName, stringify(payload.profession[valueKey]));
    }
  }

  // Zastosuj aktualizacje przez surowe /V (bez regeneracji wygladu przez pdf-lib).
  // "Brak Imienia" to tylko zastepcza nazwa w programie - nie wpisujemy jej do karty.
  const nameField = mapping.character_name;
  if (nameField && updates[nameField] === "Brak Imienia") delete updates[nameField];
  const blank = (v: string) => v.trim() === "" || v.trim() === "0";
  for (const [fieldName, value] of Object.entries(updates)) {
    const field = index.byName[fieldName];
    if (!field) continue;
    // Pusta wartosc i "0" sa rownowazne - zostawiamy zapis z karty (bez zmian).
    if (blank(value) && field instanceof PDFTextField && blank(field.getText() ?? "")) continue;
    setRawFieldValue(field, value);
  }
  // Checkboxy broni/pancerza ("przy sobie" / "na sobie").
  for (const [fieldName, on] of Object.entries(checks)) {
    const real = has(fieldName);
    const field = real ? index.byName[real] : undefined;
    if (!(field instanceof PDFCheckBox)) continue;
    try {
      if (on) field.check();
      else field.uncheck();
    } catch {
      // Uszkodzony checkbox w szablonie - pomijamy.
    }
  }

  // Checkboxy "rozwijalne w profesji" (10 cech + 26 podstawowych + 20 zaawansowanych).
  const flags: boolean[] = new Array(PDF_PAGE_ONE_PROFESSION_CHECKBOX_COUNT).fill(false);
  const attrCodes = Object.keys(PDF_ATTRIBUTE_FIELDS);
  attrCodes.forEach((code, i) => {
    flags[i] = Boolean(payload.attributes[code]?.profession_available);
  });
  // Podstawowe: pole sumy (total_field) -> nazwa umiejetnosci z mapowania.
  const basicNameByTotal: Record<string, string> = {};
  for (const [name, m] of Object.entries(mapping.skills)) {
    if (m.type === "basic" && m.total_field) {
      basicNameByTotal[normalizePdfFieldName(String(m.total_field))] = name;
    }
  }
  PDF_BASIC_SKILL_LAYOUT.forEach((layout, j) => {
    const name = basicNameByTotal[normalizePdfFieldName(layout.total_field)];
    flags[10 + j] = Boolean(name && payload.skills[name]?.profession_available);
  });
  // Zaawansowane: wiersz -> nazwa (mapowane + nowo dopisane w wolnych wierszach).
  PDF_ADVANCED_SKILL_ROWS.forEach((rowIndex, k) => {
    const name = advancedRowNames[rowIndex];
    flags[36 + k] = Boolean(name && payload.skills[name]?.profession_available);
  });
  setPageCheckboxes(doc, 0, flags);

  // Wymus regeneracje wygladu pol przez czytnik PDF.
  form.acroForm.dict.set(PDFName.of("NeedAppearances"), PDFBool.True);

  // KRYTYCZNE: nie pozwalamy pdf-lib regenerowac wygladu pol - wbudowany font
  // WinAnsi nie koduje polskich znakow (np. 0x0105) i rzucilby wyjatkiem.
  // Wartosci zapisujemy surowo (/V), a wyglad odtwarza czytnik (NeedAppearances).
  return doc.save({ updateFieldAppearances: false });
}
