import { Candidate, ScheduledGame } from "./api";
import { playerView } from "./view";

// Short labels on the team sheet only. Profile names and identity stay unchanged.
const rosterLabels: Record<string, string> = {
  '大"白"肚': "大白肚", "党企代表要生三": "党代表要生三", "tt测评师": "tt鉴定师", AVGPT: "avgpt"
};

function candidateView(candidate: Candidate, teamName: string) {
  const player = playerView(candidate);
  const label = rosterLabels[player.nickname] || player.nickname;
  return { ...player, teamName, label, stars: candidate.stars, captain: candidate.captain,
    gold: "★".repeat(candidate.stars), grey: "★".repeat(5 - candidate.stars) };
}

export function gameView(game: ScheduledGame) {
  const [year, month, day] = game.date.split("-").map(Number);
  const groups = game.teams?.length === 2 ? game.teams : [];
  const candidates = game.candidates.map(c => candidateView(c, groups.find(g => g.playerIds.includes(c.id))?.name || ""));
  const teams = groups.map((group, i) => {
    const players = candidates.filter(p => group.playerIds.includes(p.id));
    players.sort((a, b) => Number(b.captain) - Number(a.captain) || b.stars - a.stars);
    const bonus = players.length === 10 && groups[1 - i].playerIds.length === 11 ? 1 : 0;
    return { name: group.name, players, captain: players.find(p => p.captain) || null,
      total: players.reduce((sum, p) => sum + p.stars, 0), bonus, regular: 17 + bonus, final: 19 + bonus };
  });
  const tiers = [0, 5, 4, 3, 2].map(stars => ({
    stars, label: stars ? stars + "星" : "全部",
    count: candidates.filter(p => !stars || p.stars === stars).length
  }));
  return {
    ...game, candidates, tiers, teams, grouped: teams.length === 2,
    bonusTeam: teams.find(t => t.bonus)?.name || "", captains: candidates.filter(p => p.captain),
    dateLabel: game.date.replace(/-/g, "."), shortDate: month + "月" + day + "日",
    weekday: "周" + "日一二三四五六"[new Date(year, month - 1, day).getDay()],
    day: game.date.slice(-2), month, reserve: Math.max(0, candidates.length - game.capacity),
    distribution: tiers.slice(1).map(t => t.label + " " + t.count + " 人").join("、")
  };
}

export type Game = ReturnType<typeof gameView>;
export type StarPlayer = Game["candidates"][number];
export type Team = Game["teams"][number];

function normalized(name: string) {
  return name.toLowerCase().replace(/[\s"“”]/g, "");
}

const aliases: Record<string, string> = {
  "拍手嘴硬高": "高神 拍手最硬高", "开当的凯": "开档的凯", "无敌詹蜜文": "无敌詹密文"
};

export function filterCandidates(players: StarPlayer[], stars: number, search: string) {
  const term = normalized(search);
  return players.filter(p => (!stars || stars === p.stars) &&
    [p.nickname, p.label, aliases[p.nickname] || ""].some(name => normalized(name).includes(term)));
}

export function goToGame(id: string) {
  const stack = getCurrentPages();
  const previous = stack[stack.length - 2];
  if (previous?.route === "pages/results/scheduled" && previous.data.game?.id === id) {
    wx.navigateBack();
    return;
  }
  const url = "/pages/results/scheduled?id=" + id;
  if (stack.length >= 10) wx.redirectTo({ url });
  else wx.navigateTo({ url });
}
