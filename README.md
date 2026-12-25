# 我的篮球

微信小程序提供赛程、赛前星级、历史赛果及球员档案的只读查询。

## 微信小程序

- 「比赛」可切换全部、未开始、已结束。未开始比赛按日期升序置顶，首页、赛前详情和球员的赛前卡片显示时间与场馆。未发布的名单不展示。
- 分组前可以查看本场星级和分组进度。分组完成后，点「两队名单与上场模拟」查看双方球员、队长及全队总星数。球员页保留按昵称和星级筛选的入口。
- 任何人都可以试排两队阵容。点替补上场，满员时再点本队场上球员完成替换。点场上球员可直接下场。切换节次会保留当前阵容并重算上限。示例阵容仅供试排，退出或刷新后还原，不写入比赛记录。
- 双方各上 5 人，前四节上限 17 星，第五节 19 星。仅当 11 人对 10 人时，10 人队各节上限增加 1 星。模拟时每超 1 星提示对方加 6 分，实际判罚按比赛规则执行。
- 「历史赛果」按比赛日期倒序展示已完成赛果，支持下拉刷新和分页。点比分查看比赛详情。已关联获奖球员的比赛在比分下方展示本场 MVP，点头像或昵称可直接进入球员档案。
- 「球员」可切换到最近一场未开始比赛的公示名单。档案按比赛单独显示赛前星级，和赛后评分、历史 MVP、实际出场记录分开。候选身份不表示已入选或已分队。
- 比赛详情显示总比分、分节比分，以及球员得分、篮板、助攻、抢断和盖帽。能通过球员 ID 关联时可点球员查看档案，其余保留场内编号。
- 已记录 MVP 的比赛在总比分下方和获奖球员的技术统计行显示徽章。点「本场 MVP」进入球员档案，参赛记录只在该球员获奖的日期旁显示「本场 MVP」。两处都按比赛的 `mvpPlayerId` 判断。
- 「球员」支持昵称搜索。名单和档案展示昵称、头像、场上位置、身高、体重和年龄。仅有出生年份时显示年份，缺失的数值显示为「—」。曾获 MVP 的球员头像带金色徽章。
- 在球员名单和档案页点头像可全屏预览，长按大图可通过微信菜单保存到手机。默认头像优先使用云函数提供的临时链接，加载失败时尝试同版本的本地缩略图，再回退到昵称首字符。点名单中的资料区进入档案，点参赛记录进入比赛详情。
- 活动发布和报名、分组、比赛录入、球员互评、档案编辑和自动建档已退出小程序发布包。历史管理页面源码仍可用于维护原有测试。
- 此版小程序调用 `basketballBrowse` 云函数，从 CloudBase 的 `matches`、`players` 和 `player_match_stats` 读取页面所需字段。此前发布的客户端仍可使用原 `basketballResults` 云函数。运营人员可在独立网页版录入比赛总比分。

## 独立网页版

`web/` 提供球员、球队、比赛与技术统计查询，管理员可以录入比赛日期、队伍和总比分。网页使用 CloudBase 用户名密码登录，业务接口只允许已配置 UID 的账号访问。网页和小程序使用同一套生产比赛数据。

在 `web/.env.local` 中设置 `VITE_CLOUDBASE_ENV` 和 `VITE_API_BASE`，例如 `https://<HTTP 网关域名>/basketball-api`。运行 `npm ci --prefix web`、`npm test --prefix web` 和 `npm run build --prefix web`，将 `web/dist/` 部署到静态网站托管的 `/basketball/`。

`cloudfunctions/basketballWebApi/` 是 Node.js 事件函数。配置 `BASKETBALL_ENV`、`BASKETBALL_ADMIN_IDS`、`BASKETBALL_READER_IDS` 和 `BASKETBALL_WEB_ORIGINS`，后面三项使用逗号分隔。通过 HTTP 网关将 `/basketball-api` 指向该函数，并开启身份认证和路径透传。网页只调用业务接口，浏览器用户对数据库 HTTP 接口的直接访问由网关策略拒绝。

### 短信验证码登录

配置好 [CloudBase 短信服务商](https://docs.cloudbase.net/authentication-v2/auth/custom-sms-provider)并开启手机号登录后，构建网页时设置 `VITE_PHONE_LOGIN_ENABLED=true`。用户首次用账号密码登录，在「登录设置」验证并绑定中国大陆手机号。之后可用短信验证码登录同一账号，球队权限继续按原 UID 生效。

## 开发与发布

1. 运行 `npm ci`，用[微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)打开项目根目录。
2. 在 `miniprogram/app.ts` 配置对应的 CloudBase 环境。若部署至另一个小程序 AppID，同步更新 `cloudfunctions/basketballResults/index.js` 中允许调用的 AppID。
3. 在相同环境将 `cloudfunctions/basketballResults` 部署为名为 `basketballBrowse` 的事件云函数，入口为 `index.main`。可用 CloudBase CLI 运行 `tcb fn deploy basketballBrowse --dir cloudfunctions/basketballResults --runtime Nodejs20.19 --install-dependency true -e <环境ID>`。请在发布新版球员页前更新此函数，旧版接口不返回身高、体重、年龄和 MVP 标记。
4. 将原始业务集合设为仅管理端读写，关闭小程序对旧评分和批量导入云函数的调用。上传前确认小程序可查看已完成的赛果，且独立网页仍通过管理端函数访问数据。
5. 上传小程序后，在微信公众平台核对「工具 → 信息查询」类目、功能简介和隐私保护指引，再提交版本审核。入口为 `pages/results/list`。

赛果查询仅接受 `matches.status` 为 `finalized` 且 `matchStatus` 为 `finished` 的比赛。早期已锁定且有比分的记录允许缺省 `matchStatus`。赛前查询使用 `basketballBrowse` 的 `schedule` 操作，仅展示 `finalized`、`scheduled` 且 `preGame.published` 为真的场次。查询接口将起止时间合并为时段，在分组已锁定且两队完整覆盖公示名单后返回队名与球员 ID。先部署云函数，再发布小程序。草稿和进行中场次均不显示。

## 测试

```bash
npm test
npx tsc -p tsconfig.miniprogram.json --noEmit
npm test --prefix web
```

使用已登录、已授权的微信开发者工具在真实环境验证比赛、档案跳转和球员搜索。用开发者工具打开候选包后运行：

```bash
RESULTS_E2E_PROJECT=/absolute/path/to/project npm run test:e2e -- --runInBand e2e/results-browse.test.ts
```

- [数据库字段与历史集合](./DATABASE_SCHEMA.md)
- [微信官方服务类目](https://developers.weixin.qq.com/miniprogram/product/material/)
- [CloudBase 云函数部署](https://docs.cloudbase.net/cli-v1/functions/deploy)
