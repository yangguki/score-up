import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  autoAssignTeams,
  decideTie,
  defaultSubMatchTemplates,
  roundRobinPairs,
  teamStandings,
  winsNeeded,
} from "./team-tie";

describe("team tie", () => {
  it("defaults to doubles, doubles, singles", () => {
    const templates = defaultSubMatchTemplates();
    assert.deepEqual(
      templates.map((row) => row.label),
      ["복식1", "복식2", "단식"],
    );
    assert.equal(winsNeeded(templates.length), 2);
  });

  it("stops at majority and can play every sub-match", () => {
    const open = [{ winnerSide: 1 as const }, {}, {}];
    assert.deepEqual(decideTie(open, "majority"), { done: false, winnerSide: null });
    const clinched = [{ winnerSide: 1 as const }, { winnerSide: 1 as const }, {}];
    assert.deepEqual(decideTie(clinched, "majority"), { done: true, winnerSide: 1 });
    assert.deepEqual(decideTie(clinched, "play_all"), { done: false, winnerSide: null });
    const drawn = [{ winnerSide: 1 as const }, { winnerSide: 2 as const }];
    assert.deepEqual(decideTie(drawn, "play_all"), { done: true, winnerSide: null });
  });

  it("assigns a stable balanced split and a seeded snake", () => {
    const balanced = autoAssignTeams(
      ["a", "b", "c", "d", "e", "f"].map((id) => ({ id })),
      2,
      "balanced",
    );
    assert.deepEqual(
      balanced.map((team) => team.memberIds),
      [
        ["a", "f"],
        ["b", "e"],
        ["c", "d"],
      ],
    );

    const seeded = autoAssignTeams(
      [
        { id: "low", seed: 3 },
        { id: "top", seed: 1 },
        { id: "mid", seed: 2 },
        { id: "open" },
      ],
      2,
      "balanced",
    );
    assert.deepEqual(
      seeded.map((team) => team.memberIds),
      [
        ["top", "open"],
        ["mid", "low"],
      ],
    );
  });

  it("builds a round robin and sorts the table", () => {
    const pairs = roundRobinPairs(["A", "B", "C"]);
    assert.deepEqual(pairs, [
      ["A", "B"],
      ["A", "C"],
      ["B", "C"],
    ]);

    const table = teamStandings(["A", "B", "C"], [
      {
        team1Id: "A",
        team2Id: "B",
        status: "completed",
        winnerTeamId: "A",
        subMatches: [
          { winnerSide: 1, score1: 21, score2: 10 },
          { winnerSide: 1, score1: 21, score2: 15 },
        ],
      },
      {
        team1Id: "A",
        team2Id: "C",
        status: "completed",
        winnerTeamId: "C",
        subMatches: [
          { winnerSide: 2, score1: 12, score2: 21 },
          { winnerSide: 2, score1: 18, score2: 21 },
        ],
      },
    ]);
    assert.deepEqual(
      table.map((row) => [row.teamId, row.wins, row.subMatchDiff, row.pointDiff]),
      [
        ["C", 1, 2, 12],
        ["A", 1, 0, 5],
        ["B", 0, -2, -17],
      ],
    );
  });
});
