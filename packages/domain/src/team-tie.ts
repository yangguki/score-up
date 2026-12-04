export type TieCompletionMode = "majority" | "play_all";

export interface SubMatchTemplate {
  order: number;
  label: string;
  sideSize: 1 | 2;
}

export interface SubMatchSnapshot {
  winnerSide?: 1 | 2;
  score1: number;
  score2: number;
}

export interface StandingTie {
  team1Id: string;
  team2Id: string;
  status: "pending" | "in_progress" | "completed";
  winnerTeamId?: string;
  subMatches: SubMatchSnapshot[];
}

export interface TeamStanding {
  teamId: string;
  played: number;
  wins: number;
  losses: number;
  draws: number;
  subMatchDiff: number;
  pointDiff: number;
}

export function isTeamFormat(format: string): boolean {
  return format === "team_single_elimination" || format === "team_round_robin";
}

export function defaultSubMatchTemplates(): SubMatchTemplate[] {
  return [
    { order: 1, label: "복식1", sideSize: 2 },
    { order: 2, label: "복식2", sideSize: 2 },
    { order: 3, label: "단식", sideSize: 1 },
  ];
}

export function customSubMatchTemplates(count: number): SubMatchTemplate[] {
  const total = Math.max(1, Math.min(9, Math.floor(count)));
  return Array.from({ length: total }, (_, index) => ({
    order: index + 1,
    label: `경기${index + 1}`,
    sideSize: 1 as const,
  }));
}

export function winsNeeded(subMatchCount: number): number {
  return Math.floor(Math.max(subMatchCount, 1) / 2) + 1;
}

export function decideTie(
  subs: { winnerSide?: 1 | 2 }[],
  mode: TieCompletionMode,
): { done: boolean; winnerSide: 1 | 2 | null } {
  const side1 = subs.filter((sub) => sub.winnerSide === 1).length;
  const side2 = subs.filter((sub) => sub.winnerSide === 2).length;
  const remaining = subs.filter((sub) => !sub.winnerSide).length;
  const need = winsNeeded(subs.length);

  if (mode === "majority") {
    if (side1 >= need) return { done: true, winnerSide: 1 };
    if (side2 >= need) return { done: true, winnerSide: 2 };
    if (remaining === 0) {
      if (side1 > side2) return { done: true, winnerSide: 1 };
      if (side2 > side1) return { done: true, winnerSide: 2 };
      return { done: true, winnerSide: null };
    }
    return { done: false, winnerSide: null };
  }

  if (remaining > 0) return { done: false, winnerSide: null };
  if (side1 > side2) return { done: true, winnerSide: 1 };
  if (side2 > side1) return { done: true, winnerSide: 2 };
  return { done: true, winnerSide: null };
}

export function autoAssignTeams(
  people: { id: string; seed?: number }[],
  teamSize: number,
  mode: "random" | "balanced",
  randomFn: () => number = Math.random,
): { name: string; memberIds: string[] }[] {
  const size = Math.max(1, Math.floor(teamSize));
  if (people.length === 0) return [];

  const ordered = people.map((person, index) => ({ ...person, index }));
  if (mode === "random") {
    for (let i = ordered.length - 1; i > 0; i--) {
      const j = Math.floor(randomFn() * (i + 1));
      const swap = ordered[i]!;
      ordered[i] = ordered[j]!;
      ordered[j] = swap;
    }
  } else {
    ordered.sort(
      (a, b) => (a.seed ?? Number.MAX_SAFE_INTEGER) - (b.seed ?? Number.MAX_SAFE_INTEGER) || a.index - b.index,
    );
  }

  const teamCount = Math.ceil(ordered.length / size);
  const buckets: string[][] = Array.from({ length: teamCount }, () => []);
  let cursor = 0;
  let forward = true;
  for (const person of ordered) {
    buckets[cursor]!.push(person.id);
    if (forward) {
      if (cursor === teamCount - 1) forward = false;
      else cursor += 1;
    } else if (cursor === 0) forward = true;
    else cursor -= 1;
  }

  return buckets
    .filter((memberIds) => memberIds.length > 0)
    .map((memberIds, index) => ({ name: `팀 ${index + 1}`, memberIds }));
}

export function roundRobinPairs<T>(items: T[]): [T, T][] {
  const pairs: [T, T][] = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      pairs.push([items[i]!, items[j]!]);
    }
  }
  return pairs;
}

export function teamStandings(teamIds: string[], ties: StandingTie[]): TeamStanding[] {
  const rows = new Map<string, TeamStanding>();
  for (const teamId of teamIds) {
    rows.set(teamId, {
      teamId,
      played: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      subMatchDiff: 0,
      pointDiff: 0,
    });
  }

  const ensure = (teamId: string) => {
    const existing = rows.get(teamId);
    if (existing) return existing;
    const created: TeamStanding = {
      teamId,
      played: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      subMatchDiff: 0,
      pointDiff: 0,
    };
    rows.set(teamId, created);
    return created;
  };

  for (const tie of ties) {
    const side1 = ensure(tie.team1Id);
    const side2 = ensure(tie.team2Id);
    let sub1 = 0;
    let sub2 = 0;
    let points1 = 0;
    let points2 = 0;
    for (const sub of tie.subMatches) {
      points1 += sub.score1;
      points2 += sub.score2;
      if (sub.winnerSide === 1) sub1 += 1;
      if (sub.winnerSide === 2) sub2 += 1;
    }
    side1.subMatchDiff += sub1 - sub2;
    side2.subMatchDiff += sub2 - sub1;
    side1.pointDiff += points1 - points2;
    side2.pointDiff += points2 - points1;

    if (tie.status !== "completed") continue;
    side1.played += 1;
    side2.played += 1;
    if (tie.winnerTeamId === tie.team1Id) {
      side1.wins += 1;
      side2.losses += 1;
    } else if (tie.winnerTeamId === tie.team2Id) {
      side2.wins += 1;
      side1.losses += 1;
    } else {
      side1.draws += 1;
      side2.draws += 1;
    }
  }

  return [...rows.values()].sort(
    (a, b) => b.wins - a.wins || b.subMatchDiff - a.subMatchDiff || b.pointDiff - a.pointDiff || a.teamId.localeCompare(b.teamId),
  );
}
