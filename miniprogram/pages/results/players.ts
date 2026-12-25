import { listPlayers, listSchedule } from "./api";
import { gameView, Game } from "./schedule";
import { appendUnique, avatarFallback, playerView } from "./view";
import { previewAvatar } from "./avatar";

Page({
  data: {
    game: null as Game | null, scheduled: false, scheduleError: false,
    search: "",
    players: [] as ReturnType<typeof playerView>[],
    loading: true,
    error: false,
    nextOffset: null as number | null
  },
  generation: 0,
  searchTimer: null as ReturnType<typeof setTimeout> | null,
  failedOffset: 0,

  onLoad() { void this.load(0); void this.loadSchedule(); },

  async loadSchedule() {
    try {
      const [game] = await listSchedule();
      this.setData({ game: game ? gameView(game) : null, scheduled: !!game && this.data.scheduled, scheduleError: false });
    } catch {
      this.setData({ scheduleError: true });
    }
  },

  changeRoster(e: WechatMiniprogram.BaseEvent) {
    this.setData({ scheduled: e.currentTarget.dataset.type === "scheduled" });
  },

  onUnload() {
    if (this.searchTimer !== null) clearTimeout(this.searchTimer);
    this.generation++;
  },

  onSearch(e: WechatMiniprogram.Input) { this.queueSearch(e.detail.value); },
  clearSearch() { this.queueSearch(""); },

  queueSearch(search: string) {
    if (search === this.data.search) return;
    if (this.searchTimer !== null) clearTimeout(this.searchTimer);
    this.generation++;
    this.setData({ search, players: [], loading: true, error: false, nextOffset: null });
    this.searchTimer = setTimeout(() => {
      this.searchTimer = null;
      void this.load(0);
    }, 250);
  },

  onPullDownRefresh() {
    if (this.searchTimer !== null) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    void Promise.all([this.load(0), this.loadSchedule()]).finally(() => wx.stopPullDownRefresh());
  },

  onReachBottom() { if (!this.data.scheduled) this.loadMore(); },
  loadMore() {
    if (!this.data.loading && !this.data.error && this.data.nextOffset !== null) void this.load(this.data.nextOffset);
  },
  retry() {
    if (!this.data.loading) void this.load(this.failedOffset);
  },

  async load(offset: number) {
    const generation = ++this.generation;
    this.setData({ loading: true, error: false });
    try {
      const { players, nextOffset } = await listPlayers(this.data.search.trim(), offset);
      if (generation !== this.generation) return;
      this.setData({
        players: appendUnique(offset === 0 ? [] : this.data.players, players.map(playerView)),
        nextOffset
      });
    } catch {
      if (generation !== this.generation) return;
      this.failedOffset = offset;
      this.setData({ error: true });
    } finally {
      if (generation === this.generation) this.setData({ loading: false });
    }
  },

  onAvatarError(e: WechatMiniprogram.BaseEvent) {
    const id = e.currentTarget.dataset.id;
    const index = this.data.players.findIndex(player => player.id === id);
    if (index >= 0) this.setData({ [`players[${index}].avatar`]: avatarFallback(this.data.players[index]) });
  },

  previewAvatar
});
