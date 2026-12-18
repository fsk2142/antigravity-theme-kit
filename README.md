# Antigravity Theme Kit

面向 **Antigravity 2.34.0 ~ 2.41.3+（Windows 11，Node.js >= 22.13）** 的模块化主题、动效与零闪烁官方汉化框架（当前版本 **`v1.1.1`**）。

采用 **`core/` 通用底座 + `themes/` 可插拔皮肤 + `plugins/` 原生 Sidecar 插件** 架构：新增一套主题只需放一个 `theme.json`，守护进程数秒内自动热重载，无需修改 `app.asar` 或 `language_server.exe`。

---

## 核心特性（v1.1.1）

- **6 套配色直选 + 槽位自由混搭**：内置「原生反重力」与 5 套季节/质感主题，支持**氛围粒子、舞台边饰、侧栏与交互图标**三大槽位独立混搭或一键跟随配色。
- **零闪烁免手动官方中文汉化**：基于 Antigravity 官方 `en.json` / `zh-CN.json` 构建 3,844 条精准中英映射，采用 React 安全实时 DOM 翻译，彻底移除 `Page.reload()`，启动与重启零灰屏、零闪屏。
- **6 组扁平折叠设置页**：无缝融入 Antigravity **系统设置 → 外观**，支持 6 套主题网格直选、配色深浅（20%–150%）、浅/暗/跟随系统、默认/强烈对比度与各分组主开关，原生暗色模式完全自适应。
- **离线 SQLite 用量统计与实时胶囊**：输入框底部实时显示轮次、流式速度、TTFT、缓存命中率与官方模型额度，按 `Ctrl+Shift+M` 可随时唤起用量统计看板。
- **升级自动保活**：守护进程支持 Windows 快捷方式自愈、计划任务保活与 Antigravity 升级后自动带参重启重连。

---

## 目录结构

```text
antigravity-theme-kit/
├── install.mjs                   # 一键安装 / 卸载 / 状态检查 / 平滑重启
├── core/                         # 通用底座（所有主题共享）
│   ├── ambient.js                # 统一动效引擎：智能限帧 RAF、多锚点工作池、离屏缓存、插件避让、看门狗
│   ├── base.css                  # 结构样式：Antigravity 2.41.3 变量映射、6 卡片设置页、胶囊与无障碍焦点环
│   ├── daemon.mjs                # 守护进程：CDP 注入、Token 鉴权、热重载、本地遥测与偏好持久化
│   ├── runtime.js                # 运行时中枢：主题/槽位管理、零闪烁实时汉化、纹理绘制、额度探测
│   └── stats-reader.mjs          # 离线只读本地 SQLite 用量统计（零网络）
├── themes/                       # 可插拔主题包
│   ├── crimson-vinyl/            # 红韵留声 · 经典红金
│   ├── violet-bloom/             # 紫陌花开 · 春日紫韵
│   ├── willow-rain/              # 柳岸夏雨 · 夏日翠绿
│   ├── autumn-grove/             # 秋林漫步 · 秋日暖橙
│   └── snow-sled/                # 雪原橇行 · 冬日冰蓝
└── plugins/
    └── atk-rhythm-stats/         # 原生 Sidecar 用量统计插件
```

---

## 内置主题

| 主题 ID | 名称 | 配色与动效 |
|---|---|---|
| `native` | 原生反重力 | 保留 Antigravity 原生浅/暗色板，可单独混搭任意主题的氛围、舞台与图标槽位 |
| `crimson-vinyl` | 红韵留声 | 经典红金 · 音符飘落 + 复古播放器（黑胶/录音机/CD/MP3）巡游 |
| `violet-bloom` | 紫陌花开 | 春日紫韵 · 嫩绿草坪细紫花 + 四款春花双层错峰绽放 + 春风/双蝶共舞/蒲公英/蜜蜂采蜜 |
| `willow-rain` | 柳岸夏雨 | 夏日翠绿 · 1D 弹簧水波荷塘 + 雨晴三态 + 水牛/河马/卡皮巴拉戏水互动 |
| `autumn-grove` | 秋林漫步 | 秋日暖橙 · 晴日阵风与区域堆积落叶堆 + 狐狸/小兔/松鼠 8 帧步态与专属动作 |
| `snow-sled` | 雪原橇行 | 冬日冰蓝 · 交互雪地物理与雨雪天气 + 哈士奇/阿拉斯加/萨摩耶 8 帧步态与雪地互动 |

5 套定制主题均支持 **浅色 / 深色** 双色板（70 组核心色对全量通过 WCAG 对比度审计），与明暗模式正交解耦。

---

## 6 组折叠设置面板

打开 **系统设置 → 外观** 即可看到原生融合的 6 组扁平折叠设置卡片，所有开关实时生效并自动持久化：

