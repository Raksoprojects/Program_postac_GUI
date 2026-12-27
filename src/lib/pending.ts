/**
 * Silnik oczekujacych zmian (port z logiki pending_changes w Postac_program_gui.py).
 *
 * Model "na zywo": zakup od razu zmniejsza dostepne PD i zapisuje delte w pending.
 * Zatwierdzenie przenosi koszt do "wydane" i utrwala bazowe poziomy. Cofniecie
 * przywraca poziomy i zwraca PD. Tryb kosztu (spoza profesji / zgoda MG) dostarcza
 * warstwa UI przez resolwery, dzieki czemu silnik pozostaje niezalezny od interfejsu.
 */

import { calculateAdvancementCost, calculateTalentCost } from "./rules";
import type { AdvancementType } from "./rules";
import type { DataManager } from "./character";
import type { MiracleEntry, SpellEntry, TalentMax } from "./types";

export interface PendingChanges {
  attribute_changes: Record<string, number>;
  skill_changes: Record<string, number>;
  talent_changes: Record<string, number>;
  new_skills: Set<string>;
  new_talents: Set<string>;
  /** Zaklecia i cuda poznane w tej sesji (koszt w entry.cost). */
  new_spells: Set<string>;
  new_miracles: Set<string>;
  experience_delta: number;
  /** Awanse profesji w tej sesji (koszt w PD i opisy do podsumowania). */
  career_advances: { text: string; cost: number }[];
  /** Stan kariery sprzed pierwszego awansu - przywracany przy cofnieciu. */
  career_snapshot: CareerSnapshot | null;
}

/** Stan kariery postaci do cofniecia awansu. */
export interface CareerSnapshot {
  careerPath: DataManager["careerPath"];
  currentCareer: string;
  currentCareerLevel: number;
  characterClass: string;
}

/** Tryb kosztu: rozwoj spoza profesji (x2) i ewentualna zgoda MG (znosi x2). */
export interface CostMode {
  outOfProfession: boolean;
  gmApproved: boolean;
}

export type AdvancementModeResolver = (type: AdvancementType, name: string) => CostMode;
export type TalentModeResolver = () => CostMode;

/** Wynik operacji zakupu/sprzedazy. */
export interface OpResult {
  ok: boolean;
  /** Koszt (przy zakupie) lub zwrot (przy cofnieciu) w PD. */
  amount?: number;
  /** Powod niepowodzenia: 'insufficient' | 'max' | 'min' | 'missing'. */
  reason?: "insufficient" | "max" | "min" | "missing";
}

export interface ConfirmDetail {
  text: string;
  cost: number;
}

export interface ConfirmResult {
  totalCost: number;
  details: ConfirmDetail[];
}

export function createEmptyPending(): PendingChanges {
  return {
    attribute_changes: {},
    skill_changes: {},
    talent_changes: {},
    new_skills: new Set<string>(),
    new_talents: new Set<string>(),
    new_spells: new Set<string>(),
    new_miracles: new Set<string>(),
    experience_delta: 0,
    career_advances: [],
    career_snapshot: null
  };
}

/** Czy istnieja jakiekolwiek oczekujace zmiany. */
export function hasPending(p: PendingChanges): boolean {
  return (
    Object.keys(p.attribute_changes).length > 0 ||
    Object.keys(p.skill_changes).length > 0 ||
    Object.keys(p.talent_changes).length > 0 ||
    p.new_skills.size > 0 ||
    p.new_talents.size > 0 ||
    p.new_spells.size > 0 ||
    p.new_miracles.size > 0 ||
    p.experience_delta !== 0 ||
    p.career_advances.length > 0
  );
}

/** Liczba oczekujacych zmian do pokazania w UI (mirror _get_pending_change_count). */
export function pendingCount(p: PendingChanges): number {
  let count = 0;
  for (const changes of [p.attribute_changes, p.skill_changes, p.talent_changes]) {
    for (const change of Object.values(changes)) count += Math.abs(change);
  }
  count += p.new_skills.size;
  count += p.new_talents.size;
  count += p.new_spells.size;
  count += p.new_miracles.size;
  if (p.experience_delta) count += 1;
  count += p.career_advances.length;
  return count;
}

const DEFAULT_MODE: CostMode = { outOfProfession: false, gmApproved: false };

