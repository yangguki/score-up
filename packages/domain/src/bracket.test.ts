import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  generateSingleEliminationBracket,
  nextPowerOfTwo,
  roundsNeeded,
  advanceWinner,
  swapSlots,
  setSlotPair,
  getRoundLabel,
  getSlotsByRound,
  type BracketParticipant,
} from "./bracket";

describe("bracket utilities", () => {
  it("nextPowerOfTwo", () => {
    assert.equal(nextPowerOfTwo(1), 2);
    assert.equal(nextPowerOfTwo(2), 2);
    assert.equal(nextPowerOfTwo(3), 4);
    assert.equal(nextPowerOfTwo(4), 4);
    assert.equal(nextPowerOfTwo(5), 8);
    assert.equal(nextPowerOfTwo(7), 8);
    assert.equal(nextPowerOfTwo(8), 8);
    assert.equal(nextPowerOfTwo(9), 16);
  });

  it("roundsNeeded", () => {
    assert.equal(roundsNeeded(1), 0);
    assert.equal(roundsNeeded(2), 1);
    assert.equal(roundsNeeded(3), 2);
    assert.equal(roundsNeeded(4), 2);
    assert.equal(roundsNeeded(5), 3);
    assert.equal(roundsNeeded(8), 3);
    assert.equal(roundsNeeded(9), 4);
    assert.equal(roundsNeeded(16), 4);
  });

  it("getRoundLabel", () => {
    assert.equal(getRoundLabel(1, 1), "결승");
    assert.equal(getRoundLabel(1, 2), "4강");
    assert.equal(getRoundLabel(2, 2), "결승");
    assert.equal(getRoundLabel(1, 3), "8강");
    assert.equal(getRoundLabel(2, 3), "4강");
    assert.equal(getRoundLabel(3, 3), "결승");
    assert.equal(getRoundLabel(1, 4), "16강");
  });
});

describe("generateSingleEliminationBracket", () => {
  it("returns empty for less than 2 participants", () => {
    const result = generateSingleEliminationBracket([]);
    assert.equal(result.slots.length, 0);
    assert.equal(result.totalRounds, 0);

    const result1 = generateSingleEliminationBracket([{ id: "a", name: "A" }]);
    assert.equal(result1.slots.length, 0);
  });

  it("generates bracket for 2 participants (no byes)", () => {
    const participants: BracketParticipant[] = [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
    ];
    const result = generateSingleEliminationBracket(participants, { mode: "random", randomFn: () => 0.5 });

    assert.equal(result.bracketSize, 2);
    assert.equal(result.totalRounds, 1);
    assert.equal(result.slots.length, 1);

    const slot = result.slots[0]!;
    assert.equal(slot.round, 1);
    assert.equal(slot.position, 0);
    assert.equal(slot.bye, false);
    assert(slot.participant1Id);
    assert(slot.participant2Id);
    assert.equal(slot.winnerId, undefined);
  });

  it("generates bracket for 3 participants (1 bye)", () => {
    const participants: BracketParticipant[] = [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
      { id: "c", name: "C" },
    ];
    const result = generateSingleEliminationBracket(participants, { mode: "random", randomFn: () => 0.5 });

    assert.equal(result.bracketSize, 4);
    assert.equal(result.totalRounds, 2);
    assert.equal(result.slots.length, 3);

    const round1 = result.slots.filter((s) => s.round === 1);
    const round2 = result.slots.filter((s) => s.round === 2);
    assert.equal(round1.length, 2);
    assert.equal(round2.length, 1);

    const byeSlots = round1.filter((s) => s.bye);
    assert.equal(byeSlots.length, 1);
    assert(byeSlots[0]!.winnerId);
  });

  it("generates bracket for 4 participants (no byes)", () => {
    const participants: BracketParticipant[] = [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
      { id: "c", name: "C" },
      { id: "d", name: "D" },
    ];
    const result = generateSingleEliminationBracket(participants, { mode: "random", randomFn: () => 0.5 });

    assert.equal(result.bracketSize, 4);
    assert.equal(result.totalRounds, 2);
    assert.equal(result.slots.length, 3);

    const byeSlots = result.slots.filter((s) => s.bye);
    assert.equal(byeSlots.length, 0);
  });

  it("generates bracket for 5 participants (3 byes)", () => {
    const participants: BracketParticipant[] = [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
      { id: "c", name: "C" },
      { id: "d", name: "D" },
      { id: "e", name: "E" },
    ];
    const result = generateSingleEliminationBracket(participants, { mode: "random", randomFn: () => 0.5 });

    assert.equal(result.bracketSize, 8);
    assert.equal(result.totalRounds, 3);

    const round1 = result.slots.filter((s) => s.round === 1);
    assert.equal(round1.length, 4);
    const byeSlots = round1.filter((s) => s.bye);
    assert.equal(byeSlots.length, 3);
  });

  it("generates seeded bracket correctly", () => {
    const participants: BracketParticipant[] = [
      { id: "a", name: "A", seed: 1 },
      { id: "b", name: "B", seed: 2 },
      { id: "c", name: "C", seed: 3 },
      { id: "d", name: "D", seed: 4 },
    ];
    const result = generateSingleEliminationBracket(participants, { mode: "seeded" });

    assert.equal(result.bracketSize, 4);

    const round1 = result.slots.filter((s) => s.round === 1);
    assert.equal(round1.length, 2);

    const all = round1.flatMap((s) => [s.participant1Id, s.participant2Id]);
    assert.equal(all.filter(Boolean).length, 4);
    assert(all.includes("a"));
    assert(all.includes("b"));
    assert(all.includes("c"));
    assert(all.includes("d"));
  });
});