1. **界面配色与默认搭配**（默认展开）— 6 套主题网格直选、「仅留配色 / 恢复动效」快捷预设、配色深浅滑块、外观明暗与默认/强烈对比度
2. **全屏主题氛围飘落特效** — 氛围主题槽位下拉 + 总开关 + 粒子密度 / 大小 / 飘落速度 / 深浅 4 项精细滑块
3. **输入框舞台与边饰** — 舞台槽位下拉 + 总开关 + 会话窗口活动动效（流式舞台）+ 输入框贴弧顶沿与边角纹理
4. **侧栏与交互图标** — 图标槽位下拉 + 总开关 + 侧栏活动会话动效 + 工作区展开/折叠图标 + 发送/停止按钮样式（纸飞机 / 箭头 / 主题专属）
5. **统计与遥测** — 总开关 + 底部实时遥测胶囊 + 用量统计看板（`Ctrl+Shift+M`）+ 悬浮卡片模型额度 + 官方额度条
6. **性能与兼容** — 官方中文界面零闪烁实时汉化、升级后自动带参重启保活、融合官方上下文圆环、节日特效自动避让、生成完成提示音、低配流畅模式

> 提示：「原生反重力」主题本身不含自带流式舞台，如需在原生配色下开启舞台动画，只需在「输入框舞台与边饰」右侧下拉框选择 5 套主题之一混搭即可。

---

## 新增自定义主题

在 `%USERPROFILE%\.antigravity-theme-kit\themes\`（或仓库 `themes/`）下新建目录，例如 `themes/my-paper/`，放入 `theme.json` 即可。

### 最小示例

```json
{
  "id": "my-paper",
  "name": "我的主题",
  "description": "一句话简介",
  "order": 70,
  "light": { "accent": "#C45A3C", "accentFg": "#FFFFFF", "bg0": "#FBF7F2" },
  "dark":  { "accent": "#E07A5C", "accentFg": "#FFFFFF", "bg0": "#1C1917" }
}
```

### 注意事项

- **`id` 必须与目录名一致**，否则 `extras.js` 无法挂载
- **建议复制现有 `theme.json` 后只改色值**，缺失字段会用基线主题自动补齐
- 完整色板共 48 个键，按以下分组：
  - 主强调：`accent`、`accentFg`、`accentDeep`、`accentHover`、`accentLink`、`accentSoft`、`accentSoftAlpha`、`bubble`、`bubbleHi`
  - 画布表面：`bg0`~`bg4`、`sidebar`、`sidebarActive`、`card`、`popover`
  - 边框文字：`border1`~`border4`、`text1`~`text5`、`scrollbar`
  - 代码输入框：`codeBlock`、`codeBanner`、`codeInline`、`composerBg`、`composerBorder`、`composerBezel`、`composerBezelEdge`、`composerHighlight`
  - 图表热力：`gold`、`chartCache`、`chartUncached`、`chartOutput`、`hm0`~`hm7`

### 可选动效

编写 `extras.js` 时调用统一引擎，无需自己处理 RAF、DPI、多锚点、切会话防抖、插件避让：

```js
window.__ATK_EXTRAS_REGISTRY__['my-paper'] = (api) => {
  const engine = window.__ATK_AMBIENT_ENGINE__;
  return engine.mount(api, {
    themeId: 'my-paper',
    palette: (polarity) => ({ /* 配色 */ }),
    drawAmbient: (ctx, particle, palette, rect) => { /* 全屏飘落绘制 */ },
    drawEq: (ctx, particle, palette) => { /* 输入框巡游绘制 */ },
  });
};
```

守护进程会在注入前做语法预检并独立 `try/catch` 隔离，单主题脚本报错不影响框架运行。

---

## 安装与卸载

```powershell
node install.mjs install    # 安装底座、全部主题、原生插件与静默自启
node install.mjs status     # 查看安装状态、已加载主题与守护进程
node install.mjs inject     # 手动立即触发一次注入
node install.mjs relaunch   # 修补快捷方式并带参平滑重启 Antigravity
node install.mjs uninstall  # 完整卸载并还原窗口、插件与快捷方式
```

### 运行时目录

- 安装位置：`%USERPROFILE%\.antigravity-theme-kit\`
- 守护进程日志：`daemon.log`
- 用户偏好：`prefs.json`
- 原生插件：`%USERPROFILE%\.gemini\config\plugins\atk-rhythm-stats\`
- 统计索引：`%USERPROFILE%\.gemini\antigravity\.atk-stats-index.json`

升级安装会自动保留你在 `themes/` 下自建的主题目录。

---

## 技术要点

- **单 RAF 合并循环** — 所有主题动效共用一个 `requestAnimationFrame`，避免多主题争抢
- **多锚点工作池** — 主输入框与子 Agent 面板独立运行动效，互不干扰
- **离屏精灵缓存** — 巡游角色按需烘焙到离屏 canvas，之后纯 `drawImage` 零渐变分配
- **Canvas 纹理绘制** — 输入框弧顶与角落纹理按实际宽度重绘，任意窗口尺寸不变形
- **零闪烁实时汉化** — 启动时加载官方词典做 React 安全节点翻译，跳过代码块、SVG 与用户输入区
- **偏好持久化** — 通过守护进程的本地接口存取，规避 Antigravity 动态端口导致的 `localStorage` 隔离
- **网页开孔感知与后台休眠** — 检测到浏览器内容时自动隐藏悬浮图层，窗口不可见时暂停所有动画与轮询

---

## 许可

MIT
