# Antigravity Theme Kit

面向 **Antigravity 2.34.0 ~ 2.39.0+（Windows 11）** 的模块化主题框架。

采用 **`core/` 通用底座 + `themes/` 可插拔皮肤 + `plugins/` 原生 Sidecar 插件** 四层架构：新增一套主题只需放一个 `theme.json`，守护进程 3.5 秒内自动热重载。

---

## 目录结构

```text
antigravity-theme-kit/
├── install.mjs                   # 一键安装 / 卸载 / 状态检查
├── core/                         # 通用底座（所有主题共享）
│   ├── ambient.js                # 统一动效引擎：智能限帧 RAF、多锚点工作池、12 槽位离屏缓存、插件避让、看门狗
│   ├── base.css                  # 结构样式：变量映射、功能门控、底部胶囊、设置面板
│   ├── daemon.mjs                # 守护进程：CDP 单主题预加载注入、按需下发 extras、热重载、本地遥测与偏好持久化
│   ├── runtime.js                # 运行时中枢：主题注册、明暗极性、功能开关、纹理绘制、额度探测
│   └── stats-reader.mjs          # 离线只读本地 SQLite 用量统计（零网络）
├── themes/                       # 可插拔主题包
│   ├── crimson-vinyl/              # 红韵留声 · 经典红金
│   ├── celadon-ink/              # 青砚墨竹 · 护眼青绿
│   ├── violet-bloom/           # 紫陌花开 · 春日紫金
│   ├── willow-rain/              # 柳岸夏雨 · 夏日翠绿
│   ├── autumn-grove/             # 秋林漫步 · 秋日暖橙
│   └── snow-sled/              # 雪原橇行 · 冬日冰蓝
└── plugins/
    └── atk-rhythm-stats/         # 原生 Sidecar 用量统计插件
```

---

## 内置主题

| 主题 ID | 名称 | 配色与动效 |
|---|---|---|
| `crimson-vinyl` | 红韵留声 | 经典红金 · 音符飘落 + 复古播放器（黑胶/录音机/CD/MP3）巡游 |
| `celadon-ink` | 青砚墨竹 | 护眼青绿 · 竹叶墨珠飘落 + 文房四宝（纸/笔/砚/墨）巡游 |
| `violet-bloom` | 紫陌花开 | 春日紫韵 · 薰衣草花瓣飘落 + 顶边随机开 1~4 朵紫花 |
| `willow-rain` | 柳岸夏雨 | 夏日翠绿 · 细雨丝与雨滴飘落 + 水牛/河马/水豚/水鼩鼱游泳巡游 |
| `autumn-grove` | 秋林漫步 | 秋日暖橙 · 三层秋叶飘落 + 狐狸/小兔/松鼠/荷兰猪巡游 |
| `snow-sled` | 雪原橇行 | 冬日冰蓝 · 圆弧雪团飘落 + 因纽特老爷爷与雪橇犬巡游 |

每套主题支持 **浅色 / 深色** 双色板，与明暗模式正交解耦。

---

## 14 项功能开关

打开 **系统设置 → 外观 → 🎨 Theme Kit** 即可看到原生融合的设置面板，所有开关实时生效。

### 核心视觉动效（5 项）

1. **全屏氛围飘落动效** — 主题专属粒子飘落，覆盖整个对话区
2. **会话窗口活动动效** — 生成时输入框上方的矢量巡游动画
3. **输入框边角纹理** — canvas 绘制的弧顶纹与角落光晕
4. **侧边栏活动会话动效** — 运行中会话的呼吸指示
5. **侧边栏会话图标** — 主题化的工作区展开/折叠图标

### 信息与用量展示（5 项）

6. **开始/暂停图标** — 输入框发送/停止键的主题化样式
7. **底部实时遥测** — 输入框下方的轮次与 Token 用量胶囊
8. **用量统计看板** — `Ctrl+Shift+M` 唤起的统计弹窗
9. **悬浮卡片模型额度** — 胶囊悬停展开的用量详情卡
10. **官方额度条** — 关闭后隐藏原生额度显示

### 兼容与声音（4 项）

11. **融合官方上下文圆环** — 用自有圆环替代原生上下文指示器
12. **节日特效自动避让** — 官方节日特效激活时自动降低本框架动效强度
13. **生成完成提示音** — Web Audio 柔和双音提示（默认关闭）
14. **低配流畅模式** — 降帧省电，适合远程桌面或低端设备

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
  "light": { "accent": "#C45A3C", "bg0": "#FBF7F2" },
  "dark":  { "accent": "#E07A5C", "bg0": "#1C1917" }
}
```

### 注意事项

- **`id` 必须与目录名一致**，否则 extras 无法挂载
- **建议复制现有 `theme.json` 后只改色值**，缺失字段会用基线主题自动补齐
- 完整色板共 47 个键，按以下分组：
  - 主强调：`accent`、`accentDeep`、`accentHover`、`accentLink`、`accentSoft`、`accentSoftAlpha`、`bubble`、`bubbleHi`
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

```bash
node install.mjs install    # 安装底座、全部主题、原生插件与静默自启
node install.mjs status     # 查看安装状态、已加载主题与守护进程
node install.mjs inject     # 手动立即触发一次注入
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
- **canvas 纹理绘制** — 输入框弧顶与角落纹理按实际宽度重绘，任意窗口尺寸不变形
- **偏好持久化** — 通过守护进程的本地接口存取，规避 Antigravity 动态端口导致的 `localStorage` 隔离
- **网页开孔感知** — 检测到浏览器内容时自动隐藏所有悬浮图层
- **后台休眠** — 窗口不可见时暂停所有动画与轮询

---

## 许可

MIT
