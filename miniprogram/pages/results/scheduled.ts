import { listSchedule } from "./api";
import { Game, gameView } from "./schedule";

Page({
  data: {
    game: null as Game | null, loading: true, error: false,
    tab: 0, tabs: ["本场星级", "分组进度", "比赛规则"]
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
      this.setData({ game: row ? gameView(row) : null });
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
    this.setData({ tab: Number(e.currentTarget.dataset.tab) });
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  }
});
