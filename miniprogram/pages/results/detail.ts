import { getResult, ResultDetail } from "./api";
import { statLabel } from "./view";

function detailView(match: ResultDetail) {
  const quarters = match.quarters.map(row => ({
    ...row, home: statLabel(row.scoreHome), away: statLabel(row.scoreAway)
  }));
  const players = match.players.map(row => ({
    ...row,
    label: row.nickname || "球员 " + String(row.number).padStart(2, "0"),
    values: [row.points, row.rebounds, row.assists, row.steals, row.blocks]
      .map((value, key) => ({ key, label: statLabel(value) }))
  }));
  const groups = [
    { side: "home", name: match.homeName, players: players.filter(row => row.side === "home") },
    { side: "away", name: match.awayName, players: players.filter(row => row.side === "away") },
    { side: "", name: players.some(row => row.side) ? "队伍未记录" : "", players: players.filter(row => !row.side) }
  ].filter(group => group.players.length);
  const mvp = players.find(row => row.id && row.isMatchMvp) || null;
  return { ...match, quarters, groups, mvp };
}

Page({
  data: {
    match: null as ReturnType<typeof detailView> | null,
    loading: true,
    error: false
  },

  matchId: "",

  onLoad(options: { id?: string }): void {
    this.matchId = options.id || "";
    void this.load();
  },

  retry(): void {
    if (!this.data.loading) void this.load();
  },

  async load(): Promise<void> {
    this.setData({ loading: true, error: false });
    try {
      const match = /^[a-zA-Z0-9_-]{1,128}$/.test(this.matchId) ? await getResult(this.matchId) : null;
      this.setData({ match: match ? detailView(match) : null });
    } catch {
      this.setData({ error: true });
    } finally {
      this.setData({ loading: false });
    }
  }
});
