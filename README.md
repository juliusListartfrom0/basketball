# 🏀 篮球管理小程序

业余篮球球队的微信小程序，覆盖 **球员管理**、**篮球活动**、**比赛记录**、**智能分组** 与 **个人中心** 五条核心链路。

基于微信原生开发 + 腾讯云 CloudBase，零后端运维。

## 功能特性

### 球员管理
- 创建 / 编辑 / 删除球员，支持 `PG / SG / SF / PF / C` 五个位置
- 录入昵称、身高、体重、生日、综合评分
- 批量导入球员（云函数 `batchImportPlayers`）
- 下拉刷新 + 骨架屏加载

### 比赛记录
- 创建比赛（友谊赛 / 联赛 / 杯赛 / FIBA / NCAA）
- 逐节比分记录（4 节制）
- 球员数据统计（得分、篮板、助攻、抢断、盖帽、失误、犯规、投篮命中率）
- 已完成比赛支持球员评分：5 星半星交互映射为 1-10 分，标签最多 3 个，短评最多 80 字
- 比赛结果自动判定（胜 / 负 / 平）
- 比赛列表按时间倒序 + 分页加载

### 篮球活动
- 创建活动并分享到微信群
- 活动报名页：球员基于已绑定档案确认报名
- 组织者截止报名后进入三队分组
- 支持 **3 队双循环** 自动生成 6 场赛程
- 每场比赛可进入单独的技术统计录入页

### 智能分组
- **按位置均衡分组**（2 队）：按篮球位置分桶，桶内暴力搜索最优解（≤14人），均衡身高 / 体重 / 综合评分
- **蛇形分组**（2~N 队）：按综合评分降序蛇形轮流分配
- 一键自动分组 + 手动拖拽调整
- 草稿保存，支持继续编辑
- 锁定后分组不可变更，参赛名单与球员比赛数据保持同步

### 个人中心
- 微信静默登录 + OpenID 识别
- 球员关联绑定
- 球衣号码 / 位置 / 身份信息展示

## 赛程和赛果查询接口

将 `cloudfunctions/basketballResults` 部署为 `basketballBrowse`，用于查询赛程、赛果、球员档案和参赛记录。字段说明见 [数据库文档](./DATABASE_SCHEMA.md)。

赛果查询仅接受 `matches.status` 为 `finalized` 且 `matchStatus` 为 `finished` 的比赛。早期已锁定且有比分的记录允许缺省 `matchStatus`。赛前查询使用 `basketballBrowse` 的 `schedule` 操作，仅展示 `finalized`、`scheduled` 且 `preGame.published` 为真的场次。先部署云函数，再发布小程序。草稿和进行中场次均不显示。

## 独立网页版

`web/` 提供球员、球队、比赛与技术统计查询，管理员可以录入比赛日期、队伍和总比分。网页使用 CloudBase 用户名密码登录，业务接口只允许已配置 UID 的账号访问。网页和小程序使用同一套生产比赛数据。

在 `web/.env.local` 中设置 `VITE_CLOUDBASE_ENV` 和 `VITE_API_BASE`，例如 `https://<HTTP 网关域名>/basketball-api`。运行 `npm ci --prefix web`、`npm test --prefix web` 和 `npm run build --prefix web`，将 `web/dist/` 部署到静态网站托管的 `/basketball/`。

`cloudfunctions/basketballWebApi/` 是 Node.js 事件函数。配置 `BASKETBALL_ENV`、`BASKETBALL_ADMIN_IDS`、`BASKETBALL_READER_IDS` 和 `BASKETBALL_WEB_ORIGINS`，后面三项使用逗号分隔。通过 HTTP 网关将 `/basketball-api` 指向该函数，并开启身份认证和路径透传。网页只调用业务接口，浏览器用户对数据库 HTTP 接口的直接访问由网关策略拒绝。

### 短信验证码登录