/**
 * Silnik operujacy na DataManager. Resolwery trybu kosztu sa opcjonalne -
 * domyslnie traktuja kazdy rozwoj jako "w profesji".
 */
export class PendingEngine {
  pending: PendingChanges = createEmptyPending();
  /** Faktyczna suma PD odjeta od 'available' przy zakupach (koszt - zwrot). */
  private spentDelta = 0;

  constructor(
    private dm: DataManager,
    private advMode: AdvancementModeResolver = () => DEFAULT_MODE,
    private talentMode: TalentModeResolver = () => DEFAULT_MODE
  ) {}

  /** Podmienia kontener pending (np. po wczytaniu/utworzeniu postaci). */
  reset(): void {
    this.pending = createEmptyPending();
    this.spentDelta = 0;
  }

  has(): boolean {
    return hasPending(this.pending);
  }

  count(): number {
    return pendingCount(this.pending);
  }

  // ----- Cechy / umiejetnosci -------------------------------------------

  private increaseAdvancement(
    type: AdvancementType,
    name: string,
    amount: number
  ): OpResult {
    const data =
      type === "cecha" ? this.dm.attributes[name] : this.dm.skills[name];
    if (!data) return { ok: false, reason: "missing" };
    const key = type === "cecha" ? "attribute_changes" : "skill_changes";

    const mode = this.advMode(type, name);
    const cost = calculateAdvancementCost(
      type,
      data.advanced,
      amount,
      mode.outOfProfession,
      mode.gmApproved
    );

    if (this.dm.experience.available < cost) {
      return { ok: false, amount: cost, reason: "insufficient" };
    }

    this.pending[key][name] = (this.pending[key][name] ?? 0) + amount;
    data.advanced += amount;
    this.dm.experience.available -= cost;
    this.spentDelta += cost;
    this.dm.recompute();
    if (type === "cecha") this.dm.recomputeWounds();
    return { ok: true, amount: cost };
  }

  private decreaseAdvancement(
    type: AdvancementType,
    name: string,
    amount: number
  ): OpResult {
    const data =
      type === "cecha" ? this.dm.attributes[name] : this.dm.skills[name];
    if (!data) return { ok: false, reason: "missing" };
    const key = type === "cecha" ? "attribute_changes" : "skill_changes";

    const minimum =
      type === "cecha"
        ? data.base_advanced
        : "is_new" in data && data.is_new
          ? 0
          : data.base_advanced;

    const currentAdv = data.advanced;
    if (currentAdv - amount < minimum) {
      return { ok: false, reason: "min" };
    }

    const mode = this.advMode(type, name);
    const refund = calculateAdvancementCost(
      type,
      currentAdv - amount,
      amount,
      mode.outOfProfession,
      mode.gmApproved
    );

    this.pending[key][name] = (this.pending[key][name] ?? 0) - amount;
    data.advanced -= amount;
    this.dm.experience.available += refund;
    this.spentDelta -= refund;
    this.dm.recompute();
    if (type === "cecha") this.dm.recomputeWounds();
    return { ok: true, amount: refund };
  }

  increaseAttribute(name: string, amount = 1): OpResult {
    return this.increaseAdvancement("cecha", name, amount);
  }

  decreaseAttribute(name: string, amount = 1): OpResult {
    return this.decreaseAdvancement("cecha", name, amount);
  }

  increaseSkill(name: string, amount = 1): OpResult {
    return this.increaseAdvancement("umiejetnosc", name, amount);
  }

  decreaseSkill(name: string, amount = 1): OpResult {
    return this.decreaseAdvancement("umiejetnosc", name, amount);
  }

  /** Maksymalna liczba rozwiniec mozliwa przy aktualnym PD (mirror get_max_advancements). */
  maxAdvancements(type: AdvancementType, name: string): number {
    const data =
      type === "cecha" ? this.dm.attributes[name] : this.dm.skills[name];
    if (!data) return 0;
    const mode = this.advMode(type, name);
    const available = this.dm.experience.available;
    let maxAdv = 0;
    for (;;) {
      const cost = calculateAdvancementCost(
        type,
        data.advanced,
        maxAdv + 1,
        mode.outOfProfession,
        mode.gmApproved
      );
      if (available >= cost) maxAdv += 1;
      else break;
    }
    return maxAdv;
  }

  // ----- Talenty ---------------------------------------------------------

