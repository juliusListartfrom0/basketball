import type { Team } from "./schedule";

type Slot = string | null;
export interface Lineup {
  period: number;
  slots: Slot[][];
  pending: string;
  example: boolean;
}

export type Move =
  | { type: "period"; value: number }
  | { type: "pick"; id: string }
  | { type: "clear" | "example" | "cancel" };

export function initialLineup(teams: Team[], example = true, period = 1): Lineup {
  const slots = teams.map(team => {
    const available = team.players.slice();
    // A balanced example is illustrative, never the official starting five.
    return [5, 4, 3 + team.bonus, 3, 2].map(stars => {
      if (!example) return null;
      const i = available.findIndex(p => p.stars === stars);
      return i < 0 ? null : available.splice(i, 1)[0].id;
    });
  });
  return { slots, period, example, pending: "" };
}

export function move(teams: Team[], state: Lineup, action: Move): Lineup {
  if (action.type === "period") {
    if (![1, 2, 3, 4, 5].includes(action.value)) return state;
    return { ...state, period: action.value, pending: "" };
  }
  if (action.type === "cancel") return { ...state, pending: "" };
  if (action.type !== "pick") return initialLineup(teams, action.type === "example", state.period);

  const { id } = action;
  const side = teams.findIndex(t => t.players.some(p => p.id === id));
  if (side < 0) return state;
  const own = state.slots[side];
  const current = own.indexOf(id);
  const empty = own.indexOf(null);
  if (current < 0 && empty < 0) {
    return { ...state, pending: state.pending === id ? "" : id };
  }
  if (state.pending && !teams[side].players.some(p => p.id === state.pending)) return state;
  const slots = state.slots.map(list => list.slice());
  if (current >= 0) slots[side][current] = state.pending || null;
  else slots[side][empty] = id;
  return { ...state, slots, pending: "", example: false };
}

export function boardView(teams: Team[], state: Lineup) {
  const sides = teams.map((team, i) => {
    const byId = new Map(team.players.map(p => [p.id, p]));
    const court = state.slots[i].map((id, j) => ({ slot: j, player: id ? byId.get(id) || null : null }));
    const bench = team.players.filter(p => !state.slots[i].includes(p.id));
    const count = team.players.length - bench.length;
    const total = court.reduce((sum, spot) => sum + (spot.player?.stars || 0), 0);
    const limit = state.period === 5 ? team.final : team.regular;
    const left = limit - total;
    const status = left < 0 ? `超 ${-left} 星 · 对方加 ${-left * 6} 分`
      : count < 5 ? `待上 ${5 - count} 人 · 余 ${left} 星`
      : left === 0 ? "已满 5 人 · 刚好达限" : `已满 5 人 · 余 ${left} 星`;
    return { name: team.name, court, bench, count, total, limit, status, over: left < 0,
      target: byId.has(state.pending), pendingName: byId.get(state.pending)?.label || "" };
  });
  return { sides, empty: sides.every(t => !t.count), pendingName: sides.find(t => t.target)?.pendingName || "" };
}
