/// <reference path="../../../typings/index.d.ts" />

export interface ResultSummary {
  id: string;
  date: string;
  homeName: string;
  awayName: string;
  scoreHome: number;
  scoreAway: number;
}

interface Stats {
  points: number | null;
  rebounds: number | null;
  assists: number | null;
  steals: number | null;
  blocks: number | null;
}

export interface MatchPlayer extends Stats {
  number: number;
  id?: string;
  nickname?: string;
  isMatchMvp?: boolean;
  side: "home" | "away" | "";
}

export interface ResultDetail extends ResultSummary {
  quarters: Array<{ number: number; scoreHome: number | null; scoreAway: number | null }>;
  players: MatchPlayer[];
}

export interface Portrait {
  id: string;
  nickname: string;
  avatar: string;
  avatarAsset?: string;
}

export type ListedResult = ResultSummary & { mvp?: Portrait };

export interface Profile extends Portrait {
  position: string;
  height?: number | null;
  weight?: number | null;
  age?: number | null;
  birthYear?: number;
  isMvp?: boolean;
}

export type Candidate = Profile & { stars: number; captain: boolean };
export interface ScheduledGame {
  id: string;
  title: string;
  date: string;
  time: string;
  location: string;
  capacity: number;
  teams?: Array<{ name: string; playerIds: string[] }>;
  candidates: Candidate[];
}

export type PlayedMatch = ResultSummary & Stats & { isMatchMvp?: boolean };
type ResultRequest =
  | { action: "schedule"; id?: string; offset: number }
  | { action: "listV2"; offset: number }
  | { action: "detailV2" | "player"; id: string }
  | { action: "history"; id: string; offset: number }
  | { action: "players"; search: string; offset: number };
type Reply<T> = ({ ok: true } & T) | { ok: false; code: string };

async function request<T>(data: ResultRequest): Promise<T | null> {
  const response = await wx.cloud.callFunction({ name: "basketballBrowse", data });
  const result = response.result as Reply<T> | undefined;
  if (result?.ok) return result;
  if (result?.code === "not-found") return null;
  throw new Error("查询失败");
}

export async function listSchedule(id?: string): Promise<ScheduledGame[]> {
  const games: ScheduledGame[] = [];
  let offset: number | null = 0;
  while (offset !== null) {
    const page: { games: ScheduledGame[]; nextOffset: number | null } | null =
      await request({ action: "schedule", offset, ...(id ? { id } : {}) });
    if (!page || !Array.isArray(page.games)) throw new Error("赛程不可用");
    games.push(...page.games);
    offset = page.nextOffset;
  }
  return games;
}

export async function listResults(offset: number): Promise<{ matches: ListedResult[]; nextOffset: number | null }> {
  const response = await request<{ matches: ListedResult[]; nextOffset: number | null }>({ action: "listV2", offset });
  if (!response) throw new Error("赛果列表不可用");
  return response;
}

export async function getResult(id: string): Promise<ResultDetail | null> {
  const response = await request<{ match: ResultDetail }>({ action: "detailV2", id });
  return response?.match ?? null;
}

export async function listPlayers(search: string, offset: number): Promise<{ players: Profile[]; nextOffset: number | null }> {
  const response = await request<{ players: Profile[]; nextOffset: number | null }>({ action: "players", search, offset });
  if (!response) throw new Error("球员列表不可用");
  return response;
}

export async function getPlayer(id: string): Promise<Profile | null> {
  const response = await request<{ player: Profile }>({ action: "player", id });
  return response?.player ?? null;
}

export function listHistory(id: string, offset: number): Promise<{ matches: PlayedMatch[]; nextOffset: number | null } | null> {
  return request({ action: "history", id, offset });
}
