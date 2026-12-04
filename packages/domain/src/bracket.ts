/**
 * 싱글엘리미네이션 대진표 생성 로직
 * - 랜덤 또는 시드 배치
 * - 부전승(bye) 처리 (non-power-of-two)
 * - 수동 편집 (슬롯 스왑, 페어 설정)
 */

export interface BracketParticipant {
  id: string;
  name: string;
  seed?: number;
}

export interface BracketSlot {
  id: string;
  round: number;
  position: number;
  participant1Id?: string;
  participant2Id?: string;
  winnerId?: string;
  bye: boolean;
}

export interface BracketResult {
  slots: BracketSlot[];
  totalRounds: number;
  bracketSize: number;
}

function uuid(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function nextPowerOfTwo(n: number): number {
  if (n <= 1) return 2;
  let power = 1;
  while (power < n) {
    power *= 2;
  }
  return power;
}

export function roundsNeeded(participantCount: number): number {
  if (participantCount <= 1) return 0;
  return Math.ceil(Math.log2(participantCount));
}

function standardSeedPositions(bracketSize: number): number[] {
  if (bracketSize < 2) return [];
  if (bracketSize === 2) return [0, 1];

  const positions: number[] = [];
  const seeds = Array.from({ length: bracketSize }, (_, i) => i + 1);

  function placeSeeds(start: number, end: number, seedList: number[]): void {
    if (seedList.length === 0) return;
    if (seedList.length === 1) {
      positions[start] = seedList[0]! - 1;
      return;
    }
    const mid = Math.floor((start + end) / 2);
    const upper: number[] = [];
    const lower: number[] = [];
    for (let i = 0; i < seedList.length; i++) {
      if (i % 2 === 0) upper.push(seedList[i]!);
      else lower.push(seedList[i]!);
    }
    placeSeeds(start, mid, upper);
    placeSeeds(mid + 1, end, lower);
  }

  placeSeeds(0, bracketSize - 1, seeds);
  return positions;
}

export interface GenerateBracketOptions {
  mode: "random" | "seeded";
  randomFn?: () => number;
}

export function generateSingleEliminationBracket(
  participants: BracketParticipant[],
  options: GenerateBracketOptions = { mode: "random" },
): BracketResult {
  const count = participants.length;
  if (count < 2) {
    return { slots: [], totalRounds: 0, bracketSize: 0 };
  }

  const bracketSize = nextPowerOfTwo(count);
  const totalRounds = roundsNeeded(count);
  const byeCount = bracketSize - count;

  let ordered: BracketParticipant[];
  if (options.mode === "seeded") {
    const seeded = participants.filter((p) => p.seed != null).sort((a, b) => a.seed! - b.seed!);
    const unseeded = participants.filter((p) => p.seed == null);
    const random = options.randomFn ?? Math.random;
    for (let i = unseeded.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [unseeded[i], unseeded[j]] = [unseeded[j]!, unseeded[i]!];
    }
    ordered = [...seeded, ...unseeded];
  } else {
    ordered = [...participants];
    const random = options.randomFn ?? Math.random;
    for (let i = ordered.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [ordered[i], ordered[j]] = [ordered[j]!, ordered[i]!];
    }
  }

  const seedPositions = standardSeedPositions(bracketSize);
  const placements: (BracketParticipant | null)[] = new Array(bracketSize).fill(null);

  for (let i = 0; i < ordered.length; i++) {
    const pos = seedPositions[i];
    if (pos !== undefined) {
      placements[pos] = ordered[i]!;
    }
  }

  const slots: BracketSlot[] = [];

  const firstRoundMatchCount = bracketSize / 2;
  for (let pos = 0; pos < firstRoundMatchCount; pos++) {
    const p1 = placements[pos * 2];
    const p2 = placements[pos * 2 + 1];
    const isBye = !p1 || !p2;
    const slot: BracketSlot = {
      id: uuid(),
      round: 1,
      position: pos,
      participant1Id: p1?.id,
      participant2Id: p2?.id,
      bye: isBye,
      winnerId: isBye ? (p1?.id ?? p2?.id) : undefined,
    };
    slots.push(slot);
  }

  let prevRoundCount = firstRoundMatchCount;
  for (let round = 2; round <= totalRounds; round++) {
    const matchCount = prevRoundCount / 2;
    for (let pos = 0; pos < matchCount; pos++) {
      slots.push({
        id: uuid(),
        round,
        position: pos,
        bye: false,
      });
    }
    prevRoundCount = matchCount;
  }

  return { slots, totalRounds, bracketSize };
}

export function advanceWinner(slots: BracketSlot[], slotId: string, winnerId: string): BracketSlot[] {
  const updated = slots.map((s) => (s.id === slotId ? { ...s, winnerId } : s));
  const slot = updated.find((s) => s.id === slotId);
  if (!slot) return updated;

  const nextRound = slot.round + 1;
  const nextPosition = Math.floor(slot.position / 2);
  const isUpperHalf = slot.position % 2 === 0;

  const nextSlot = updated.find((s) => s.round === nextRound && s.position === nextPosition);
  if (nextSlot) {
    if (isUpperHalf) {
      nextSlot.participant1Id = winnerId;
    } else {
      nextSlot.participant2Id = winnerId;
    }
  }

  return updated;
}

export function swapSlots(
  slots: BracketSlot[],
  slotId1: string,
  side1: 1 | 2,
  slotId2: string,
  side2: 1 | 2,
): BracketSlot[] {
  const slot1 = slots.find((s) => s.id === slotId1);
  const slot2 = slots.find((s) => s.id === slotId2);
  if (!slot1 || !slot2) return slots;
  if (slot1.round !== 1 || slot2.round !== 1) return slots;

  const p1 = side1 === 1 ? slot1.participant1Id : slot1.participant2Id;
  const p2 = side2 === 1 ? slot2.participant1Id : slot2.participant2Id;

  return slots.map((s) => {
    if (s.id === slotId1) {
      const updated = { ...s };
      if (side1 === 1) updated.participant1Id = p2;
      else updated.participant2Id = p2;
      updated.bye = !updated.participant1Id || !updated.participant2Id;
      updated.winnerId = updated.bye ? (updated.participant1Id ?? updated.participant2Id) : undefined;
      return updated;
    }
    if (s.id === slotId2) {
      const updated = { ...s };
      if (side2 === 1) updated.participant1Id = p1;
      else updated.participant2Id = p1;
      updated.bye = !updated.participant1Id || !updated.participant2Id;
      updated.winnerId = updated.bye ? (updated.participant1Id ?? updated.participant2Id) : undefined;
      return updated;
    }
    return s;
  });
}

export function setSlotPair(
  slots: BracketSlot[],
  slotId: string,
  participant1Id?: string,
  participant2Id?: string,
): BracketSlot[] {
  return slots.map((s) => {
    if (s.id !== slotId || s.round !== 1) return s;
    const isBye = !participant1Id || !participant2Id;
    return {
      ...s,
      participant1Id,
      participant2Id,
      bye: isBye,
      winnerId: isBye ? (participant1Id ?? participant2Id) : undefined,
    };
  });
}

export function getRoundLabel(round: number, totalRounds: number): string {
  const remaining = totalRounds - round;
  if (remaining === 0) return "결승";
  if (remaining === 1) return "4강";
  if (remaining === 2) return "8강";
  if (remaining === 3) return "16강";
  return `${round}라운드`;
}

export function getSlotsByRound(slots: BracketSlot[]): Map<number, BracketSlot[]> {
  const byRound = new Map<number, BracketSlot[]>();
  for (const slot of slots) {
    const list = byRound.get(slot.round) ?? [];
    list.push(slot);
    byRound.set(slot.round, list);
  }
  for (const list of byRound.values()) {
    list.sort((a, b) => a.position - b.position);
  }
  return byRound;
}
