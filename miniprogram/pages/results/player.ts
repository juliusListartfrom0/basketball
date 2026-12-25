import { getPlayer, listHistory, listSchedule, PlayedMatch } from "./api";
import { gameView, goToGame, StarPlayer } from "./schedule";
import { appendUnique, avatarFallback, playerView, statLabel } from "./view";
import { previewAvatar } from "./avatar";

function historyView(row: PlayedMatch) {
  return { ...row, statLine: [statLabel(row.points) + " 得分", statLabel(row.rebounds) + " 篮板", statLabel(row.assists) + " 助攻"].join("  ·  ") };
}

Page({
  data: {
    entries: [] as Array<{ id: string; dateLabel: string; title: string; time: string; location: string; player: StarPlayer }>,
    scheduleError: false,
    profile: null as ReturnType<typeof playerView> | null,
    matches: [] as ReturnType<typeof historyView>[],
    loading: true,
    error: false,
    historyLoading: false,
    historyError: false,
    nextOffset: 0 as number | null
  },
  playerId: "",

  onLoad(options: { id?: string }) {
    this.playerId = /^[a-zA-Z0-9_-]{1,128}$/.test(options.id || "") ? options.id || "" : "";
    void this.loadProfile();
    if (this.playerId) void this.loadSchedule();
  },

  async loadSchedule() {
    try {
      const entries = [];
      for (const game of (await listSchedule()).map(gameView)) {
        const player = game.candidates.find(p => p.id === this.playerId);
        if (player) entries.push({ id: game.id, title: game.title, dateLabel: game.dateLabel, time: game.time, location: game.location, player });
      }
      this.setData({ entries, scheduleError: false });
    } catch {
      this.setData({ scheduleError: true });
    }
  },

  openGame(e: WechatMiniprogram.BaseEvent) { goToGame(e.currentTarget.dataset.id); },

  async loadProfile() {
    this.setData({ loading: true, error: false });
    try {
      const profile = this.playerId ? await getPlayer(this.playerId) : null;
      this.setData({ profile: profile ? playerView(profile) : null });
      if (profile) void this.loadMore();
    } catch {
      this.setData({ error: true });
    } finally {
      this.setData({ loading: false });
    }
  },

  retry() { if (!this.data.loading) void this.loadProfile(); },
  onReachBottom() { if (!this.data.historyError) void this.loadMore(); },

  async loadMore() {
    const offset = this.data.nextOffset;
    if (!this.data.profile || this.data.historyLoading || offset === null) return;
    this.setData({ historyLoading: true, historyError: false });
    try {
      const page = await listHistory(this.playerId, offset);
      if (!page) throw new Error("参赛记录不可用");
      this.setData({
        matches: appendUnique(this.data.matches, page.matches.map(historyView)),
        nextOffset: page.nextOffset
      });
    } catch {
      this.setData({ historyError: true });
    } finally {
      this.setData({ historyLoading: false });
    }
  },

  onAvatarError() {
    if (this.data.profile?.avatar) this.setData({ "profile.avatar": avatarFallback(this.data.profile) });
  },

  previewAvatar,

  openMatch(e: WechatMiniprogram.BaseEvent) {
    const id = e.currentTarget.dataset.id;
    if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return;
    const pages = getCurrentPages();
    const previous = pages[pages.length - 2];
    if (previous?.route === "pages/results/detail" && previous.data.match?.id === id) {
      wx.navigateBack();
    } else {
      const url = "/pages/results/detail?id=" + id;
      if (pages.length >= 10) wx.redirectTo({ url });
      else wx.navigateTo({ url });
    }
  }
});