  /** Czy po dokupieniu 'amount' nie przekroczymy twardego Max. */
  talentBelowMax(name: string, amount: number): boolean {
    const talent = this.dm.talents[name];
    if (!talent) return false;
    const limit = this.dm.talentMaxAdvances(name);
    if (limit === null) return true;
    return talent.advances + amount <= limit;
  }

  increaseTalent(name: string, amount = 1): OpResult {
    const talent = this.dm.talents[name];
    if (!talent) return { ok: false, reason: "missing" };
    if (!this.talentBelowMax(name, amount)) return { ok: false, reason: "max" };

    const mode = this.talentMode();
    const cost = calculateTalentCost(
      talent.advances,
      amount,
      mode.outOfProfession,
      mode.gmApproved
    );
    if (this.dm.experience.available < cost) {
      return { ok: false, amount: cost, reason: "insufficient" };
    }

    this.pending.talent_changes[name] = (this.pending.talent_changes[name] ?? 0) + amount;
    talent.advances += amount;
    this.dm.experience.available -= cost;
    this.spentDelta += cost;
    return { ok: true, amount: cost };
  }

  decreaseTalent(name: string, amount = 1): OpResult {
    const talent = this.dm.talents[name];
    if (!talent) return { ok: false, reason: "missing" };

    const minimum = talent.base_advances ?? 0;
    if (talent.advances - amount < minimum) return { ok: false, reason: "min" };

    const mode = this.talentMode();
    const refund = calculateTalentCost(
      talent.advances - amount,
      amount,
      mode.outOfProfession,
      mode.gmApproved
    );

    this.pending.talent_changes[name] = (this.pending.talent_changes[name] ?? 0) - amount;
    talent.advances -= amount;
    this.dm.experience.available += refund;
    this.spentDelta -= refund;
    return { ok: true, amount: refund };
  }

  // ----- Dodawanie nowych umiejetnosci / talentow ------------------------

  /** Dodaje nowa umiejetnosc i oznacza ja jako oczekujaca. */
  addNewSkill(name: string, attribute: string, initial = 0, advanced = 0): boolean {
    const added = this.dm.addSkill(name, attribute, initial, advanced, true);
    if (!added) return false;
    this.pending.new_skills.add(name);
    return true;
  }

  /**
   * Dodaje nowy talent (1 wykupienie) i oznacza go jako oczekujacy.
   * Pierwsze wykupienie talentu kosztuje PD (jak rozwiniecie 0->1), wiec PD
   * jest pobierane od razu z weryfikacja dostepnosci. Zwraca false, gdy talent
   * juz istnieje albo brakuje PD (wtedy talent NIE jest dodawany).
   */
  addNewTalent(
    name: string,
    description = "",
    maxInfo: TalentMax | null = null,
    tests: string | null = null,
    source = "Lista",
    isCustom = false
  ): boolean {
    if (name in this.dm.talents) return false;

    const mode = this.talentMode();
    const cost = calculateTalentCost(0, 1, mode.outOfProfession, mode.gmApproved);
    if (this.dm.experience.available < cost) return false;

    const added = this.dm.addTalent(
      name,
      1,
      description,
      maxInfo,
      tests,
      source,
      isCustom,
      true
    );
    if (!added) return false;

    this.pending.new_talents.add(name);
    this.pending.talent_changes[name] = (this.pending.talent_changes[name] ?? 0) + 1;
    this.dm.experience.available -= cost;
    this.spentDelta += cost;
    return true;
  }

  // ----- Zaklecia i cuda ---------------------------------------------------

  /**
   * Poznaje zaklecie (kind "spell") albo cud ("miracle") za entry.cost PD.
   * Zwraca false, gdy juz znane albo brakuje PD.
   */
  learn(kind: "spell" | "miracle", entry: SpellEntry | MiracleEntry): OpResult {
    const store = kind === "spell" ? this.dm.spells : this.dm.miracles;
    if (entry.name in store) return { ok: false, reason: "missing" };
    if (this.dm.experience.available < entry.cost) {
      return { ok: false, amount: entry.cost, reason: "insufficient" };
    }
    (store as Record<string, SpellEntry | MiracleEntry>)[entry.name] = { ...entry, is_new: true };
    (kind === "spell" ? this.pending.new_spells : this.pending.new_miracles).add(entry.name);
    this.dm.experience.available -= entry.cost;
    this.spentDelta += entry.cost;
    if (kind === "spell") this.dm.applyStoneCurse([entry.name]);
    return { ok: true, amount: entry.cost };
  }

