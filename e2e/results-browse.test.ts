import { execFile } from "child_process";
import { promisify } from "util";

const run = promisify(execFile);
const live = process.env.RESULTS_E2E_PROJECT ? describe : describe.skip;
const project = process.env.RESULTS_E2E_PROJECT || process.cwd();
let nextCallAt = 0;

async function ide(tool: string, ...args: string[]) {
  // WeChat DevTools limits automation to 60 calls per minute per AppID.
  const delay = nextCallAt - Date.now();
  if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
  nextCallAt = Date.now() + 1100;
  const { stdout } = await run("wechatide", ["-c", "Codex", tool, "--project", project, ...args], { timeout: 30000 })
    .catch(error => { throw new Error(error.stdout || error.message); });
  const reply = JSON.parse(stdout.slice(stdout.indexOf("{")));
  if (!reply.ok || !reply.result?.success) throw new Error(`微信开发者工具 ${tool} 调用失败`);
  return reply.result;
}

async function data(path: string, selector: string) {
  const reply = await ide("automation_page_action", "--action", "getData", "--data-path", path, "--wait-for-selector", selector);
  return reply.data;
}

function go(action: string, url?: string) {
  return ide("automation_navigate", "--action", action, ...(url ? ["--url", url] : ["--delta", "1"]));
}

// 跳转时旧页面仍可能处于转场中。先确认页面栈顶，再让工具查找目标页面上的元素。
async function waitForPage(page: string) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const state = await ide("automation_evaluate", "--fn-source", "function(){return getCurrentPages().slice(-1)[0].route}");
    if (state.result.result === "pages/results/" + page) return;
    await new Promise(resolve => setTimeout(resolve, 300));
  }
  throw new Error("页面未返回 " + page);
}

function tap(selector: string) {
  return ide("automation_element_action", "--action", "tap", "--selector", selector, "--wait-for-selector", selector);
}

