# Antigravity Theme Kit · 轻量可扩展主题框架 (v1.0.0)

完全脱离船板补丁、面向 **Antigravity 2.34.0 ～ 2.38.0+ (Windows 11)** 的模块化主题框架，与任意汉化补丁零冲突共存。采用 **`core/` 通用底座 + `themes/` 可插拔皮肤 + `plugins/` 原生 Sidecar 插件** 三层架构，新增一套纯配色皮肤只需放 1 个 `theme.json`，2.5 秒自动热重载。

## 目录结构

```text
antigravity-theme-kit/
├── install.mjs                   # 统一一键安装 / 卸载 / 状态检查
├── core/                         # 通用底座（所有主题共享）
│   ├── daemon.mjs                # Windows CDP 注入、扫描 themes/、热重载、本地统计/实时遥测接口
│   ├── stats-reader.mjs          # 离线只读本地 SQLite 统计与实时速度解析器（零网络）
│   ├── base.css                  # 原生表面接管、2.37–2.38 网页控制开孔与后台 shimmer 休眠守卫、官方额度隐藏、控制面板样式
│   └── runtime.js                # 主题引擎、9 项按需开关、实时速度胶囊、用量统计弹窗、extras 生命周期隔离
├── themes/                       # 可插拔主题包（放进来即可热识别）
│   ├── netease-red/              # 云村红（全功能：对齐 dsh-theme-netease-red v1.0.0 + 频谱/黑胶/播放键）
│   │   ├── theme.json
│   │   ├── extras.css
│   │   └── extras.js
│   ├── meadow-soft/              # 青砚微绿（纯 JSON 示范皮肤：零 JS、零 CSS）
│   ├── spring-blossom/           # 春樱绽放（浅樱宣纸 + 樱花瓣飘落特效）
│   ├── summer-rain/              # 夏雨听荷（清岚雨雾 + 细雨飘落特效）
│   ├── autumn-maple/             # 秋枫落叶（暖杏宣纸 + 枫叶飘落特效）
│   └── winter-snow/              # 冬雪松墨（晴雪霜蓝 + 轻雪缓降特效）
└── plugins/
    └── ncm-rhythm-stats/         # 官方原生 Sidecar 用量统计插件（/global 左侧扩展栏 + /pane 右侧分屏）
```

## 9 项细粒度按需开关（系统设置 → 外观界面实时生效）

打开 Antigravity **「系统设置 → 外观界面」** 即可看到原生融合的 **「🎨 Antigravity Theme Kit · 主题与按需功能设置」** 面板（不占用主聊天区任何悬浮胶囊），支持切换全部 6 套主题与以下 9 项独立开关：

1. **会话窗口 42 柱律动条**（流式生成时输入框上方 42 根跳动频谱条）
2. **侧边栏运行中律动条**（运行中会话 / 子 Agent / 副栏 Tab 呼吸红边与迷你均衡器）
3. **侧边栏黑胶工作区图标**（展开黑胶唱片 / 折叠牛皮纸唱片袋）
4. **播放 / 暂停键播放器样式**（发送/停止键 ▶ / ❚❚ 样式）
5. **用量统计看板与入口**（控制弹层入口与 `Ctrl+Shift+M` 弹窗）
6. **底部实时遥测胶囊**（挂载于主输入框正下方，悬停展开当前轮次 + 会话 Token 用量详情卡）
7. **官方额度条 / 额度信息**（关闭后自动隐藏 Antigravity 原生额度条与额度提示）
8. **生成完成双音提示音**（Web Audio 柔和提示音，默认关闭）
9. **四季氛围粒子特效**（独立开关春樱/夏雨/秋叶/冬雪飘落特效，后台与网页控制开孔时自动休眠）

## 如何新增一套自己的主题？

在 `%USERPROFILE%\.antigravity-theme-kit\themes\`（或本仓库 `themes/`）下新建一个文件夹，例如 `themes/my-paper/`，放入 `theme.json`：

- **建议整体复制 `themes/meadow-soft/theme.json` 后只改色值，不要随意删字段**；如果只改部分字段，守护进程会自动用默认主题基线补齐缺失字段并在控制台给出告警，不会生成无效 CSS。
- **`id` 字段必须与目录名保持一致**（例如目录 `themes/my-paper/` 对应 `"id": "my-paper"`），以便挂载可选的 `extras.css` / `extras.js`。
- **完整色板字段分组**（`light` 与 `dark` 结构相同，共 47 个色值键）：
  - 主强调与气泡：`accent`、`accentDeep`、`accentHover`、`accentLink`、`accentSoft`、`accentSoftAlpha`、`bubble`、`bubbleHi`
  - 画布与表面：`bg0`～`bg4`、`sidebar`、`sidebarActive`、`card`、`popover`
  - 边框与文字：`border1`～`border4`、`text1`～`text5`、`scrollbar`
  - 代码与输入框：`codeBlock`、`codeBanner`、`codeInline`、`composerBg`、`composerBorder`、`composerBezel`、`composerBezelEdge`、`composerHighlight`
  - 统计图表与热力图：`gold`、`chartCache`、`chartUncached`、`chartOutput`、`hm0`～`hm7`
- 如果为自定义主题编写了 `extras.js`，守护进程会在注入前做语法预检并独立 `try/catch` 隔离，单主题脚本报错不会影响框架运行。
- 升级安装时会自动保留你在 `%USERPROFILE%\.antigravity-theme-kit\themes\` 下自建的主题目录，同时自动清理旧版 `~/.antigravity-ncm-theme` 单主题残留避免双重注入。

## 快速安装与卸载

```bash
node install.mjs install    # 一键安装底座、全部主题、原生 Sidecar 统计插件与静默自启
node install.mjs status     # 查看安装状态、已加载主题列表与守护进程
node install.mjs inject     # 手动立即触发一次注入
node install.mjs uninstall  # 完整卸载并还原窗口、原生插件与快捷方式
```