  /** Cofa poznanie nowego (niezatwierdzonego) zaklecia/cudu ze zwrotem PD. */
  unlearn(kind: "spell" | "miracle", name: string): OpResult {
    const store = kind === "spell" ? this.dm.spells : this.dm.miracles;
    const entry = store[name];
    if (!entry?.is_new) return { ok: false, reason: "min" };
    delete store[name];
    (kind === "spell" ? this.pending.new_spells : this.pending.new_miracles).delete(name);
    this.dm.experience.available += entry.cost;
    this.spentDelta -= entry.cost;
    if (kind === "spell" && "curse" in entry) this.dm.syncStoneCurse();
    return { ok: true, amount: entry.cost };
  }

  // ----- Doswiadczenie ---------------------------------------------------

  /** PD odjete od dostepnych w tej sesji (zakupy i awanse, minus zwroty). */
  get spent(): number {
    return this.spentDelta;
  }

  /**
   * Awans profesji jako zmiana oczekujaca: odejmuje koszt, zapamietuje stan
   * kariery sprzed pierwszego awansu (cofniecie go przywraca) i wykonuje awans.
   */
  advanceCareer(cost: number, text: string, apply: () => void): void {
    if (!this.pending.career_snapshot) {
      this.pending.career_snapshot = {
        careerPath: this.dm.careerPath.map((s) => ({ ...s })),
        currentCareer: this.dm.currentCareer,
        currentCareerLevel: this.dm.currentCareerLevel,
        characterClass: this.dm.characterClass
      };
    }
    this.dm.experience.available -= cost;
    this.spentDelta += cost;
    this.pending.career_advances.push({ text, cost });
    apply();
  }

  /** Zmienia dostepne PD o delte (np. nagroda od MG). Sledzone jako pending. */
  changeExperience(delta: number): void {
    this.dm.experience.available += delta;
    this.dm.experience.total += delta;
    this.pending.experience_delta += delta;
  }

  // ----- Zatwierdzanie / cofanie ----------------------------------------

  /** Oblicza calkowity koszt oczekujacych zmian wraz z opisem pozycji. */
  computeCost(): ConfirmResult {
    let totalCost = 0;
    const details: ConfirmDetail[] = [];

    for (const [name, count] of Object.entries(this.pending.attribute_changes)) {
      if (count > 0) {
        const currentAdv = this.dm.attributes[name].advanced - count;
        const mode = this.advMode("cecha", name);
        const cost = calculateAdvancementCost(
          "cecha",
          currentAdv,
          count,
          mode.outOfProfession,
          mode.gmApproved
        );
        totalCost += cost;
        const note =
          mode.outOfProfession && !mode.gmApproved
            ? " [spoza profesji x2]"
            : mode.outOfProfession
              ? " [spoza profesji, zgoda MG]"
              : "";
        details.push({ text: `Cecha ${name}: +${count} rozwiniec${note}`, cost });
      }
    }

    for (const [name, count] of Object.entries(this.pending.skill_changes)) {
      if (count > 0) {
        const currentAdv = this.dm.skills[name].advanced - count;
        const mode = this.advMode("umiejetnosc", name);
        const cost = calculateAdvancementCost(
          "umiejetnosc",
          currentAdv,
          count,
          mode.outOfProfession,
          mode.gmApproved
        );
        totalCost += cost;
        const note =
          mode.outOfProfession && !mode.gmApproved
            ? " [spoza profesji x2]"
            : mode.outOfProfession
              ? " [spoza profesji, zgoda MG]"
              : "";
        details.push({ text: `Umiejetnosc ${name}: +${count} rozwiniec${note}`, cost });
      }
    }

    const talentMode = this.talentMode();
    for (const [name, count] of Object.entries(this.pending.talent_changes)) {
      if (count > 0) {
        const talent = this.dm.talents[name];
        const start = Math.max(0, (talent?.advances ?? count) - count);
        const cost = calculateTalentCost(
          start,
          count,
          talentMode.outOfProfession,
          talentMode.gmApproved
        );
        totalCost += cost;
        details.push({ text: `Talent ${name}: +${count} wykupien`, cost });
      }
    }

    for (const name of this.pending.new_spells) {
      const cost = this.dm.spells[name]?.cost ?? 0;
      totalCost += cost;
      details.push({ text: `Zaklęcie ${name}`, cost });
    }
    for (const name of this.pending.new_miracles) {
      const cost = this.dm.miracles[name]?.cost ?? 0;
      totalCost += cost;
      details.push({ text: `Cud ${name}`, cost });
    }
    for (const adv of this.pending.career_advances) {
      totalCost += adv.cost;
      details.push(adv);
    }

    return { totalCost, details };
  }

