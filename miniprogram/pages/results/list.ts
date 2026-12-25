import { listResults, listSchedule, ListedResult } from "./api";
import { Game, gameView } from "./schedule";
import { appendUnique, avatarFallback, groupDates } from "./view";

Page({
  data: {
    filter: 0, filters: ["全部", "未开始", "已结束"],
    games: [] as Game[], scheduleLoading: false, scheduleError: false,
    matches: [] as ListedResult[],
    groups: [] as ReturnType<typeof groupDates>,
    loading: true,
    error: false,
    nextOffset: null as number | null
  },

  onLoad(): void {
    void this.loadSchedule();
    void this.load(0);
  },

  changeFilter(e: WechatMiniprogram.BaseEvent) {
    this.setData({ filter: Number(e.currentTarget.dataset.index) });
  },

  async loadSchedule() {
    if (this.data.scheduleLoading) return;
    this.setData({ scheduleLoading: true, scheduleError: false });
    try {
      this.setData({ games: (await listSchedule()).map(gameView) });
    } catch {
      this.setData({ scheduleError: true });
    } finally {
      this.setData({ scheduleLoading: false });
    }
  },

  onPullDownRefresh(): void {
    if (this.data.loading) {
      wx.stopPullDownRefresh();
      return;
    }
    void Promise.all([this.load(0), this.loadSchedule()]).finally(() => wx.stopPullDownRefresh());
  },

  onReachBottom(): void {
    if (this.data.filter !== 1) this.loadMore();
  },

  onMvpAvatarError(e: WechatMiniprogram.BaseEvent) {
    const { id, src } = e.currentTarget.dataset;
    const matches = this.data.matches.map(match =>
      match.mvp && match.mvp.id === id && (match.mvp.avatar === src || src?.startsWith("/images/portraits/"))
        ? { ...match, mvp: { ...match.mvp, avatar: avatarFallback({ ...match.mvp, avatar: src }), avatarAsset: "" } }
        : match
    );
    this.setData({ matches, groups: groupDates(matches) });
  },

  loadMore(): void {
    if (!this.data.loading && !this.data.error && this.data.nextOffset !== null) {
      void this.load(this.data.nextOffset);
    }
  },

  retry(): void {
    if (!this.data.loading) void this.load(this.data.nextOffset ?? 0);
  },

  async load(offset: number): Promise<void> {
    this.setData({ loading: true, error: false, nextOffset: offset });
    try {
      const { matches, nextOffset } = await listResults(offset);
      const merged = appendUnique(offset === 0 ? [] : this.data.matches, matches)
        .sort((a, b) => b.date.localeCompare(a.date));
      this.setData({ matches: merged, groups: groupDates(merged), nextOffset });
    } catch {
      this.setData({ error: true });
    } finally {
      this.setData({ loading: false });
    }
  }
});
