/**
 * Awans profesji jako zmiana oczekujaca (cofniecie przywraca profesje i PD).
 * Funkcja bez stanu UI - store wywoluje ja i dopisuje historie.
 */

import type { DataManager } from "./character";
import * as gameData from "./gameData";
import type { PendingEngine } from "./pending";

export interface AdvanceResult {
  ok: boolean;
  cost: number;
  /** "same" - ta sama profesja na tym samym albo nizszym poziomie; "insufficient" - za malo PD. */
  reason?: "same" | "insufficient";
  /** Nazwa profesji docelowej (kanoniczna, gdy rozpoznana). */
  target: string;
}

export function advanceCareer(dm: DataManager, engine: PendingEngine, profession: string, level: number): AdvanceResult {
  const target = gameData.resolveProfessionName(profession) ?? profession.trim();
  // Ta sama profesja na tym samym albo nizszym poziomie to nie awans.
  if (
    dm.currentCareer &&
    gameData.normalize(target) === gameData.normalize(dm.currentCareer) &&
    level <= dm.currentCareerLevel
  ) {
    return { ok: false, cost: 0, reason: "same", target };
  }
  const completion = dm.currentCareerCompletion();
  const sameClass = gameData.classOfCareer(target) === dm.characterClass && dm.characterClass !== "";
  const cost = gameData.careerTransitionCost(completion.completed, sameClass);
  if (dm.experience.available < cost) return { ok: false, cost, reason: "insufficient", target };
  engine.advanceCareer(cost, `Awans: ${target} (poziom ${level})`, () => dm.advanceToCareer(target, level));
  return { ok: true, cost, target };
}
