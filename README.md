<div align="center">

# AISeller Desktop

**用 AI 策划海外推广、为各平台写稿，在 Mac 上管理多渠道账号并分发内容。**

**简体中文**　·　[English](./README.en.md)

<sub>v0.8.0-nc.1　 ·　macOS / Apple 芯片　 ·　Electron + React</sub>

[非商业使用免费，商用须事先取得书面授权](./LICENSE)

[从策划到分发](#workflow)　·　[渠道与发布方式](#distribution)　·　[试跑分发预览](#preview)　·　[运行桌面端](#start)　·　[参与开发](#contribute)

</div>

你要向海外团队介绍一款会议笔记应用。X 上适合用一句话点出散会后没人认领任务的烦恼，LinkedIn 上可以演示怎样把纪要变成待办清单，Product Hunt 则需要一句话介绍、产品描述和开发者首评。

在 AISeller 里，你可以用一份产品资料准备这些内容，按产品关联不同平台的账号，也可以在同一平台管理多个账号。为每款产品[设置默认账号](./src/targets.jsx)后，就能在一处核对**哪个产品、哪个账号、发哪一版**。

> [!IMPORTANT]
> 本仓库提供 **AISeller 桌面客户端**。进入工作台需要登录，默认服务地址为空，需另接兼容的账号服务。仓库不含官网、账号后端、支付系统、发布后台或安装包。[本地示例](#preview)和模拟测试无需登录。

<a name="workflow"></a>
## 从选题策划到多渠道分发

1. **确定市场和选题。** 从产品官网或本机 Mac 应用建立档案，核对产品介绍、目标市场和受众。可以在[市场调研](./src/research.jsx)中搜索 GitHub 项目和 Hacker News 讨论，让已连接的 AI 根据资料和搜索结果建议定位与选题。采纳前可回到原文核实。
2. **按渠道写稿。** [快速推广](./src/quick.mjs)默认准备 X、LinkedIn、Bluesky 和 Product Hunt 四版初稿。接入 AI 后，模型会按目标市场的语言分别撰写短帖、使用场景和发布介绍。你可以逐版编辑、复制或一起导出。切换中英文界面会保留目标市场和已有文案。
3. **预览并确认分发。** 一次分发对应一款产品。设好默认账号后，在快速推广稿件下输入「发到默认账号」，查看匹配到的账号和文案。你可以在[分发预览](./src/publish.jsx)中逐项核对账号、正文、素材和时间，再确认整批发送或排期。生成稿件和查看预览都不会发帖。
4. **跟踪结果。** 在发布记录中查看各账号的回执。连续推广可给链接加上 UTM 标记，手动导入指标或接入已配置的 GA4，对照访问和注册数据来规划下一轮。

**AI 需要单独连接。** 可选用受支持且已登录的本机 AI 命令行工具、[模型 API](./src/providers.mjs) 或支持文本生成的 MCP 工具，具体见[连接设置](./src/connections.jsx)。服务商可能收费。未连接 AI 时可以用本机模板起稿，模板沿用产品简介的语言，无法翻译或按自定义要求改写。

<a name="distribution"></a>
## 各渠道如何分发

[渠道清单](./shared/platforms.json)列出 16 个渠道。每个平台支持的内容格式和最后一步操作都有差别。

| 发布方式 | 适用场景与条件 |
| --- | --- |
| 复制或在浏览器中发布 | 无需给客户端授权社交账号。X 和 Bluesky 可带稿打开编辑页，文案会进入网址参数。其他版本可复制后自行提交。 |
| 本机直连 | 授权后可在 X、LinkedIn、Bluesky 等平台发布文字。YouTube 和 Instagram 需要视频。视频检查与转码依赖 FFmpeg 和 ffprobe，纯文字分发无需安装它们。 |
| 到平台完成 | TikTok 视频上传至收件箱后仍需在 TikTok 内完成发布。Product Hunt、Hacker News 和 Medium 由客户端准备材料，你在各自官网提交。 |
| 通过 Postiz 分发视频 | 可选。需要能调用 API 的 Postiz 工作区和已连接的渠道账号。视频会上传至该服务，定时任务由远端执行。 |

直连发布取决于平台权限、审核和格式限制。上传成功不一定代表内容已经公开。仓库测试使用模拟响应，未逐个平台用真实账号验证发布。

**连续推广**支持为文字直发渠道规划 1 至 30 天的内容，日历用于核对时间。视频和官网提交走单次分发流程。本机任务要求 Mac 保持唤醒，应用保持运行和登录。错过时间的连续推广任务可能暂停。

<a name="preview"></a>
## 试跑一次分发预览

只需 Git 和 Node.js 24。下面的示例调用客户端的[本机模板和账号匹配逻辑](./src/quick.mjs)。克隆后无需安装 npm 依赖、连接 AI 或授权社交账号。示例使用虚构账号，不联网、不发送内容。

```sh
git clone https://github.com/adonliu/aiseller-app.git
cd aiseller-app
```

```sh
node --input-type=module <<'JS'
import { standard, quickBodies, quickSeed } from './src/quick.mjs'

const product = {
  id: 'notes', name: 'Fieldnotes', desc: '把会议记录变成待办清单。',
  localLinks: ['team-x', 'company-li', 'launch-ph']
}
const accounts = [
  { id: 'team-x', identifier: 'x', supported: true },
  { id: 'company-li', identifier: 'linkedin', supported: true },
  { id: 'launch-ph', identifier: 'producthunt', supported: true, manual: true }
]
const drafts = quickBodies(product, standard).map(d => ({ ...d, pid: product.id }))
const preview = quickSeed(product, accounts, drafts)
console.log(drafts.map(d => d.platform).join(', '))
console.log(Object.keys(preview.values.variants).join(', '))
JS
```

```text
x, linkedin, bluesky, producthunt
team-x, company-li
```

第一行是四版稿件，第二行是进入直发预览的两个账号。这个产品没有关联 Bluesky 账号，Product Hunt 需要手动提交。试着从 `localLinks` 中去掉 `'team-x'`，再运行一次。四版稿件仍然保留，预览只剩 `company-li`。

<a name="start"></a>
## 在 Mac 上运行

需要 Apple 芯片 Mac、Node.js 24 和 npm。在仓库根目录运行以下命令。首次安装会从 npm 下载锁定依赖，并由 Electron 安装脚本下载运行时。

```sh
npm ci
npm start
```

`npm start` 先用 Vite 构建界面，再打开 Electron。登录页右上角可以切换语言。开发数据默认保存在 `~/Library/Application Support/AISeller-Desktop-Dev`，请与日常工作区分开。

### 无需账号服务的模拟测试

[默认服务地址](./desktop/site.json)为空，因此登录时会看到未配置服务的提示，真实工作台保持锁定。关闭开发窗口后，运行以下命令查看模拟流程。

```sh
npm test
npm run build
npm run test:ui
```

单元测试覆盖指令解析、排期、账号隔离和结果统计。界面测试需要 macOS 图形桌面。它先打开真实登录页，确认未登录时无法读取工作区，再用临时目录和模拟账号演示工作台、快速推广、账号管理、推广计划和语言切换。测试窗口会自行关闭。请保持 `AISELLER_LIVE_CHECK` 未设置。

<details>
<summary><strong>接入已有的开发账号服务</strong></summary>

如果你掌控且信任的兼容服务已经在本机 3000 端口运行，可为单次启动指定地址。

```sh
AISELLER_SITE_URL=http://127.0.0.1:3000 npm start
```

地址只包含协议、主机和可选端口，末尾不加斜杠。开发模式仅允许 `localhost` 和 `127.0.0.1` 使用 HTTP，其他地址必须用 HTTPS。

浏览器打开 `/zh/desktop-login` 或 `/desktop-login`，通过 PKCE 和本机回调授权。服务还需提供 `/api/desktop/token`、`/api/desktop/jwks` 和 `/api/desktop/logout`。字段、签名和有效期校验见[账号模块](./desktop/account.cjs)。仅运行静态网站无法完成登录。请勿在应用中嵌入服务端私钥。

</details>

## 数据留在哪里

项目、草稿、排期和历史记录保存在 Mac 上，部分字段为明文。刷新令牌和专用密钥字段使用 Electron `safeStorage`。退出登录会锁定工作台，本地资料仍保留。

读取网址、请求模型、调用 MCP 工具、连接社交平台或分析服务时，相关内容可能发送给所选服务。只连接可信服务，公开反馈前请移除账号数据、日志、回调链接和工作区内容。

<a name="contribute"></a>
## 从哪一处开始改

| 想改进的体验 | 从这里读起 | 对应测试 |
| --- | --- | --- |
| 核对产品关联的账号和分发权限 | [账号范围](./desktop/portfolio.cjs) · [平台发布](./desktop/social.cjs) | [渠道测试](./tests/social.test.cjs) |
| 改进产品资料提取和第一份草稿 | [资料读取](./desktop/quick-source.cjs) · [快速推广](./src/quick.mjs) | [快速推广测试](./tests/quick.test.cjs) |
| 检查休眠、重启和账号切换后的队列 | [排期校验](./desktop/campaign.cjs) · [本机队列](./desktop/local.cjs) | [推广计划测试](./tests/campaign.test.cjs) |
| 改进界面翻译，同时保留用户原文 | [语言模块](./shared/locale.mjs) · [英文词典](./shared/en.json) | [界面切换](./tests/language-ui.cjs) |

欢迎提交带有最小复现步骤和测试的改动。一个适合首次参与的任务是补一组中英文指令，断言它们生成相同的渠道和时间。请先阅读[贡献指南](./CONTRIBUTING.md)。涉及安全问题时，请按[安全说明](./SECURITY.md)私下报告。

## 使用许可与商业授权

本源码版采用 [AISeller Desktop 非商业使用许可协议 1.0](./LICENSE)。你可以免费学习、运行、修改和分享本软件及其修改版，仅限非商业用途。再分发时请保留许可全文、版权和第三方声明，并标明修改。

**推广自己的商业产品也属于商用。** 企业内部经营、客户代运营、付费交付、商业集成和托管等用途均须事先取得项目维护者 [@adonliu](https://github.com/adonliu) 出具的书面商业授权。即使不收取软件费用，也需授权。注册、登录或下载不会自动获得商用权。

如需申请，可在本仓库的 [Issues](https://github.com/adonliu/aiseller-app/issues) 中请求商业授权联系方式。请勿公开客户资料、合同或密钥。申请本身不代表获批。

本许可仅适用于随附本协议的 AISeller 自有内容。此前版本已授予的权利不受影响。[第三方组件](./THIRD_PARTY_NOTICES.md)保留各自的许可。

Copyright © 2026 AISeller Contributors

[回到开头](#aiseller-desktop)　·　[Read in English →](./README.en.md)
