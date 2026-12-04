import type { Href } from "expo-router";
import type { Match, SportId } from "@score-up/domain";

export const SPORT_BOARD_SEGMENT: Record<SportId, string> = {
  basketball: "basketball",
  volleyball: "volleyball",
  "table-tennis": "table-tennis",
  badminton: "badminton",
  squash: "squash",
  soccer: "soccer",
  futsal: "futsal",
  baseball: "baseball",
};

export function scoreboardHref(match: Pick<Match, "id" | "sportId">): Href {
  return `/match/${match.id}/${SPORT_BOARD_SEGMENT[match.sportId]}` as Href;
}

const SPORT_LABELS: Record<SportId, string> = {
  basketball: "농구",
  volleyball: "배구",
  "table-tennis": "탁구",
  badminton: "배드민턴",
  squash: "스쿼시",
  soccer: "축구",
  futsal: "풋살",
  baseball: "야구",
};

export function sportLabel(sportId: string): string {
  if (sportId in SPORT_LABELS) return SPORT_LABELS[sportId as SportId];
  return sportId || "종목";
}
