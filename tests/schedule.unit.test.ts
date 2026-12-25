import { initialLineup, boardView, move } from "../miniprogram/pages/results/lineup";
import { gameView, filterCandidates } from "../miniprogram/pages/results/schedule";
import { avatarFallback, thumbnail } from "../miniprogram/pages/results/view";

test("只有符合默认头像命名规则的缩略图可以用作备用图", () => {
  const player = { nickname: "球员", id: "1", avatar: "", avatarAsset: "W01-123456789abc.jpg" };
  expect(thumbnail(player)).toBe("/images/portraits/W01-123456789abc.jpg");
  expect(avatarFallback({ ...player, avatar: thumbnail(player) })).toBe("");
  expect(thumbnail({ ...player, avatarAsset: "../other.jpg" })).toBe("");
});

const names = ["金毛", "pann", "allan", "拍手嘴硬高", "Robert", "无敌詹蜜文", "大哥", "抓奶可",
  "开当的凯", '大"白"肚', "tt测评师", "骚当", "AVGPT", "组委会一把手李", "贱桂", "太黑了隐藏了", "磕比",
  "Dao小帅", "河马", "党企代表要生三", "xintong"];
const game = gameView({
  id: "earlybird_20270109", date: "2027-01-09", title: "早鸟篮球赛", capacity: 20,
  time: "", location: "",
  candidates: names.map((nickname, i) => ({
    id: String(i), nickname, position: "", avatar: "", captain: i < 2,
    stars: i < 4 ? 5 : i < 8 ? 4 : i < 17 ? 3 : 2
  }))
});

test("第七版候选名单按档计数，无默认分队或候补人选", () => {
  expect(game.weekday).toBe("周六");
  expect(game.shortDate).toBe("1月9日");
  expect(game.reserve).toBe(1);
  expect(game.tiers.map(t => t.count)).toEqual([21, 4, 4, 9, 4]);
  expect(game.captains.map(p => p.nickname)).toEqual(["金毛", "pann"]);
  expect(game.candidates[20].nickname).toBe("xintong");
  expect(game.candidates[17].grey).toBe("★★★");
  expect(game.candidates[16].gold).toBe("★★★");
  expect(game.candidates.every(p => !("team" in p) && !("reserve" in p))).toBe(true);
});

test("星级与昵称同时筛选，兼容口语昵称和小程序引号", () => {
  const find = (tier: number, term: string) => filterCandidates(game.candidates, tier, term).map(p => p.nickname);
  expect(find(5, "高神")).toEqual(["拍手嘴硬高"]);
  expect(find(3, "高神")).toEqual([]);
  expect(find(3, "开档的凯")).toEqual(["开当的凯"]);
  expect(find(0, "大白肚")).toEqual(['大"白"肚']);
  expect(find(2, " dAO ")).toEqual(["Dao小帅"]);
  expect(find(0, "")).toEqual(names);
});

const blue = [0, 2, 5, 7, 9, 10, 12, 13, 14, 19, 20];
const grouped = gameView({
  ...game, time: "14:00–17:00", location: "上海GBA SKY篮球馆", capacity: 21,
  teams: [
    { name: "金毛队", playerIds: blue.map(String) },
    { name: "pann 队", playerIds: names.map((_, i) => i).filter(i => !blue.includes(i)).map(String) }
  ]
});
const teams = grouped.teams;

test("两队各自按实际人数限星，名单、时间和场馆沿用赛程", () => {
  expect(grouped).toMatchObject({ grouped: true, bonusTeam: "pann 队", reserve: 0,
    time: "14:00–17:00", location: "上海GBA SKY篮球馆" });
  expect(teams.map(t => [t.players.length, t.total, t.regular, t.final])).toEqual([[11, 37, 17, 19], [10, 34, 18, 20]]);
  expect(filterCandidates(grouped.candidates, 0, "党代表要生三")[0].teamName).toBe("金毛队");
  expect(filterCandidates(grouped.candidates, 0, "tt鉴定师")[0].stars).toBe(3);
  expect(grouped.candidates[10]).toMatchObject({ label: "tt鉴定师", nickname: "tt测评师" });
  expect(game.grouped).toBe(false);
});

test("加星看双方实际人数，不依赖队名和左右顺序，同为 10 人时不加星", () => {
  const ids = names.map((_, i) => String(i));
  const split = (n: number) => gameView({
    ...game, candidates: game.candidates.slice(0, n),
    teams: [{ name: "左队", playerIds: ids.slice(0, 10) }, { name: "右队", playerIds: ids.slice(10, n) }]
  });
  expect(split(21).teams.map(t => t.regular)).toEqual([18, 17]);
  expect(split(20).teams.map(t => t.final)).toEqual([19, 19]);
  expect(split(19).bonusTeam).toBe("");
});

test("同一阵容切换节次重算限额，满员只可换下本队球员", () => {
  const start = initialLineup(teams);
  expect(boardView(teams, start).sides.map(t => [t.count, t.total])).toEqual([[5, 17], [5, 18]]);
  const pending = move(teams, start, { type: "pick", id: "2" });
  expect(pending.pending).toBe("2");
  expect(move(teams, pending, { type: "pick", id: "1" })).toBe(pending);
  expect(move(teams, pending, { type: "cancel" })).toEqual(start);
  const switched = move(teams, pending, { type: "pick", id: "19" });
  expect(boardView(teams, switched).sides[0]).toMatchObject({ count: 5, total: 20, status: "超 3 星 · 对方加 18 分" });
  const fifth = move(teams, switched, { type: "period", value: 5 });
  expect(fifth.slots).toEqual(switched.slots);
  expect(boardView(teams, fifth).sides[0].status).toBe("超 1 星 · 对方加 6 分");
  expect(boardView(teams, fifth).sides[1]).toMatchObject({ total: 18, limit: 20, over: false });
  expect(initialLineup(teams)).toEqual(start);
});

test("任意一人可以上场、下场，清空和重试示例都不改动正式名单", () => {
  const original = JSON.stringify(teams);
  const empty = move(teams, initialLineup(teams), { type: "clear" });
  expect(boardView(teams, empty).empty).toBe(true);
  teams.forEach((team, side) => team.players.forEach(p => {
    const action = { type: "pick" as const, id: p.id };
    const next = move(teams, empty, action);
    const view = boardView(teams, next).sides[side];
    expect(view.count).toBe(1);
    expect(view.total).toBe(p.stars);
    expect(view.bench).not.toContain(p);
    expect(move(teams, next, action)).toEqual(empty);
  }));
  expect(move(teams, empty, { type: "example" })).toEqual(initialLineup(teams));
  expect(JSON.stringify(teams)).toBe(original);
});