live("赛果与球员线上只读联调", () => {
  test("公示的赛前名单独立于赛果，详情与首页一致", async () => {
    await go("reLaunch", "/pages/results/list");
    type Game = { id: string; time: string; location: string; grouped: boolean;
      candidates: Array<{ id: string; stars: number; captain: boolean }> };
    let games: Game[] = [];
    for (let i = 0; i < 12; i++) {
      if (!await data("scheduleLoading", ".page-title")) break;
    }
    expect(await data("scheduleError", ".page-title")).toBe(false);
    games = await data("games", ".page-title");
    if (!games.length) return;
    const game = games[0];
    const finished = await data("matches", ".result-row");
    expect(finished.some((m: { id: string }) => m.id === game.id)).toBe(false);
    await go("navigateTo", "/pages/results/scheduled?id=" + game.id);
    const detail: Game = await data("game", ".game-roster");
    const list = (g: Game) => g.candidates.map(c => [c.id, c.stars, c.captain]);
    expect(list(detail)).toEqual(list(game));
    expect([detail.time, detail.location]).toEqual([game.time, game.location]);
    expect(new Set(detail.candidates.map(c => c.id)).size).toBe(detail.candidates.length);
    expect(detail.candidates.every(c => [2, 3, 4, 5].includes(c.stars))).toBe(true);
  });

  test("分组后可切换限星、清空模拟，重新进入不会保留上场阵容", async () => {
    await go("reLaunch", "/pages/results/list");
    await waitForPage("list");
    for (let i = 0; i < 12; i++) {
      if (!await data("scheduleLoading", ".page-title")) break;
    }
    const games: Array<{ id: string; grouped: boolean }> = await data("games", ".page-title");
    const game = games.find(g => g.grouped);
    if (!game) return;
    const url = "/pages/results/scheduled?id=" + game.id;
    await go("navigateTo", url);
    await waitForPage("scheduled");
    await tap(".simulate");
    const initial = await data("lineup.slots", ".pitch");
    const limits = await data("board.sides", ".score");
    await tap('.period[data-period="5"]');
    expect(await data("lineup.slots", ".pitch")).toEqual(initial);
    expect((await data("board.sides", ".score")).map((t: {limit: number}) => t.limit))
      .toEqual(limits.map((t: {limit: number}) => t.limit + 2));
    await tap(".reset");
    expect(await data("board.empty", ".pitch")).toBe(true);
    await tap(".bench");
    expect(await data("board.empty", ".pitch")).toBe(false);
    await go("navigateBack");
    await waitForPage("list");
    await go("navigateTo", url);
    await waitForPage("scheduled");
    expect(await data("lineup.slots", ".simulate")).toEqual(initial);
    expect(await data("lineup.period", ".simulate")).toBe(1);
  });

  test("赛果中的 MVP 头像和昵称均直达该球员档案", async () => {
    await go("reLaunch", "/pages/results/list");
    const matches: Array<{ date: string; mvp?: { id: string } }> = await data("matches", ".result-mvp");
    const dates = matches.map(row => row.date);
    expect(dates).toEqual([...dates].sort().reverse());
    const winner = matches.find(row => row.mvp)?.mvp;
    expect(winner).toBeDefined();
    for (const selector of [".result-avatar", ".winner-name"]) {
      await tap(selector);
      await waitForPage("player");
      expect(await data("profile.id", ".player-info")).toBe(winner?.id);
      await go("navigateBack");
      await waitForPage("list");
    }
  });

  test("赛果进入比赛，通过球员档案切换至另一场后可返回", async () => {
    await go("reLaunch", "/pages/results/list");
    const matches: Array<{ id: string }> = await data("matches", ".result-row");
    expect(matches.length).toBeGreaterThanOrEqual(2);
    await tap(".result-row");
    await waitForPage("detail");
    const first = await data("match", ".link-row");
    expect(first.id).toBe(matches[0].id);

    await go("navigateTo", "/pages/results/detail?id=" + matches[1].id);
    const second = await data("match", ".link-row");
    const secondIds = new Set(second.players.map((player: { id?: string }) => player.id).filter(Boolean));
    const member = first.players.find((player: { id?: string }) => player.id && secondIds.has(player.id));
    expect(member).toBeDefined();

    await go("navigateBack");
    await waitForPage("detail");
    await tap("#player-" + member.id);
    await waitForPage("player");
    const profile = await data("profile", ".player-info");
    expect(profile.id).toBe(member.id);
    const history = await data("matches", "#match-" + second.id);
    expect(history.map((match: { id: string }) => match.id)).toEqual(expect.arrayContaining([first.id, second.id]));
    await tap("#match-" + first.id);
    await waitForPage("detail");
    expect(await data("match.id", ".score")).toBe(first.id);

    await tap("#player-" + member.id);
    await waitForPage("player");
    await tap("#match-" + second.id);
    await waitForPage("detail");
    expect(await data("match.id", ".score")).toBe(second.id);
    await go("navigateBack");
    await waitForPage("player");
    expect(await data("profile.id", ".player-info")).toBe(member.id);
  });

  test("球员名单能分页并按昵称查找同一档案", async () => {
    await go("switchTab", "/pages/results/players");
    const first: Array<{ id: string; nickname: string }> = await data("players", ".roster-row");
    expect(first.length).toBeGreaterThan(0);
    const nextOffset = await data("nextOffset", ".roster-row");
    if (nextOffset !== null) {
      await tap(".more");
      let all: Array<{ id: string }> = [];
      for (let i = 0; i < 12; i++) {
        all = await data("players", ".roster-row");
        if (all.length > first.length) break;
      }
      expect(all.length).toBeGreaterThan(first.length);
      expect(new Set(all.map(row => row.id)).size).toBe(all.length);
    }

    const target = first[0];
    await ide("automation_element_action", "--action", "input", "--selector", ".search-input", "--value", target.nickname);
    await tap("#roster-" + target.id);
    await waitForPage("player");
    expect(await data("profile.id", ".player-info")).toBe(target.id);
    await go("navigateBack");
    await waitForPage("players");
    expect(await data("search", ".search-clear")).toBe(target.nickname);
    await tap(".search-clear");
    expect(await data("search", ".roster-row")).toBe("");
  });
});