  /** Zatwierdza oczekujace zmiany: przenosi koszt do "wydane", utrwala bazy. */
  confirm(): ConfirmResult {
    // Rozbicie po pozycjach (informacyjnie), ale kwota nadrzedna = faktycznie
    // odjete PD (spentDelta), aby zapis zgadzal sie z odjeciem na biezaco.
    const details = this.computeCost().details;
    const totalCost = this.spentDelta;

    this.dm.experience.spent += totalCost;
    this.dm.experience.total = this.dm.experience.available + this.dm.experience.spent;

    for (const name of Object.keys(this.pending.attribute_changes)) {
      this.dm.attributes[name].base_advanced = this.dm.attributes[name].advanced;
    }
    for (const name of Object.keys(this.pending.skill_changes)) {
      this.dm.skills[name].base_advanced = this.dm.skills[name].advanced;
    }
    for (const name of this.pending.new_skills) {
      if (this.dm.skills[name]) {
        this.dm.skills[name].base_advanced = this.dm.skills[name].advanced;
        this.dm.skills[name].is_new = false;
      }
    }
    for (const name of Object.keys(this.pending.talent_changes)) {
      if (this.dm.talents[name]) {
        this.dm.talents[name].base_advances = this.dm.talents[name].advances;
      }
    }
    for (const name of this.pending.new_talents) {
      if (this.dm.talents[name]) {
        this.dm.talents[name].base_advances = this.dm.talents[name].advances;
        this.dm.talents[name].is_new = false;
      }
    }
    for (const name of this.pending.new_spells) {
      if (this.dm.spells[name]) this.dm.spells[name].is_new = false;
    }
    for (const name of this.pending.new_miracles) {
      if (this.dm.miracles[name]) this.dm.miracles[name].is_new = false;
    }

    this.reset();
    return { totalCost, details };
  }

  /** Cofa oczekujace zmiany: przywraca poziomy, usuwa nowe, zwraca PD. Zwraca refund. */
  revert(): number {
    // Zwracamy dokladnie tyle PD, ile faktycznie odjeto przy zakupach.
    const totalRefund = this.spentDelta;

    for (const name of Object.keys(this.pending.attribute_changes)) {
      this.dm.attributes[name].advanced = this.dm.attributes[name].base_advanced;
    }

    for (const name of Object.keys(this.pending.skill_changes)) {
      if (this.dm.skills[name]) {
        this.dm.skills[name].advanced = this.dm.skills[name].base_advanced;
      }
    }

    for (const name of this.pending.new_skills) {
      delete this.dm.skills[name];
    }

    for (const name of Object.keys(this.pending.talent_changes)) {
      if (this.dm.talents[name]) {
        this.dm.talents[name].advances = this.dm.talents[name].base_advances ?? 0;
      }
    }

    for (const name of this.pending.new_talents) {
      delete this.dm.talents[name];
    }
    const cursed = [...this.pending.new_spells].some((name) => this.dm.spells[name]?.curse);
    for (const name of this.pending.new_spells) delete this.dm.spells[name];
    if (cursed) this.dm.syncStoneCurse();
    for (const name of this.pending.new_miracles) delete this.dm.miracles[name];
    // Awanse profesji: przywrocenie kariery sprzed pierwszego awansu.
    const snap = this.pending.career_snapshot;
    if (snap) {
      this.dm.careerPath = snap.careerPath.map((s) => ({ ...s }));
      this.dm.currentCareer = snap.currentCareer;
      this.dm.currentCareerLevel = snap.currentCareerLevel;
      this.dm.characterClass = snap.characterClass;
    }

    this.dm.experience.available += totalRefund;
    this.dm.experience.available -= this.pending.experience_delta;
    this.dm.experience.total -= this.pending.experience_delta;

    this.reset();
    return totalRefund;
  }
}