describe("bracket manipulation", () => {
  it("advanceWinner promotes to next round", () => {
    const participants: BracketParticipant[] = [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
      { id: "c", name: "C" },
      { id: "d", name: "D" },
    ];
    let { slots } = generateSingleEliminationBracket(participants, { mode: "random", randomFn: () => 0.5 });

    const round1 = slots.filter((s) => s.round === 1);
    const round2 = slots.filter((s) => s.round === 2);
    assert.equal(round2.length, 1);

    const slot0 = round1[0]!;
    slots = advanceWinner(slots, slot0.id, slot0.participant1Id!);

    const updated = slots.find((s) => s.round === 2)!;
    assert.equal(updated.participant1Id, slot0.participant1Id);

    const slot1 = round1[1]!;
    slots = advanceWinner(slots, slot1.id, slot1.participant2Id!);

    const final = slots.find((s) => s.round === 2)!;
    assert.equal(final.participant2Id, slot1.participant2Id);
  });

  it("swapSlots exchanges participants in first round", () => {
    const participants: BracketParticipant[] = [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
      { id: "c", name: "C" },
      { id: "d", name: "D" },
    ];
    let { slots } = generateSingleEliminationBracket(participants, { mode: "random", randomFn: () => 0.5 });

    const round1 = slots.filter((s) => s.round === 1);
    const slot0 = round1[0]!;
    const slot1 = round1[1]!;

    const p1Before = slot0.participant1Id;
    const p3Before = slot1.participant1Id;

    slots = swapSlots(slots, slot0.id, 1, slot1.id, 1);

    const slot0After = slots.find((s) => s.id === slot0.id)!;
    const slot1After = slots.find((s) => s.id === slot1.id)!;

    assert.equal(slot0After.participant1Id, p3Before);
    assert.equal(slot1After.participant1Id, p1Before);
  });

  it("setSlotPair sets participants directly", () => {
    const participants: BracketParticipant[] = [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
    ];
    let { slots } = generateSingleEliminationBracket(participants, { mode: "random", randomFn: () => 0.5 });

    const slot = slots[0]!;
    slots = setSlotPair(slots, slot.id, "x", "y");

    const updated = slots[0]!;
    assert.equal(updated.participant1Id, "x");
    assert.equal(updated.participant2Id, "y");
    assert.equal(updated.bye, false);
  });

  it("setSlotPair handles bye when one participant missing", () => {
    const participants: BracketParticipant[] = [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
    ];
    let { slots } = generateSingleEliminationBracket(participants, { mode: "random", randomFn: () => 0.5 });

    const slot = slots[0]!;
    slots = setSlotPair(slots, slot.id, "x", undefined);

    const updated = slots[0]!;
    assert.equal(updated.participant1Id, "x");
    assert.equal(updated.participant2Id, undefined);
    assert.equal(updated.bye, true);
    assert.equal(updated.winnerId, "x");
  });
});

describe("getSlotsByRound", () => {
  it("groups slots by round", () => {
    const participants: BracketParticipant[] = [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
      { id: "c", name: "C" },
      { id: "d", name: "D" },
    ];
    const { slots } = generateSingleEliminationBracket(participants, { mode: "random", randomFn: () => 0.5 });

    const byRound = getSlotsByRound(slots);

    assert.equal(byRound.size, 2);
    assert.equal(byRound.get(1)!.length, 2);
    assert.equal(byRound.get(2)!.length, 1);

    const round1 = byRound.get(1)!;
    assert.equal(round1[0]!.position, 0);
    assert.equal(round1[1]!.position, 1);
  });
});
