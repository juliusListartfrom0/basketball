import { listSchedule } from "./api";
import { Game, gameView } from "./schedule";
import { boardView, initialLineup, Lineup, move, Move } from "./lineup";
import { thumbnail } from "./view";

Page({
  data: {
    game: null as Game | null, loading: true, error: false,
    tab: 0, tabs: [] as string[], periods: [1, 2, 3, 4, 5],
    board: null as ReturnType<typeof boardView> | null,
    lineup: null as Lineup | null, broken: {} as Record<string, string>
  },
  gameId: "",

  onLoad(options: { id?: string }) {
    this.gameId = options.id || "";
    void this.load();
  },

  async load() {
    this.setData({ loading: true, error: false });
    try {
      const [row] = this.gameId ? await listSchedule(this.gameId) : [];
      const game = row ? gameView(row) : null;
      const lineup = game?.grouped ? initialLineup(game.teams) : null;
      this.setData({ game, lineup, tab: 0, broken: {},
        board: game && lineup ? boardView(game.teams, lineup) : null,
        tabs: game?.grouped ? ["两队名单", "上场模拟", "比赛规则"] : ["本场星级", "分组进度", "比赛规则"] });
    } catch {
      this.setData({ error: true });
    } finally {
      this.setData({ loading: false });
    }
  },

  onPullDownRefresh() {
    if (this.data.loading) {
      wx.stopPullDownRefresh();
      return;
    }
    void this.load().finally(() => wx.stopPullDownRefresh());
  },

  tabChange(e: WechatMiniprogram.BaseEvent) {
    const tab = Number(e.currentTarget.dataset.tab);
    if (tab !== 1 && this.data.lineup?.pending) this.applyMove({ type: "cancel" });
    this.setData({ tab });
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },

  applyMove(action: Move) {
    const { game, lineup } = this.data;
    if (!game || !lineup) return;
    const next = move(game.teams, lineup, action);
    if (next !== lineup) this.setData({ lineup: next, board: boardView(game.teams, next) });
  },

  selectPeriod(e: WechatMiniprogram.BaseEvent) {
    this.applyMove({ type: "period", value: Number(e.currentTarget.dataset.period) });
  },
  pick(e: WechatMiniprogram.BaseEvent) {
    this.applyMove({ type: "pick", id: e.currentTarget.dataset.id });
  },
  resetCourt() {
    this.applyMove({ type: this.data.lineup?.pending ? "cancel" : this.data.board?.empty ? "example" : "clear" });
  },
  avatarError(e: WechatMiniprogram.BaseEvent) {
    const { id, src } = e.currentTarget.dataset;
    const player = this.data.game?.candidates.find(p => p.id === id);
    if (!player) return;
    const fallback = thumbnail(player);
    this.setData({ broken: { ...this.data.broken, [id]: fallback && src !== fallback ? fallback : "initial" } });
  },
  openPlayer(e: WechatMiniprogram.BaseEvent) {
    const url = "/pages/results/player?id=" + e.currentTarget.dataset.id;
    if (getCurrentPages().length >= 10) wx.redirectTo({ url });
    else wx.navigateTo({ url });
  }
});
