# Antigravity Theme Kit 架构与扩展规范

为了在后续继续增加主题、动效、图标与功能开关时保持代码清晰可控，本项目采用 **四层解耦架构**，核心引擎与各主题素材完全分离。

## 1. 目录职责分层

```text
antigravity-theme-kit/
├── core/                      # 【L2 & L3 核心层】所有主题共享，新增主题无需修改
│   ├── ambient.js             # 统一动效引擎：智能限帧 RAF、多锚点工作池(eqPool)、12 槽位精灵缓存与显存回收、插件 iframe 避让、看门狗
│   ├── runtime.js             # 运行时中枢：主题注册、明暗极性(light/dark/auto)、分组功能开关、底部胶囊与悬停自动额度刷新、原生设置栏挂载
│   ├── base.css               # 全局结构样式：CSS 变量映射、功能开关门控、底部胶囊、悬浮卡片、设置面板
│   ├── daemon.mjs             # 本地守护进程：扫描 themes/、单主题预加载注入、/atk-extras 按需下发、本地遥测与偏好持久化
│   └── stats-reader.mjs       # 会话与 Token 用量遥测读取
├── themes/                    # 【L1 主题包层】每套主题完全自包含，即插即用
│   └── <theme-id>/
│       ├── theme.json         # 必填：名称、描述、可选 order 排序权重、iconSvg 图标、light/dark 双色表
│       ├── extras.js          # 可选：主题专属动效脚本（支持巡游 parade 或自定义 drawCustomDock），挂接到 window.__ATK_AMBIENT_ENGINE__
│       └── extras.css         # 可选：主题专属样式微调
├── plugins/                   # 【L4 扩展插件层】
│   └── atk-rhythm-stats/      # 独立用量统计看板插件
└── install.mjs                # 一键安装/卸载脚本
```

## 2. 状态与功能开关规划

- **主题与明暗正交解耦**：
  - `themeId`：具体主题 ID（如 `crimson-vinyl`、`violet-bloom`）或 `native`（官方原版主题）。
  - `mode`：仅保留 `light`（默认）/ `dark` / `auto`（跟随系统），已彻底移除旧版 `mode: 'off'`；点击官方设置栏顶部原生明/暗/系统按钮时自动切换为 `themeId: 'native'`。
- **14 项功能开关（按 3 组管理）**：
  - **核心视觉动效**：`ambientFx`、`eqDock`、`composerDecor`、`sidebarEq`、`workspaceVinyl`
  - **信息与用量展示**：`liveMetricsPill`、`mergeContextRing`、`capsuleQuotaInfo`、`officialQuota`、`rhythmStats`
  - **信息与用量展示（含开关）**：`playStopBtn`、`liveMetricsPill`、`rhythmStats`、`capsuleQuotaInfo`、`officialQuota`
  - **兼容与声音**：`mergeContextRing`、`holidayAutoYield`、`completionSound`、`lowSpecMode`
  - 新增开关只需在 `core/runtime.js` 的 `DEFAULT_SETTINGS` 与 `FEATURE_META`（指定 `group`）各加一行，并在 `core/base.css` 或 `core/ambient.js` 中读取对应 `data-atk-*` 属性即可。

## 3. 如何零改动核心代码新增一套主题（3 步）

1. **新建目录**：在 `themes/` 下新建 `themes/<your-theme-id>/`。
2. **编写 `theme.json`**（图标与配色全部收敛在此）：
   ```json
   {
     "id": "my-theme",
     "name": "我的主题",
     "description": "一句话简介",
     "order": 70,
     "hasExtras": true,
     "iconSvg": "<svg viewBox=\"0 0 24 24\" width=\"16\" height=\"16\">...</svg>",
     "light": { "accent": "#...", "bg0": "#..." },
     "dark":  { "accent": "#...", "bg0": "#..." }
   }
   ```
   - `theme.json` 中缺失的配色字段会自动按基线主题补全，不会产生无效 CSS。
   - `order` 决定在设置栏的展示顺序，未填则排在默认内置主题之后按字母序排列。
3. **（可选）编写 `extras.js`**：
   - 调用 `window.__ATK_AMBIENT_ENGINE__.mount(api, spec)`，只需提供：
     - `themeId`
     - `palette(polarity)`：返回当前明暗配色
     - `ambientTypes` / `drawAmbient(ctx, p, pal)`：全屏飘落矢量绘制
     - `eqTypes` / `drawEq(ctx, p, pal)`：输入区工作时上浮矢量绘制
     - `onSync(state)`（可选）：如侧栏自定义装饰同步
   - 无需自己写 `requestAnimationFrame`、DPI 适配、多锚点池、切会话防卡顿、缓进缓出或插件遮罩避让逻辑，全部由 `core/ambient.js` 统一托管。

## 5. 全主题声明式图标与 Q 版巡游小队引擎 (Phase 2)

- **声明式图标字段 (`themes/<id>/theme.json`)**：
  - `iconSvg`：24×24 精致彩色实心主图标，全插件唯一图标源（设置栏、设置面板标题、底部胶囊内芯、悬浮卡片标题、统计侧边页共用）。
  - `iconMotion`：`"sway"`（方向型图标轻柔摇摆）或 `"spin"`（对称雪花缓慢旋转）。
  - `workspaceIconOpenSvg` / `workspaceIconClosedSvg`：侧边栏工作区文件夹展开/折叠双态 SVG，由 `core/runtime.js` 自动注入 `--atk-ws-icon-open` / `--atk-ws-icon-closed`。
  - `runningIconSvg`：侧边栏运行中会话/子 Agent 旋转指示图标，由 `core/runtime.js` 统一同步。
- **统一巡游引擎 (`core/ambient.js` v3.0.0)**：
  - `spec.parade`：全部 6 套主题共用同一巡游框架，严格归一化身高（领队 ~35px / 随从 ~22px），支持多锚点（主窗口 + 全部子 Agent `.surface-composer` 独立运行）与 28px 左右边缘淡入淡出。
  - `spec.drawFootprint`：仅在小队最末尾身后留下迷你逐渐消隐脚印（领队与随从之间不加脚印）。
- **全主题共享交互 (`core/base.css`)**：
  - 发送/停止键 `▶ / ❚❚` 样式覆盖主对话框与子 Agent `.surface-composer`，配色自动跟随 `--atk-accent`；通用微交互（侧栏选中条、工具调用呼吸边、点赞弹跳等）全主题共享。
