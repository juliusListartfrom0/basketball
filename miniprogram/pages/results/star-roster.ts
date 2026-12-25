import { filterCandidates, Game, StarPlayer } from "./schedule";
import { thumbnail } from "./view";

Component({
  properties: {
    game: Object,
    mode: { type: String, value: "list" },
    first: Boolean
  },

  data: {
    term: "", tier: 0, visible: [] as StarPlayer[],
    selected: null as StarPlayer | null, help: false, broken: {} as Record<string, string>
  },

  observers: {
    game(game: Game | null) {
      this.setData({ visible: game ? filterCandidates(game.candidates, this.data.tier, this.data.term) : [],
        selected: null, help: false, broken: {} });
    }
  },

  methods: {
    filter(tier: number, term: string) {
      const game = this.data.game as Game;
      this.setData({ tier, term, visible: filterCandidates(game.candidates, tier, term) });
    },
    search(e: WechatMiniprogram.Input) { this.filter(this.data.tier, e.detail.value); },
    clear() { this.filter(this.data.tier, ""); },
    reset() { this.filter(0, ""); },
    selectTier(e: WechatMiniprogram.BaseEvent) {
      this.filter(Number(e.currentTarget.dataset.tier), this.data.term);
    },
    avatarError(e: WechatMiniprogram.BaseEvent) {
      const { id, src } = e.currentTarget.dataset;
      const player = (this.data.game as Game).candidates.find(p => p.id === id);
      if (!player) return;
      const local = thumbnail(player);
      this.setData({ broken: { ...this.data.broken, [id]: local && src !== local ? local : "initial" } });
    },
    showPlayer(e: WechatMiniprogram.BaseEvent) {
      const game = this.data.game as Game;
      const selected = game.candidates.find(p => p.id === e.currentTarget.dataset.id);
      if (selected) this.setData({ selected });
    },
    showHelp() { this.setData({ help: true }); },
    close() { this.setData({ selected: null, help: false }); },
    blockScroll() { /* Keep the underlying roster in place. */ },
    profile() {
      const player = this.data.selected;
      if (!player) return;
      this.close();
      const url = "/pages/results/player?id=" + player.id;
      if (getCurrentPages().length >= 10) wx.redirectTo({ url });
      else wx.navigateTo({ url });
    }
  }
});
