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