配置好 [CloudBase 短信服务商](https://docs.cloudbase.net/authentication-v2/auth/custom-sms-provider)并开启手机号登录后，构建网页时设置 `VITE_PHONE_LOGIN_ENABLED=true`。用户首次用账号密码登录，在「登录设置」验证并绑定中国大陆手机号。之后可用短信验证码登录同一账号，球队权限继续按原 UID 生效。

## 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | 微信小程序原生框架（WXML / WXSS / TypeScript） |
| UI 组件 | [Vant Weapp](https://vant-ui.github.io/vant-weapp/) |
| 后端 | 腾讯云 CloudBase（`wx.cloud`） |
| 数据库 | CloudBase NoSQL 文档数据库 |
| 云函数 | Node.js（`getOpenId`、`batchImportPlayers`、`submitPlayerRating`，入口均为 `index.ts`） |
| 测试 | Jest（unit / page / component / E2E） |

## 项目结构

```
basketball/
├── miniprogram/                # 小程序前端
│   ├── app.ts                  # CloudBase 初始化
│   ├── app.json                # 页面路由 & TabBar 配置
│   ├── app.wxss                # 全局样式（Coinbase Blue 主题）
│   ├── pages/
│   │   ├── index/              # 首页
│   │   ├── players/            # 球员（列表 / 新增 / 详情）
│   │   ├── activity/           # 活动（列表 / 创建 / 详情 / 报名 / 分组）
│   │   ├── match/              # 比赛（列表 / 创建 / 分组 / 详情 / 技术统计录入）
│   │   └── profile/            # 个人中心
│   ├── components/             # 自定义组件
│   │   ├── player-card/        # 球员卡片
│   │   ├── player-stat-input/  # 数据录入组件
│   │   ├── group-animation/    # 分组动画
│   │   ├── skeleton/           # 骨架屏
│   │   └── toast/              # Toast 提示
│   ├── utils/                  # 工具函数
│   │   ├── activity-helper.ts  # 活动工具（报名、赛程、分组快照）
│   │   ├── match-helper.ts     # 比赛工具（分组算法、数据计算）
│   │   ├── group-algorithm.ts  # 分组算法
│   │   ├── db.ts               # 数据库封装
│   │   └── basketball.ts       # 篮球常量 & 工具
│   └── styles/                 # 样式文件
├── cloudfunctions/             # 云函数
│   ├── getOpenId/              # OpenID 获取
│   ├── batchImportPlayers/     # 批量导入球员（入口：index.ts）
│   └── submitPlayerRating/     # 球员评分写入、节流与摘要聚合
├── scripts/                    # 脚本工具
│   └── import-players.ts       # 球员数据导入脚本
├── tests/                      # Jest 分层测试（unit / page / component）
├── e2e/                        # E2E 测试
├── docs/
│   ├── design-match-record.md  # 比赛记录功能设计
│   ├── automated-testing-guide.md  # 测试指南
│   └── archive/                # 归档文档（历史计划、报告）
├── package.json
├── jest.config.ts
├── jest.page.config.ts
├── jest.component.config.ts
├── jest.e2e.config.ts
├── project.config.json         # 微信开发者工具配置
├── DATABASE_SCHEMA.md          # 数据库设计
└── DEPLOYMENT.md               # 部署指南
```

页面逻辑入口统一使用 TypeScript，例如 `miniprogram/pages/activity/list/list.ts` 与 `miniprogram/pages/players/detail/detail.ts`。

## 快速开始

### 前置条件

- [微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)
- 已开通 [CloudBase](https://tcb.cloud.tencent.com/) 环境

### 1. 克隆 & 安装

```bash
git clone https://github.com/julius19910613/basketball.git
cd basketball
npm install
```

### 2. 导入项目

用微信开发者工具导入项目根目录（包含 `project.config.json`）。

### 3. 配置云环境

在 `miniprogram/app.ts` 中设置你的云环境 ID：

```javascript
wx.cloud.init({
  env: 'your-env-id',  // 替换为你的 CloudBase 环境 ID
  traceUser: true,
});
```

### 4. 创建数据库集合

在 CloudBase 控制台依次创建：

| 集合 | 用途 |
|------|------|
| `users` | 用户信息 |
| `teams` | 球队信息 |
| `team_members` | 球队成员关系 |
| `players` | 球员档案 |
| `activities` | 篮球活动主记录 |
| `activity_registrations` | 活动报名记录 |
| `matches` | 比赛记录 |
| `player_match_stats` | 球员单场比赛统计索引 |
| `player_ratings` | 用户对单场出场球员的评分源记录 |
| `match_player_rating_summaries` | 单场球员评分公开摘要 |
| `player_rating_summaries` | 球员长期评分公开摘要 |

详细字段说明见 [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md)。

比赛记录状态约定：
- `draft`：待分组，可继续调整参赛名单与队伍分配
- `finalized`：分组已锁定，列表进入详情页

球员评分约定：
- 只有 `matchStatus === "finished"` 的比赛可评分；`ratingSession` 不存在或 `ratingSession.status === "open"` 时开放，其它状态拒绝。
- 当前实现采用 `matches.ratingSession` 作为内嵌评分开关，没有独立 `match_rating_sessions` 集合。
- 前端可读取公开摘要。查询本人的单场评分时，通过 `submitPlayerRating` 的 `listMine` 操作，由云函数按当前微信用户的 OpenID 读取 `player_ratings`。
- `submitPlayerRating` 云函数使用 `cloud.getWXContext().OPENID` 写入，校验出场名单、3 秒/10 秒频率限制，并从 `player_ratings` 源数据重算聚合摘要。
- 老数据若缺少 `playerStats`，会兼容 `selectedPlayerIds` 判断可评分球员并在评分记录标记 `compatMode`；建议后续补齐技术统计以降低名单误判风险。

篮球活动状态约定：
- `draft`：草稿，尚未发布报名
- `registration_open`：报名中
- `registration_closed`：报名截止，等待分组
- `grouped`：三队分组完成，待生成赛程
- `in_progress`：6 场双循环赛程已生成
- `finished`：活动全部完成

### 5. 部署云函数

在微信开发者工具中右键 `cloudfunctions/getOpenId`、`cloudfunctions/batchImportPlayers` 或 `cloudfunctions/submitPlayerRating`（入口均为 `index.ts`）→ **上传并部署：云端安装依赖**。

组件交互测试示例：`tests/player-stat-input.component.test.ts`。

## 测试

```bash
npm test               # 运行 unit + page + component，并生成 coverage/
npm run test:unit      # 纯逻辑测试
npm run test:page      # 页面逻辑测试
npm run test:component # 组件渲染/交互测试
npm run test:self      # 球员模块自测
npm run test:e2e       # miniprogram-automator E2E
npm run test:ci        # 本地模拟 CI（非 E2E + E2E）
```

说明：`npm test` 默认聚合 `unit`、`page`、`component` 三层，并输出覆盖率到 `coverage/`；E2E 需要显式执行 `npm run test:e2e`。

## UI 主题

| Token | 色值 | 用途 |
|-------|------|------|
| `--primary-color` | `#1652F0` | 主色调 |
| `--secondary-color` | `#3B82F6` | 辅助色 |
| `--background` | `#F4F8FF` | 页面背景 |
| `--text-color` | `#0F172A` | 主文字 |
| `--light-text` | `#64748B` | 辅助文字 |

## 常见问题

| 问题 | 解决方案 |
|------|----------|
| 报错 `-502005` | 检查 `players`、`matches` 等集合是否已在 CloudBase 创建 |
| 报名页提示未绑定球员 | 先到「个人中心」绑定当前微信对应的球员档案 |
| 无法获取 `openid` | 确认云环境 ID 与 `getOpenId` 云函数在同一环境 |
| 评分按钮不可用 | 比赛需为 `matchStatus=finished`，且当前用户需能获取 OpenID |
| 评分集合缺失 | 创建 `player_ratings`、`match_player_rating_summaries`、`player_rating_summaries` 并部署 `submitPlayerRating` |
| 已锁定比赛无法改分组 | 预期行为：`isGroupingLocked=true` 后仅允许查看详情 |
| Vant 组件未生效 | 在微信开发者工具中执行「工具 → 构建 npm」 |

## 相关文档

- [微信小程序云开发文档](https://developers.weixin.qq.com/miniprogram/dev/wxcloud/basis/getting-started.html)
- [CloudBase 官方文档](https://docs.cloudbase.net/)
- [Vant Weapp 文档](https://vant-ui.github.io/vant-weapp/)
- [部署指南](./DEPLOYMENT.md) · [数据库设计](./DATABASE_SCHEMA.md)

## License

[MIT](./LICENSE)
