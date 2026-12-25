import { Profile, ListedResult, Portrait } from "./api";

export function thumbnail(player: Portrait) {
  return player.avatarAsset && /^[WD]0[1-9]-[a-f0-9]{12}\.jpg$/.test(player.avatarAsset)
    ? "/images/portraits/" + player.avatarAsset : "";
}

export function avatarFallback(player: Portrait) {
  return player.avatar.startsWith("/") ? "" : thumbnail(player);
}

const positions: Record<string, string> = { PG: "控球后卫", SG: "得分后卫", SF: "小前锋", PF: "大前锋", C: "中锋" };

export function playerView(player: Profile) {
  const yearOnly = !player.age && !!player.birthYear;
  return {
    ...player,
    avatar: player.avatar || thumbnail(player),
    initial: Array.from(player.nickname)[0] || "球",
    positionLabel: positions[player.position] || player.position || "位置待补",
    metrics: [
      { label: "身高", value: player.height || "—", unit: player.height ? "cm" : "" },
      { label: "体重", value: player.weight || "—", unit: player.weight ? "kg" : "" },
      { label: yearOnly ? "出生年份" : "年龄", value: player.age || player.birthYear || "—", unit: yearOnly ? "年生" : player.age ? "岁" : "" }
    ]
  };
}

export function appendUnique<T extends { id: string }>(old: T[], incoming: T[]): T[] {
  const seen = new Set(old.map(row => row.id));
  return old.concat(incoming.filter(row => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  }));
}

export function groupDates(matches: ListedResult[]) {
  const groups: Array<{ date: string; matches: Array<ListedResult & { mvpInitial: string }> }> = [];
  for (const match of matches) {
    const mvp = match.mvp && { ...match.mvp, avatar: match.mvp.avatar || thumbnail(match.mvp) };
    const row = { ...match, mvp, mvpInitial: Array.from(mvp?.nickname || "")[0] || "球" };
    const date = match.date || "日期未记录";
    const last = groups[groups.length - 1];
    if (last?.date === date) last.matches.push(row);
    else groups.push({ date, matches: [row] });
  }
  return groups;
}

export function statLabel(value: number | null): string {
  return value === null ? "–" : String(value);
}
