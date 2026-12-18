/**
 * Antigravity Theme Kit · 通用运行时引擎 (core/runtime.js · v1.1.1)
 *
 * 职责：
 *   1. 管理多套可插拔主题（themes/<id>/theme.json + 可选 extras.css / extras.js）
 *   2. 根据激活主题动态生成语义变量样式表，兼容所有 Antigravity 2.34–2.38+ 原生变量
 *   3. 提供 9 项细粒度功能开关（侧边栏律动条、会话窗口律动条、黑胶图标、播放器按钮、
 *      律动统计、实时速度胶囊、官方额度条/额度信息、完成提示音、右下角胶囊）
 *   4. 管理主题专属 extras.js 的 mount / dispose 生命周期隔离，切换主题零残留
 */
;(() => {
  if (typeof window.__ATK_DISPOSE__ === 'function') {
    try { window.__ATK_DISPOSE__(); } catch {}
  }

  const BUNDLE = window.__ATK_BUNDLE__;
  const KIT_VERSION = String((BUNDLE && BUNDLE.version) || '1.1.1');
  const atkApiHeaders = (extra = {}) => (BUNDLE && BUNDLE.apiToken ? { ...extra, 'X-ATK-Token': BUNDLE.apiToken } : extra);
  if (!BUNDLE || !Array.isArray(BUNDLE.themes)) return;

  const IS_TOP_WINDOW = window.top === window;
  const IS_SWARM_FRAME = !!(
    window.location &&
    ((window.location.protocol === 'plugin:' && /^swarm--/i.test(window.location.hostname || '')) ||
      /^plugin:\/\/swarm--/i.test(String(window.location.href || '')))
  );
  if (!IS_TOP_WINDOW && !IS_SWARM_FRAME) return;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const LS_STATE_KEY = 'atk_theme_state_v1';
  const LS_SETTINGS_KEY = 'atk_feature_settings_v1';

  const PALETTE_ICON_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><linearGradient id="atk_gp_bg" x1="4" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#F7DFB8"/><stop offset="55%" stop-color="#E4B87E"/><stop offset="100%" stop-color="#C68E4D"/></linearGradient><linearGradient id="atk_gp_hi" x1="5" y1="4" x2="18" y2="14" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.72"/><stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient></defs><path d="M12 3 C6.7 3 2.8 6.9 2.8 12 C2.8 17 6.8 20.8 11.7 20.8 C13.5 20.8 14.7 19.6 14.7 18.1 C14.7 17.3 14.3 16.7 14.3 16.1 C14.3 15.3 15 14.7 15.9 14.7 H17.7 C20.1 14.7 21.2 12.9 21.2 10.8 C21.2 6.4 17.1 3 12 3 Z" fill="url(#atk_gp_bg)" stroke="#A9743A" stroke-width="0.9"/><path d="M12 3.8 C7.3 3.8 3.7 7.2 3.7 11.8 C3.7 13.8 4.4 15.6 5.6 17 C4.9 14.9 5.2 11.8 7.5 9.2 C10.3 6.1 15.1 5.1 19.2 6.8 C17.6 4.9 15 3.8 12 3.8 Z" fill="url(#atk_gp_hi)"/><circle cx="7.7" cy="10.4" r="1.65" fill="#EC4141"/><circle cx="7.2" cy="9.9" r="0.5" fill="#FFFFFF" opacity="0.75"/><circle cx="11.3" cy="7.5" r="1.65" fill="#F59E0B"/><circle cx="10.8" cy="7.0" r="0.5" fill="#FFFFFF" opacity="0.75"/><circle cx="15.3" cy="8.3" r="1.65" fill="#22A06B"/><circle cx="14.8" cy="7.8" r="0.5" fill="#FFFFFF" opacity="0.75"/><circle cx="17.2" cy="11.6" r="1.5" fill="#6D5BD0"/><circle cx="16.7" cy="11.1" r="0.45" fill="#FFFFFF" opacity="0.75"/><circle cx="10.2" cy="16.2" r="1.35" fill="#FFFFFF" fill-opacity="0.72" stroke="#B27D42" stroke-width="0.7"/></svg>';
  const STATS_ICON_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect x="2.8" y="3.5" width="18.4" height="17" rx="4.2" fill="color-mix(in srgb, var(--atk-accent, var(--primary, #3B82F6)) 14%, transparent)" stroke="var(--atk-accent, var(--primary, #3B82F6))" stroke-opacity="0.72" stroke-width="1.15"/><path d="M5.5 4.4 H18.5" stroke="#FFFFFF" stroke-opacity="0.7" stroke-width="0.8" stroke-linecap="round"/><rect x="6" y="13" width="2.8" height="5.2" rx="1.1" fill="color-mix(in srgb, var(--atk-accent, var(--primary, #3B82F6)) 52%, #FFFFFF)"/><rect x="10.6" y="10" width="2.8" height="8.2" rx="1.1" fill="var(--atk-accent, var(--primary, #3B82F6))"/><rect x="15.2" y="7.2" width="2.8" height="11" rx="1.1" fill="var(--atk-accent-deep, var(--atk-accent, #1D4ED8))"/><path d="M6.6 10.6 L11.4 8.0 L17.2 5.7" stroke="var(--atk-gold, #F59E0B)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="17.2" cy="5.7" r="1.25" fill="#FDE68A" stroke="var(--atk-gold, #D97706)" stroke-width="0.65"/></svg>';

  // 原生反重力主题元信息（保留宿主原生浅/暗底色，提供反重力星环图标与星蓝强调色）
  const ATK_NATIVE_THEME_META = {
    id: 'native',
    name: '原生反重力',
    description: '纯净原生白/暗黑底色 + 反重力星环图标与失重星环星芒飘浮特效',
    iconMotion: 'sway',
    light: {
      bg0: '#FFFFFF', bg1: '#F8FAFC', bg2: '#F1F5F9', bg3: '#E8EEF5', bg4: '#DDE6F0',
      sidebar: '#F8FAFC', sidebarActive: '#E8F0FE', card: '#FFFFFF', popover: '#FFFFFF',
      bubble: '#EFF6FF', bubbleHi: '#E8F0FE',
      composerBg: '#FFFFFF', composerBorder: 'rgba(26, 115, 232, 0.18)',
      composerBezel: 'rgba(26, 115, 232, 0.04)', composerBezelEdge: 'rgba(26, 115, 232, 0.09)', composerHighlight: 'rgba(255, 255, 255, 0.92)',
      border1: '#E2E8F0', border2: '#CBD5E1', border3: '#94A3B8', border4: '#64748B',
      text1: '#0F172A', text2: '#334155', text3: '#475569', text4: '#64748B', text5: '#94A3B8',
      accent: '#1A73E8', accentFg: '#FFFFFF', accentDeep: '#1557B0', accentHover: '#1765CC', accentLink: '#1A73E8',
      accentSoft: 'rgba(26, 115, 232, 0.10)', accentSoftAlpha: 'rgba(26, 115, 232, 0.14)',
      scrollbar: 'rgba(26, 115, 232, 0.28)', codeInline: '#F1F5F9', codeBlock: '#F8FAFC', codeBanner: '#F1F5F9',
      gold: '#D97706', chartCache: '#1A73E8', chartUncached: '#3B82F6', chartOutput: '#0D9488',
      hm0: '#F1F5F9', hm1: '#DBEAFE', hm2: '#BFDBFE', hm3: '#93C5FD', hm4: '#60A5FA', hm5: '#3B82F6', hm6: '#1A73E8', hm7: '#1557B0'
    },
    dark: {
      bg0: '#0F131C', bg1: '#151A26', bg2: '#1C2333', bg3: '#242D40', bg4: '#2D374E',
      sidebar: '#121621', sidebarActive: '#1E273B', card: '#161C29', popover: '#1B2232',
      bubble: '#1A2438', bubbleHi: '#22304C',
      composerBg: '#181E2C', composerBorder: 'rgba(138, 180, 248, 0.24)',
      composerBezel: 'rgba(76, 139, 245, 0.06)', composerBezelEdge: 'rgba(138, 180, 248, 0.10)', composerHighlight: 'rgba(255, 255, 255, 0.05)',
      border1: '#232B3D', border2: '#2E3850', border3: '#3E4B68', border4: '#526284',
      text1: '#F1F5F9', text2: '#CBD5E1', text3: '#94A3B8', text4: '#7C8BA1', text5: '#64748B',
      accent: '#2F6CE0', accentFg: '#FFFFFF', accentDeep: '#2563EB', accentHover: '#2459C7', accentLink: '#8AB4F8',
      accentSoft: 'rgba(76, 139, 245, 0.18)', accentSoftAlpha: 'rgba(76, 139, 245, 0.22)',
      scrollbar: 'rgba(138, 180, 248, 0.34)', codeInline: '#1E2638', codeBlock: '#131824', codeBanner: '#1A2130',
      gold: '#F5B841', chartCache: '#4C8BF5', chartUncached: '#60A5FA', chartOutput: '#2DD4BF',
      hm0: '#1A2130', hm1: '#1D2944', hm2: '#23365E', hm3: '#2B457E', hm4: '#3557A4', hm5: '#3B78E7', hm6: '#4C8BF5', hm7: '#8AB4F8'
    },
    iconSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true"><defs><linearGradient id="ag_core" x1="6" y1="5" x2="18" y2="19" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#93C5FD"/><stop offset="48%" stop-color="#3B82F6"/><stop offset="100%" stop-color="#1D4ED8"/></linearGradient><linearGradient id="ag_ring" x1="3" y1="15" x2="21" y2="9" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#60A5FA"/><stop offset="50%" stop-color="#A5B4FC"/><stop offset="100%" stop-color="#38BDF8"/></linearGradient></defs><ellipse cx="12" cy="12.4" rx="9.4" ry="3.7" transform="rotate(-22 12 12.4)" stroke="url(#ag_ring)" stroke-width="1.5" stroke-opacity="0.9"/><circle cx="12" cy="12" r="5.3" fill="url(#ag_core)" stroke="#1E40AF" stroke-opacity="0.32" stroke-width="0.65"/><path d="M9.6 9.3 C10.6 8.3 12.3 8.0 13.8 8.6" stroke="#FFFFFF" stroke-opacity="0.72" stroke-width="1.05" stroke-linecap="round"/><path d="M4.2 14.9 C7.2 16.0 13.8 14.3 19.6 10.1" stroke="url(#ag_ring)" stroke-width="1.6" stroke-linecap="round"/><circle cx="18.6" cy="6.2" r="1.25" fill="#7DD3FC"/><circle cx="6.0" cy="6.8" r="0.85" fill="#93C5FD"/></svg>',
    workspaceIconOpenSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><defs><linearGradient id="ag_fo_b" x1="3" y1="4" x2="21" y2="19" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#1D4ED8"/><stop offset="100%" stop-color="#1E3A8A"/></linearGradient><linearGradient id="ag_fo_f" x1="3" y1="9" x2="20" y2="21" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#60A5FA"/><stop offset="52%" stop-color="#3B82F6"/><stop offset="100%" stop-color="#1D4ED8"/></linearGradient></defs><path d="M2.6 6.4 A2.2 2.2 0 0 1 4.8 4.2 H9.2 C9.8 4.2 10.4 4.5 10.8 5 L11.8 6.2 H19.2 A2.2 2.2 0 0 1 21.4 8.4 V17.8 A2 2 0 0 1 19.4 19.8 H4.6 A2 2 0 0 1 2.6 17.8 Z" fill="url(#ag_fo_b)"/><rect x="4.6" y="7.1" width="14.8" height="6.8" rx="1.5" fill="#F8FAFF" stroke="#BFDBFE" stroke-width="0.6"/><path d="M6.6 9.2 H14.8 M6.6 11.1 H12.2" stroke="#3B82F6" stroke-width="0.9" stroke-linecap="round" opacity="0.68"/><path d="M2.0 10.6 C2.0 9.8 2.6 9.3 3.4 9.3 H20.6 C21.4 9.3 22.0 9.9 21.9 10.7 L20.4 18.7 A2 2 0 0 1 18.4 20.3 H5.6 A2 2 0 0 1 3.6 18.7 Z" fill="url(#ag_fo_f)"/><path d="M3.6 10.0 H20.4" stroke="#DBEAFE" stroke-width="0.85" stroke-linecap="round" opacity="0.85"/><circle cx="15.8" cy="15.1" r="3.6" fill="#FFFFFF" fill-opacity="0.95" stroke="#60A5FA" stroke-width="0.6"/><ellipse cx="15.8" cy="15.2" rx="2.7" ry="1.05" transform="rotate(-22 15.8 15.2)" stroke="#38BDF8" stroke-width="0.75"/><circle cx="15.8" cy="15.1" r="1.45" fill="#2563EB"/></svg>',
    workspaceIconClosedSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><defs><linearGradient id="ag_fc_b" x1="3" y1="5" x2="21" y2="20" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#1D4ED8"/><stop offset="100%" stop-color="#1E3A8A"/></linearGradient><linearGradient id="ag_fc_f" x1="3" y1="8" x2="21" y2="20" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#60A5FA"/><stop offset="52%" stop-color="#3B82F6"/><stop offset="100%" stop-color="#1D4ED8"/></linearGradient></defs><path d="M3 7.2 A2.2 2.2 0 0 1 5.2 5 H9.4 C10 5 10.6 5.3 11 5.8 L12 7 H18.8 A2.2 2.2 0 0 1 21 9.2 V17.8 A2.2 2.2 0 0 1 18.8 20 H5.2 A2.2 2.2 0 0 1 3 17.8 Z" fill="url(#ag_fc_b)"/><rect x="3" y="8.2" width="18" height="11.8" rx="2.2" fill="url(#ag_fc_f)"/><path d="M4.6 9.0 H19.4" stroke="#DBEAFE" stroke-width="0.85" stroke-linecap="round" opacity="0.8"/><circle cx="15.6" cy="14.6" r="3.6" fill="#FFFFFF" fill-opacity="0.95" stroke="#60A5FA" stroke-width="0.6"/><ellipse cx="15.6" cy="14.7" rx="2.7" ry="1.05" transform="rotate(-22 15.6 14.7)" stroke="#38BDF8" stroke-width="0.75"/><circle cx="15.6" cy="14.6" r="1.45" fill="#2563EB"/></svg>',
    runningIconSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="14" height="14" fill="none"><defs><linearGradient id="ag_r_bg" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#EFF6FF"/><stop offset="100%" stop-color="#DBEAFE"/></linearGradient><linearGradient id="ag_r_ring" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#38BDF8"/><stop offset="50%" stop-color="#3B82F6"/><stop offset="100%" stop-color="#1D4ED8"/></linearGradient></defs><circle cx="12" cy="12" r="9.5" fill="url(#ag_r_bg)" stroke="url(#ag_r_ring)" stroke-width="1.45"/><circle cx="12" cy="12" r="6.6" stroke="#3B82F6" stroke-opacity="0.35" stroke-width="1" stroke-dasharray="5.5 3.2" stroke-linecap="round"/><ellipse cx="12" cy="12" rx="5.2" ry="2.0" transform="rotate(-22 12 12)" stroke="#38BDF8" stroke-width="1.15"/><circle cx="12" cy="12" r="2.7" fill="url(#ag_r_ring)"/><circle cx="11.1" cy="11.1" r="0.65" fill="#FFFFFF" opacity="0.85"/></svg>',
  };

  const DEFAULT_SETTINGS = {
    eqDock: true,            // 会话窗口活动舞台
    stageActors: true,       // 舞台角色巡游（eqDock 子项）
    stageWeather: true,      // 舞台天气与氛围（eqDock 子项）
    composerDecor: true,     // 输入框边角氛围纹理（贴弧顶沿 + 边角微纹，开启时覆盖官方节日雪地/结霜）
    composerTopArt: true,    // 输入框顶部贴沿装饰（composerDecor 子项）
    composerCornerArt: true, // 输入框边角微纹装饰（composerDecor 子项）
    sidebarEq: true,         // 侧边栏运行中律动条
    sidebarEqAnim: true,     // 侧边栏运行态旋转动效（sidebarEq 子项）
    workspaceVinyl: true,    // 侧边栏黑胶/唱片袋图标
    playStopBtn: true,       // 发送/停止键播放器样式
    playBtnStyle: 'arrow',   // 发送/停止键样式：'arrow'(↑/■) | 'plane'(✈/■) | 'vinyl'(▶/■)
    playBtnPulse: true,      // 发送/停止键完成扩散脉冲（playStopBtn 子项）
    ambientFx: true,         // 全屏主题氛围飘落特效
    ambientDensity: 2.5,     // 粒子密度倍率：0.5 ~ 5.0（步进 0.5）
    ambientScale: 2.5,       // 粒子大小倍率：0.5 ~ 5.0（步进 0.5）
    ambientSpeed: 1.0,       // 飘落速度倍率：0.0 ~ 5.0（步进 0.5，0=静止悬浮）
    ambientOpacity: 0.6,     // 粒子颜色深度：0.1 ~ 1.0（步进 0.1，10%~100%）
    rhythmStats: true,       // 律动统计入口与看板
    liveMetricsPill: true,   // 对话框下方实时遥测胶囊
    mergeContextRing: true,  // 融合官方上下文圆环（开=用胶囊并隐藏官方，关=隐藏胶囊圆环用官方）
    capsuleQuotaInfo: true,  // 悬浮卡片 Token 下方显示模型额度信息栏
    officialQuota: true,     // 官方额度条与额度信息
    holidayAutoYield: true,  // 兼容官方节日特效（检测到官方节日特效时自动避让本插件飘落层）
    completionSound: false,  // 生成完成双音提示音
    lowSpecMode: false,      // 低配流畅模式（降帧减粒子、关闭毛玻璃与装饰脉冲）
    autoRelaunchOnUpgrade: true, // 反重力升级后无 CDP 时自动带参重启恢复主题
    nativeChinese: true,     // 零闪屏实时启用 Antigravity 2.41+ 官方内置 zh-CN.json 中文界面（免改 app.asar、免重载）
    ambientTheme: 'follow',  // 独立氛围粒子槽位：'follow' | 'none' | 'native' | themeId
    stageDecorTheme: 'follow', // 独立舞台与输入框装饰槽位：'follow' | 'none' | 'native' | themeId
    iconTheme: 'follow',     // 独立图标槽位：'follow' | 'none' | 'native' | themeId
    paletteDepth: 1.0,       // 配色深浅：0.2 ~ 1.5（步进 0.1，20%~150%）
    contrast: 'default',     // 强调对比度：'default' | 'strong'
  };

  const FX_TOP_KEYS = ['ambientFx', 'eqDock', 'composerDecor', 'sidebarEq', 'workspaceVinyl', 'playStopBtn'];
  const PLAY_BTN_STYLES = [
    { key: 'arrow', label: '↑ / ■' },
    { key: 'plane', label: '✈ / ■' },
    { key: 'vinyl', label: '▶ / ■' },
  ];
  const SLIDER_SPECS = [
    { key: 'ambientDensity', label: '粒子密度', min: 0.5, max: 5.0, step: 0.5, def: 2.5, fmt: (v) => `${v.toFixed(1)}×` },
    { key: 'ambientScale',   label: '粒子大小', min: 0.5, max: 5.0, step: 0.5, def: 2.5, fmt: (v) => `${v.toFixed(1)}×` },
    { key: 'ambientSpeed',   label: '飘落速度', min: 0.0, max: 5.0, step: 0.5, def: 1.0, fmt: (v) => `${v.toFixed(1)}×` },
    { key: 'ambientOpacity', label: '颜色深度', min: 0.1, max: 1.0, step: 0.1, def: 0.6, fmt: (v) => `${Math.round(v * 100)}%` },
  ];
  const SUB_FEATURE_MAP = {
    eqDock: [
      { key: 'stageActors', label: '舞台角色巡游', attr: 'data-atk-stage-actors' },
      { key: 'stageWeather', label: '舞台天气与氛围', attr: 'data-atk-stage-weather' },
    ],
    composerDecor: [
      { key: 'composerTopArt', label: '顶部贴沿装饰', attr: 'data-atk-composer-top-art' },
      { key: 'composerCornerArt', label: '边角微纹装饰', attr: 'data-atk-composer-corner-art' },
    ],
    sidebarEq: [
      { key: 'sidebarEqAnim', label: '运行态旋转动效', attr: 'data-atk-sidebar-eq-anim' },
    ],
    playStopBtn: [
      { key: 'playBtnStyle', label: '图标样式', type: 'style' },
      { key: 'playBtnPulse', label: '完成扩散脉冲', attr: 'data-atk-play-btn-pulse' },
    ],
  };

  const clampStep = (val, min, max, step, def) => {
    if (val === null || val === undefined || val === '' || typeof val === 'boolean') return def;
    const n = Number(val);
    if (!Number.isFinite(n)) return def;
    const clamped = Math.max(min, Math.min(max, n));
    return Number((Math.round(clamped / step) * step).toFixed(2));
  };

  const sanitizeBool = (val, def) => {
    if (typeof val === 'boolean') return val;
    if (val === 1 || val === 'true') return true;
    if (val === 0 || val === 'false') return false;
    return def;
  };

  const sanitizeSettings = (raw) => {
    const merged = (raw && typeof raw === 'object') ? { ...DEFAULT_SETTINGS, ...raw } : { ...DEFAULT_SETTINGS };
    const out = { ...DEFAULT_SETTINGS };
    for (const k of Object.keys(DEFAULT_SETTINGS)) {
      if (k === 'playBtnStyle') {
        out[k] = (merged[k] === 'plane' || merged[k] === 'vinyl') ? merged[k] : 'arrow';
      } else if (k === 'ambientDensity') {
        out[k] = clampStep(merged[k], 0.5, 5.0, 0.5, DEFAULT_SETTINGS.ambientDensity);
      } else if (k === 'ambientScale') {
        out[k] = clampStep(merged[k], 0.5, 5.0, 0.5, DEFAULT_SETTINGS.ambientScale);
      } else if (k === 'ambientSpeed') {
        out[k] = clampStep(merged[k], 0.0, 5.0, 0.5, DEFAULT_SETTINGS.ambientSpeed);
      } else if (k === 'ambientOpacity') {
        out[k] = clampStep(merged[k], 0.1, 1.0, 0.1, DEFAULT_SETTINGS.ambientOpacity);
      } else if (k === 'paletteDepth') {
        out[k] = clampStep(merged[k], 0.2, 1.5, 0.1, DEFAULT_SETTINGS.paletteDepth);
      } else if (k === 'contrast') {
        out[k] = merged[k] === 'strong' ? 'strong' : 'default';
      } else if (k === 'ambientTheme' || k === 'stageDecorTheme' || k === 'iconTheme') {
        const rawSlot = typeof merged[k] === 'string' ? merged[k].trim() : '';
        out[k] = (rawSlot && rawSlot !== 'none') ? rawSlot : 'follow';
      } else {
        out[k] = sanitizeBool(merged[k], DEFAULT_SETTINGS[k]);
      }
    }
    return out;
  };

  const FEATURE_META = [
    // 一、核心视觉动效
    { key: 'ambientFx', group: 'fx', label: '全屏氛围飘落动效', attr: 'data-atk-ambient-fx' },
    { key: 'eqDock', group: 'fx', label: '会话窗口活动动效', attr: 'data-atk-eq-dock' },
    { key: 'composerDecor', group: 'fx', label: '输入框边角纹理', attr: 'data-atk-composer-decor' },
    { key: 'sidebarEq', group: 'fx', label: '侧边栏活动会话动效', attr: 'data-atk-sidebar-eq' },
    { key: 'workspaceVinyl', group: 'fx', label: '侧边栏会话图标', attr: 'data-atk-ws-vinyl' },
    { key: 'playStopBtn', group: 'fx', label: '开始/暂停图标', attr: 'data-atk-play-btn' },
    // 二、信息展示
    { key: 'liveMetricsPill', group: 'info', label: '底部实时遥测', attr: 'data-atk-live-pill' },
    { key: 'rhythmStats', group: 'info', label: '用量统计看板', attr: 'data-atk-rhythm-stats' },
    { key: 'capsuleQuotaInfo', group: 'info', label: '悬浮卡片模型额度', attr: 'data-atk-capsule-quota' },
    { key: 'officialQuota', group: 'info', label: '官方额度条', attr: 'data-atk-official-quota' },
    // 三、兼容与声音
    { key: 'mergeContextRing', group: 'compat', label: '融合官方上下文圆环', attr: 'data-atk-merge-ctx-ring' },
    { key: 'holidayAutoYield', group: 'compat', label: '节日特效自动避让', attr: 'data-atk-holiday-yield' },
    { key: 'completionSound', group: 'compat', label: '生成完成提示音', attr: 'data-atk-sound' },
    { key: 'lowSpecMode', group: 'compat', label: '低配流畅模式（降帧省电）', attr: 'data-atk-low-spec' },
    { key: 'autoRelaunchOnUpgrade', group: 'compat', label: '升级后自动带参重启（防主题丢失）', attr: 'data-atk-auto-relaunch' },
    { key: 'nativeChinese', group: 'compat', label: '官方内置中文汉化（2.41+ 零闪屏）', attr: 'data-atk-native-zh' },
  ];

  let disposed = false;
  let statsDays = 30;
  let lastStatsPayload = null;
  let liveTimerId = 0;
  let lastCurtainHex = '';
  let activeExtrasId = null;
  let activeExtrasDispose = null;
  const extrasRegistry = window.__ATK_EXTRAS_REGISTRY__ || (window.__ATK_EXTRAS_REGISTRY__ = {});
  const boundListeners = [];

  const lsGet = (k) => {
    try { return Storage.prototype.getItem.call(localStorage, k); } catch { return null; }
  };
  const lsSet = (k, v) => {
    try { Storage.prototype.setItem.call(localStorage, k, v); } catch {}
  };

  const LEGACY_THEME_ID_MAP = {
    'netease-red': 'crimson-vinyl',
    'meadow-soft': 'willow-rain',
    'celadon-ink': 'willow-rain',
    'spring-blossom': 'violet-bloom',
    'summer-rain': 'willow-rain',
    'autumn-maple': 'autumn-grove',
    'winter-snow': 'snow-sled',
  };

  const normalizeState = (raw) => {
    const defaultId = BUNDLE.themes[0]?.id || 'crimson-vinyl';
    if (!raw || typeof raw !== 'object') return { themeId: defaultId, mode: 'light' };
    if (raw.mode === 'off') return { themeId: 'native', mode: 'auto' };
    const rawId = typeof raw.themeId === 'string' ? raw.themeId.trim() : '';
    const themeId = rawId ? (LEGACY_THEME_ID_MAP[rawId] || rawId) : defaultId;
    const mode = ['light', 'dark', 'auto'].includes(raw.mode) ? raw.mode : 'light';
    return { themeId, mode };
  };

  let _cachedState = null;
  let _cachedStateRaw = null;
  let _cachedSettings = null;
  let _cachedSettingsRaw = null;

  const readState = () => {
    try {
      const raw = lsGet(LS_STATE_KEY) || '';
      if (_cachedState && raw === _cachedStateRaw) return _cachedState;
      _cachedStateRaw = raw;
      if (raw) {
        _cachedState = normalizeState(JSON.parse(raw));
        return _cachedState;
      }
    } catch {}
    _cachedState = normalizeState(null);
    return _cachedState;
  };

  const LS_PREFS_META_KEY = 'atk_prefs_meta_v1';
  const hookedToggleGroups = new WeakSet();
  const composerOfficialTagSig = new WeakMap();
  let userMutatedState = false;
  let userMutatedSettings = false;
  let prefsPushTimer = 0;

  const readPrefsMeta = () => {
    try {
      const raw = lsGet(LS_PREFS_META_KEY);
      if (raw) {
        const m = JSON.parse(raw);
        if (m && typeof m === 'object') {
          return {
            stateUpdatedAt: Number(m.stateUpdatedAt) || 0,
            settingsUpdatedAt: Number(m.settingsUpdatedAt) || 0,
          };
        }
      }
    } catch {}
    return { stateUpdatedAt: 0, settingsUpdatedAt: 0 };
  };

  const writePrefsMeta = (patch) => {
    const next = { ...readPrefsMeta(), ...patch };
    lsSet(LS_PREFS_META_KEY, JSON.stringify(next));
    return next;
  };

  let prefsDirty = false;
  let prefsDirtyGen = 0;

  const flushPrefsToDaemonNow = (keepalive = false) => {
    if (prefsPushTimer) {
      clearTimeout(prefsPushTimer);
      prefsPushTimer = 0;
    }
    if (!BUNDLE.prefsUrl) return;
    const gen = prefsDirtyGen;
    const meta = readPrefsMeta();
    try {
      fetch(BUNDLE.prefsUrl, {
        method: 'POST',
        keepalive: Boolean(keepalive),
        headers: atkApiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          state: readState(),
          settings: readSettings(),
          stateUpdatedAt: meta.stateUpdatedAt,
          settingsUpdatedAt: meta.settingsUpdatedAt,
        }),
      }).then((res) => {
        if (res && res.ok && prefsDirtyGen === gen) prefsDirty = false;
      }).catch(() => {});
    } catch {}
  };

  const pushPrefsToDaemon = () => {
    if (!BUNDLE.prefsUrl) return;
    prefsDirty = true;
    prefsDirtyGen += 1;
    if (prefsPushTimer) clearTimeout(prefsPushTimer);
    prefsPushTimer = setTimeout(() => {
      prefsPushTimer = 0;
      flushPrefsToDaemonNow(false);
    }, 80);
  };

  const writeState = (next, fromHydrate = false, updatedAt = 0) => {
    _cachedState = normalizeState(next);
    const raw = JSON.stringify(_cachedState);
    _cachedStateRaw = raw;
    lsSet(LS_STATE_KEY, raw);
    const ts = updatedAt || Date.now();
    writePrefsMeta({ stateUpdatedAt: ts });
    if (!fromHydrate) {
      userMutatedState = true;
      pushPrefsToDaemon();
    }
  };

  const readSettings = () => {
    try {
      const raw = lsGet(LS_SETTINGS_KEY) || '';
      if (_cachedSettings && raw === _cachedSettingsRaw) return _cachedSettings;
      _cachedSettingsRaw = raw;
      if (raw) {
        const p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          _cachedSettings = sanitizeSettings(p);
          return _cachedSettings;
        }
      }
    } catch {}
    _cachedSettings = sanitizeSettings(null);
    return _cachedSettings;
  };

  // 零闪屏官方内置中文实时译者：直接读取当前 Antigravity 自身提供的 /i18n/en.json 与 /i18n/zh-CN.json，
  // 在不触发任何 Page.reload() 的前提下原地替换 UI 文本与占位符，完全免闪屏、免手动点击、React 安全且支持随时无损还原英文。
  let liveI18nDictPromise = null;
  let liveI18nDict = null;
  let liveI18nEnabled = false;
  let liveI18nObs = null;
  let liveI18nTimer = 0;
  const liveI18nPending = new Set();
  const liveI18nOrigText = new WeakMap();
  const liveI18nOrigAttr = new WeakMap();
  const liveI18nTouchedTexts = new Set();
  const liveI18nTouchedEls = new Set();
  const I18N_SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'PRE', 'CODE', 'TEXTAREA', 'INPUT', 'CANVAS']);
  const I18N_ATTRS = ['placeholder', 'title', 'aria-label'];

  const resolveOfficialI18nUrls = () => {
    let basePrefix = '';
    let versionParam = '';
    try {
      const scripts = document.scripts || [];
      for (let i = scripts.length - 1; i >= 0; i--) {
        const src = scripts[i].getAttribute('src') || '';
        if (!src.includes('/main.js')) continue;
        const u = new URL(src, window.location.href);
        if (!u.pathname.endsWith('/main.js')) continue;
        const prefix = u.pathname.slice(0, -8);
        basePrefix = u.origin === window.location.origin ? prefix : `${u.origin}${prefix}`;
        versionParam = u.searchParams.get('v') || '';
        break;
      }
    } catch {}
    const q = versionParam ? `?v=${encodeURIComponent(versionParam)}` : '';
    return {
      enUrl: `${basePrefix}/i18n/en.json${q}`,
      zhUrl: `${basePrefix}/i18n/zh-CN.json${q}`,
    };
  };

  const loadOfficialI18nDict = () => {
    if (liveI18nDict) return Promise.resolve(liveI18nDict);
    if (liveI18nDictPromise) return liveI18nDictPromise;
    if (typeof window.fetch !== 'function') return Promise.resolve(null);
    const { enUrl, zhUrl } = resolveOfficialI18nUrls();
    liveI18nDictPromise = Promise.all([
      window.fetch(enUrl, { credentials: 'same-origin' }).then((r) => (r && r.ok ? r.json() : null)).catch(() => null),
      window.fetch(zhUrl, { credentials: 'same-origin' }).then((r) => (r && r.ok ? r.json() : null)).catch(() => null),
    ]).then(([enJson, zhJson]) => {
      if (!enJson || !zhJson || typeof enJson !== 'object' || typeof zhJson !== 'object') {
        liveI18nDictPromise = null;
        return null;
      }
      const exact = new Map();
      for (const [k, ev] of Object.entries(enJson)) {
        const en = ev && typeof ev.message === 'string' ? ev.message.trim() : '';
        const zv = zhJson[k];
        const zh = zv && typeof zv.message === 'string' ? zv.message.trim() : '';
        if (!en || !zh || en === zh) continue;
        if (/\$[A-Z0-9_]+\$/.test(en)) continue;
        if (!exact.has(en)) exact.set(en, zh);
      }
      liveI18nDict = exact.size > 0 ? exact : null;
      return liveI18nDict;
    }).catch(() => {
      liveI18nDictPromise = null;
      return null;
    });
    return liveI18nDictPromise;
  };

  const I18N_SKIP_ANCESTOR_SEL = '[data-atk-owned="1"], [data-ag-no-i18n="1"], [contenteditable="true"], pre, code, svg, .prose, .markdown-body, [data-message-content]';

  const isI18nSkippedElement = (el) => {
    if (!el || el.nodeType !== 1) return true;
    if (I18N_SKIP_TAGS.has(el.tagName)) return true;
    if (el.closest && el.closest(I18N_SKIP_ANCESTOR_SEL)) {
      return true;
    }
    return false;
  };

  const translateTextNode = (node, dict) => {
    if (!node || node.nodeType !== 3) return;
    const parent = node.parentElement;
    if (!parent || isI18nSkippedElement(parent)) return;
    const raw = node.nodeValue || '';
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 180) return;
    const zh = dict.get(trimmed);
    if (!zh || zh === trimmed) return;
    // 每次命中新英文原文时刷新原始备份，防止 React 复用同一 Text 节点后关闭汉化还原出旧文案
    liveI18nOrigText.set(node, raw);
    liveI18nTouchedTexts.add(node);
    const nextVal = raw.replace(trimmed, () => zh);
    if (node.nodeValue !== nextVal) node.nodeValue = nextVal;
  };

  const translateElementAttrs = (el, dict) => {
    if (!el || el.nodeType !== 1) return;
    if (el.closest && el.closest('[data-atk-owned="1"], [data-ag-no-i18n="1"], pre, code, svg, .prose, .markdown-body, [data-message-content]')) return;
    for (const attr of I18N_ATTRS) {
      if (!el.hasAttribute(attr)) continue;
      const val = el.getAttribute(attr) || '';
      const trimmed = val.trim();
      if (!trimmed || trimmed.length > 180) continue;
      const zh = dict.get(trimmed);
      if (!zh || zh === trimmed) continue;
      let rec = liveI18nOrigAttr.get(el);
      if (!rec) {
        rec = {};
        liveI18nOrigAttr.set(el, rec);
        liveI18nTouchedEls.add(el);
      }
      rec[attr] = val;
      const nextVal = val.replace(trimmed, () => zh);
      if (val !== nextVal) el.setAttribute(attr, nextVal);
    }
  };

  const translateSubtree = (root, dict) => {
    if (!root || !dict) return;
    if (root.nodeType === 3) {
      translateTextNode(root, dict);
      return;
    }
    if (root.nodeType !== 1) return;
    if (root.closest && root.closest('[data-atk-owned="1"], [data-ag-no-i18n="1"], pre, code, svg, .prose, .markdown-body, [data-message-content]')) return;
    translateElementAttrs(root, dict);
    if (root.querySelectorAll) {
      root.querySelectorAll('[placeholder], [title], [aria-label]').forEach((el) => translateElementAttrs(el, dict));
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let cur = walker.nextNode();
    while (cur) {
      translateTextNode(cur, dict);
      cur = walker.nextNode();
    }
  };

  const pruneDetachedI18nNodes = () => {
    if (liveI18nTouchedTexts.size > 400) {
      for (const n of liveI18nTouchedTexts) {
        if (!n.isConnected) {
          liveI18nTouchedTexts.delete(n);
          liveI18nOrigText.delete(n);
        }
      }
    }
    if (liveI18nTouchedEls.size > 400) {
      for (const el of liveI18nTouchedEls) {
        if (!el.isConnected) {
          liveI18nTouchedEls.delete(el);
          liveI18nOrigAttr.delete(el);
        }
      }
    }
  };

  const flushLiveI18nQueue = () => {
    liveI18nTimer = 0;
    if (!liveI18nEnabled || !liveI18nDict || disposed) {
      liveI18nPending.clear();
      return;
    }
    const batch = Array.from(liveI18nPending);
    liveI18nPending.clear();
    for (const n of batch) {
      if (n && n.isConnected) translateSubtree(n, liveI18nDict);
    }
    pruneDetachedI18nNodes();
  };

  const scheduleLiveI18nNode = (node) => {
    if (!liveI18nEnabled || !liveI18nDict || !node) return;
    liveI18nPending.add(node);
    if (!liveI18nTimer) {
      liveI18nTimer = setTimeout(flushLiveI18nQueue, 36);
    }
  };

  const stopLiveI18n = (restoreEnglish = true) => {
    liveI18nEnabled = false;
    if (liveI18nTimer) { clearTimeout(liveI18nTimer); liveI18nTimer = 0; }
    liveI18nPending.clear();
    if (liveI18nObs) {
      try { liveI18nObs.disconnect(); } catch {}
      liveI18nObs = null;
    }
    if (restoreEnglish) {
      for (const node of liveI18nTouchedTexts) {
        const orig = liveI18nOrigText.get(node);
        if (orig !== undefined && node.isConnected && node.nodeValue !== orig) {
          try { node.nodeValue = orig; } catch {}
        }
        liveI18nOrigText.delete(node);
      }
      liveI18nTouchedTexts.clear();
      for (const el of liveI18nTouchedEls) {
        const rec = liveI18nOrigAttr.get(el);
        if (rec && el.isConnected) {
          for (const [attr, orig] of Object.entries(rec)) {
            try { el.setAttribute(attr, orig); } catch {}
          }
        }
        liveI18nOrigAttr.delete(el);
      }
      liveI18nTouchedEls.clear();
    }
  };

  const startLiveI18n = () => {
    if (disposed) return;
    if (liveI18nEnabled && liveI18nObs && liveI18nDict) return;
    liveI18nEnabled = true;
    loadOfficialI18nDict().then((dict) => {
      if (!dict || !liveI18nEnabled || disposed) return;
      if (document.body) translateSubtree(document.body, dict);
      if (!liveI18nObs && document.body) {
        liveI18nObs = new MutationObserver((muts) => {
          if (!liveI18nEnabled || !liveI18nDict) return;
          for (const m of muts) {
            if (m.type === 'characterData') {
              scheduleLiveI18nNode(m.target);
            } else if (m.type === 'attributes') {
              translateElementAttrs(m.target, liveI18nDict);
            } else if (m.type === 'childList') {
              m.addedNodes.forEach((n) => {
                if (n.nodeType === 1 || n.nodeType === 3) scheduleLiveI18nNode(n);
              });
            }
          }
        });
        liveI18nObs.observe(document.body, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
          attributeFilter: I18N_ATTRS,
        });
      }
    });
  };

  const syncNativeChineseLocale = (cfg) => {
    const wantZh = Boolean(cfg && cfg.nativeChinese);
    lsSet('atk-native-i18n', wantZh ? 'zh-CN' : 'en');
    if (wantZh) {
      startLiveI18n();
    } else {
      stopLiveI18n(true);
    }
  };

  const writeSettings = (next, fromHydrate = false, updatedAt = 0) => {
    _cachedSettings = sanitizeSettings(next);
    const raw = JSON.stringify(_cachedSettings);
    _cachedSettingsRaw = raw;
    lsSet(LS_SETTINGS_KEY, raw);
    const ts = updatedAt || Date.now();
    writePrefsMeta({ settingsUpdatedAt: ts });
    if (!fromHydrate) {
      userMutatedSettings = true;
      pushPrefsToDaemon();
    }
    syncNativeChineseLocale(_cachedSettings);
  };

  const markNode = (el) => {
    el.setAttribute('data-ag-plugin-ui', '1');
    el.setAttribute('data-ag-no-i18n', '1');
    el.setAttribute('data-atk-owned', '1');
    return el;
  };

  const addListener = (el, type, fn, opts) => {
    if (!el || typeof el.addEventListener !== 'function') return;
    el.addEventListener(type, fn, opts);
    boundListeners.push({ el, type, fn, opts });
  };

  addListener(window, 'storage', (ev) => {
    let hit = false;
    if (!ev || ev.key === LS_STATE_KEY) { _cachedState = null; _cachedStateRaw = null; hit = true; }
    if (!ev || ev.key === LS_SETTINGS_KEY) { _cachedSettings = null; _cachedSettingsRaw = null; hit = true; }
    if (hit && !disposed && typeof applyAll === 'function') applyAll();
  });

  const resolveSystemMode = () => {
    try {
      if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark';
    } catch {}
    return 'light';
  };

  const findThemeById = (id) => (id === 'native' ? null : (BUNDLE.themes.find((t) => t.id === id) || BUNDLE.themes[0] || null));

  const getThemeMetaById = (id) => {
    if (!id || id === 'none') return null;
    if (id === 'native') return ATK_NATIVE_THEME_META;
    return BUNDLE.themes.find((t) => t.id === id) || null;
  };

  const resolveSlotThemeId = (slotVal, baseThemeId) => {
    const raw = typeof slotVal === 'string' ? slotVal.trim() : '';
    if (raw === 'none') return 'none';
    if (!raw || raw === 'follow') return baseThemeId || 'native';
    if (raw === 'native') return 'native';
    const mapped = LEGACY_THEME_ID_MAP[raw] || raw;
    if (BUNDLE.themes.some((t) => t.id === mapped)) return mapped;
    return baseThemeId || 'native';
  };

  const getResolvedSlotIds = (st = readState(), cfg = readSettings()) => {
    const theme = findThemeById(st.themeId);
    const baseThemeId = theme ? theme.id : 'native';
    return {
      baseThemeId,
      ambientId: resolveSlotThemeId(cfg.ambientTheme, baseThemeId),
      stageDecorId: resolveSlotThemeId(cfg.stageDecorTheme, baseThemeId),
      iconId: resolveSlotThemeId(cfg.iconTheme, baseThemeId),
    };
  };

  const resolveNativePolarity = () => {
    try {
      const html = document.documentElement;
      if (html) {
        if (html.classList.contains('dark')) return 'dark';
        if (html.classList.contains('light')) return 'light';
        const dt = String(html.getAttribute('data-theme') || html.getAttribute('data-color-scheme') || '').toLowerCase();
        if (dt === 'dark' || dt === 'light') return dt;
        const cs = String(html.style.colorScheme || '').toLowerCase();
        if (cs.includes('dark')) return 'dark';
        if (cs.includes('light')) return 'light';
      }
      if (document.body && document.body.classList.contains('dark')) return 'dark';
    } catch {}
    return resolveSystemMode();
  };

  const applyPaletteDepth = (rawP, polarity, depth) => {
    if (!rawP) return rawP;
    const d = clampStep(depth, 0.2, 1.5, 0.1, 1.0);
    if (Math.abs(d - 1.0) < 0.001) return rawP;
    const isDark = polarity === 'dark';
    const neutralBg = isDark ? '#141518' : '#FFFFFF';
    const neutralCard = isDark ? '#1A1C21' : '#FFFFFF';
    const neutralSub = isDark ? '#202229' : '#F8FAFC';
    const mixCol = (c, target, pct) => {
      if (!c || pct <= 0) return c;
      const keep = Math.max(5, Math.min(100, Math.round(100 - pct)));
      return `color-mix(in srgb, ${c} ${keep}%, ${target})`;
    };
    if (d < 1.0) {
      const factor = (1.0 - d) / 0.8;
      const bgPct = Math.round(factor * 84);
      const subPct = Math.round(factor * 76);
      const borderPct = Math.round(factor * 38);
      return {
        ...rawP,
        bg0: mixCol(rawP.bg0, neutralBg, bgPct),
        bg1: mixCol(rawP.bg1, neutralCard, bgPct),
        bg2: mixCol(rawP.bg2, neutralSub, subPct),
        bg3: mixCol(rawP.bg3, neutralSub, subPct),
        bg4: mixCol(rawP.bg4, neutralSub, Math.round(subPct * 0.8)),
        sidebar: mixCol(rawP.sidebar, neutralSub, bgPct),
        sidebarActive: mixCol(rawP.sidebarActive, neutralSub, Math.round(subPct * 0.65)),
        card: mixCol(rawP.card, neutralCard, bgPct),
        composerBg: mixCol(rawP.composerBg, neutralCard, bgPct),
        composerBezel: mixCol(rawP.composerBezel, neutralSub, subPct),
        bubble: mixCol(rawP.bubble, neutralSub, subPct),
        bubbleHi: mixCol(rawP.bubbleHi, neutralSub, Math.round(subPct * 0.7)),
        popover: mixCol(rawP.popover, neutralCard, Math.round(bgPct * 0.85)),
        codeBlock: mixCol(rawP.codeBlock, neutralSub, Math.round(subPct * 0.7)),
        codeBanner: mixCol(rawP.codeBanner, neutralSub, Math.round(subPct * 0.7)),
        codeInline: mixCol(rawP.codeInline, neutralSub, Math.round(subPct * 0.55)),
        border1: mixCol(rawP.border1, neutralBg, borderPct),
        border2: mixCol(rawP.border2, neutralBg, Math.round(borderPct * 0.85)),
        composerBorder: mixCol(rawP.composerBorder, neutralBg, Math.round(borderPct * 0.75)),
      };
    }
    const over = (d - 1.0) / 0.5;
    const tintPct = Math.round(over * (isDark ? 14 : 11));
    const sidePct = Math.round(over * (isDark ? 18 : 14));
    const bdrPct = Math.round(over * 22);
    const accent = rawP.accent || '#1A73E8';
    const shade = isDark ? '#000000' : (rawP.accentDeep || accent);
    return {
      ...rawP,
      bg0: mixCol(rawP.bg0, accent, tintPct),
      bg1: mixCol(rawP.bg1, accent, Math.round(tintPct * 1.1)),
      bg2: mixCol(rawP.bg2, accent, sidePct),
      bg3: mixCol(rawP.bg3, accent, sidePct),
      sidebar: mixCol(rawP.sidebar, accent, sidePct),
      sidebarActive: mixCol(rawP.sidebarActive, accent, Math.round(sidePct * 1.25)),
      card: mixCol(rawP.card, accent, Math.round(tintPct * 0.85)),
      composerBg: mixCol(rawP.composerBg, accent, Math.round(tintPct * 0.65)),
      composerBezel: mixCol(rawP.composerBezel, accent, sidePct),
      bubble: mixCol(rawP.bubble, accent, Math.round(sidePct * 1.1)),
      border1: mixCol(rawP.border1, shade, Math.round(bdrPct * 0.8)),
      border2: mixCol(rawP.border2, shade, bdrPct),
      composerBorder: mixCol(rawP.composerBorder, shade, bdrPct),
    };
  };

  const applyContrastPalette = (rawP, polarity, strongContrast, paletteDepth) => {
    const baseP = applyPaletteDepth(rawP, polarity, paletteDepth);
    if (!baseP || !strongContrast) return baseP;
    const ink = polarity === 'dark' ? '#FFFFFF' : '#000000';
    const mixInk = (c, pct) => (c ? `color-mix(in srgb, ${c} ${100 - pct}%, ${ink})` : c);
    return {
      ...baseP,
      accent: polarity === 'dark' ? baseP.accent : (baseP.accentDeep || baseP.accent),
      accentHover: polarity === 'dark' ? (baseP.accentHover || baseP.accent) : (baseP.accentDeep || baseP.accentHover || baseP.accent),
      accentLink: polarity === 'dark' ? (baseP.accentLink || baseP.accentHover || baseP.accent) : (baseP.accentDeep || baseP.accentLink || baseP.accent),
      text1: mixInk(baseP.text1, 48),
      text2: mixInk(baseP.text2, 36),
      text3: mixInk(baseP.text3, 30),
      text4: mixInk(baseP.text4, 28),
      text5: mixInk(baseP.text5, 24),
      border1: mixInk(baseP.border1, 30),
      border2: mixInk(baseP.border2, 34),
      border3: mixInk(baseP.border3, 36),
      border4: mixInk(baseP.border4, 38),
      composerBorder: mixInk(baseP.composerBorder, 32),
      sidebar: baseP.sidebar ? (polarity === 'dark' ? `color-mix(in srgb, ${baseP.sidebar} 78%, #000000)` : `color-mix(in srgb, ${baseP.sidebar} 92%, #000000)`) : baseP.sidebar,
      bg1: baseP.bg1 ? (polarity === 'dark' ? `color-mix(in srgb, ${baseP.bg1} 82%, #000000)` : `color-mix(in srgb, ${baseP.bg1} 91%, #000000)`) : baseP.bg1,
      bg2: baseP.bg2 ? (polarity === 'dark' ? `color-mix(in srgb, ${baseP.bg2} 84%, #000000)` : `color-mix(in srgb, ${baseP.bg2} 93%, #000000)`) : baseP.bg2,
    };
  };

  // 检测 Antigravity 原生「对比度：默认 / 强烈」（读取 html 内联 style，不受主题 !important 遮挡）
  const detectNativeStrongContrast = () => {
    try {
      const st = document.documentElement && document.documentElement.style;
      if (!st) return false;
      const fg = String(st.getPropertyValue('--foreground') || '').trim().toLowerCase();
      if (fg === '#000' || fg === '#000000' || fg === 'rgb(0, 0, 0)' || fg === '#fff' || fg === '#ffffff' || fg === 'rgb(255, 255, 255)') return true;
      const bd = String(st.getPropertyValue('--border') || '').trim();
      const bm = bd.match(/\/\s*([0-9.]+)\s*\)|,\s*([0-9.]+)\s*\)/);
      if (bm) {
        const a = parseFloat(bm[1] || bm[2] || '0');
        if (a >= 0.105) return true;
      }
      const mu = String(st.getPropertyValue('--muted') || '').trim();
      const mm = mu.match(/\/\s*([0-9.]+)\s*\)|,\s*([0-9.]+)\s*\)/);
      if (mm) {
        const a = parseFloat(mm[1] || mm[2] || '0');
        if (a >= 0.055) return true;
      }
    } catch {}
    return false;
  };

  // 将 theme.json 的浅/暗令牌编译为完整的 CSS 变量块（统一使用 --atk-* 与 Antigravity 原生变量，并响应原生高对比度）
  const THEME_VARS_CACHE_MAX = 24;
  const themeVarsCssCache = new Map();
  const getThemeVarsCssCache = (k) => {
    if (!themeVarsCssCache.has(k)) return null;
    const v = themeVarsCssCache.get(k);
    themeVarsCssCache.delete(k);
    themeVarsCssCache.set(k, v);
    return v;
  };
  const setThemeVarsCssCache = (k, v) => {
    if (themeVarsCssCache.has(k)) themeVarsCssCache.delete(k);
    themeVarsCssCache.set(k, v);
    while (themeVarsCssCache.size > THEME_VARS_CACHE_MAX) {
      const oldest = themeVarsCssCache.keys().next().value;
      if (oldest === undefined) break;
      themeVarsCssCache.delete(oldest);
    }
  };
  const buildAtkTokenLines = (p, iconMeta) => {
    const v = (name, val) => (val != null && val !== '' ? `  ${name}: ${val};` : '');
    return [
      v('--atk-accent', p.accent),
      v('--atk-accent-fg', p.accentFg || '#FFFFFF'),
      v('--atk-accent-deep', p.accentDeep),
      v('--atk-accent-hover', p.accentHover),
      v('--atk-accent-link', p.accentLink || p.accent),
      v('--atk-accent-soft', p.accentSoft),
      v('--atk-accent-soft-alpha', p.accentSoftAlpha),
      v('--atk-bubble', p.bubble),
      v('--atk-bubble-hi', p.bubbleHi),
      v('--atk-bg0', p.bg0),
      v('--atk-bg1', p.bg1),
      v('--atk-bg2', p.bg2),
      v('--atk-bg3', p.bg3),
      v('--atk-bg4', p.bg4),
      v('--atk-sidebar', p.sidebar),
      v('--atk-sidebar-active', p.sidebarActive),
      v('--atk-card', p.card),
      v('--atk-popover', p.popover),
      v('--atk-border1', p.border1),
      v('--atk-border2', p.border2),
      v('--atk-border3', p.border3),
      v('--atk-border4', p.border4),
      v('--atk-text1', p.text1),
      v('--atk-text2', p.text2),
      v('--atk-text3', p.text3),
      v('--atk-text4', p.text4),
      v('--atk-text5', p.text5),
      v('--atk-code-block', p.codeBlock),
      v('--atk-code-banner', p.codeBanner),
      v('--atk-code-inline', p.codeInline),
      v('--atk-scrollbar', p.scrollbar),
      v('--atk-composer-bg', p.composerBg),
      v('--atk-composer-border', p.composerBorder),
      v('--atk-composer-bezel', p.composerBezel),
      v('--atk-composer-bezel-edge', p.composerBezelEdge),
      v('--atk-composer-highlight', p.composerHighlight),
      v('--atk-gold', p.gold),
      v('--atk-chart-cache', p.chartCache),
      v('--atk-chart-uncached', p.chartUncached),
      v('--atk-chart-output', p.chartOutput),
      v('--atk-hm-0', p.hm0),
      v('--atk-hm-1', p.hm1),
      v('--atk-hm-2', p.hm2),
      v('--atk-hm-3', p.hm3),
      v('--atk-hm-4', p.hm4),
      v('--atk-hm-5', p.hm5),
      v('--atk-hm-6', p.hm6),
      v('--atk-hm-7', p.hm7),
      iconMeta && iconMeta.workspaceIconOpenSvg ? `  --atk-ws-icon-open: url("data:image/svg+xml,${encodeURIComponent(iconMeta.workspaceIconOpenSvg)}");` : '',
      iconMeta && iconMeta.workspaceIconClosedSvg ? `  --atk-ws-icon-closed: url("data:image/svg+xml,${encodeURIComponent(iconMeta.workspaceIconClosedSvg)}");` : '',
    ].filter(Boolean).join('\n');
  };

  const buildThemeVarsCss = (theme, polarity, strongContrast = false, paletteDepth = 1.0, iconMeta = null, nativeForced = false) => {
    const iconId = iconMeta ? iconMeta.id : 'none';
    const depthKey = clampStep(paletteDepth, 0.2, 1.5, 0.1, 1.0);
    if (!theme && !nativeForced && !strongContrast && depthKey === 1.0) {
      const np = ATK_NATIVE_THEME_META[polarity === 'dark' ? 'dark' : 'light'] || ATK_NATIVE_THEME_META.light;
      const cacheKey = `native-auto|${polarity}|${iconId}`;
      const hit = getThemeVarsCssCache(cacheKey);
      if (hit !== null) return hit;
      const lines = buildAtkTokenLines(np, iconMeta);
      const css = `:root {\n${lines}\n}`;
      setThemeVarsCssCache(cacheKey, css);
      return css;
    }
    const effectiveTheme = theme || ATK_NATIVE_THEME_META;
    const rawP = effectiveTheme && effectiveTheme[polarity];
    if (!rawP) return '';
    const cacheKey = `${effectiveTheme.id}|${polarity}|${strongContrast ? 1 : 0}|${depthKey}|${iconId}|${nativeForced ? 1 : 0}`;
    const hit = getThemeVarsCssCache(cacheKey);
    if (hit !== null) return hit;
    const p = applyContrastPalette(rawP, polarity, strongContrast, depthKey);
    const v = (name, val) => (val != null && val !== '' ? `  ${name}: ${val};` : '');
    const sel = `html[data-atk-mode="${polarity}"]:not(#__atk_s),\nhtml[data-atk-mode="${polarity}"]:not(#__atk_s) body:not([data-has-browser-hole="true"]):not([data-has-drawer-browser-hole="true"]):not([data-has-three-layer-browser-hole="true"])`;
    const tokenLines = buildAtkTokenLines(p, iconMeta);
    const css = `${sel} {
  color-scheme: ${polarity} !important;
${tokenLines}

  --bg-layer-0: var(--atk-bg0);
  --bg-layer-1: var(--atk-bg1);
  --bg-layer-2: var(--atk-bg2);
  --bg-layer-3: var(--atk-bg3);
  --bg-layer-4: var(--atk-bg4);

  /* 映射 Antigravity 原生核心变量（含 2.41+ shell-canvas / focus-ring / bg-selection / sdk-* 审查卡片变量） */
  --background: var(--atk-bg0) !important;
  --body-background: var(--atk-bg0) !important;
  --content: var(--atk-bg0) !important;
  --shell-canvas: var(--atk-bg0) !important;
  --foreground: var(--atk-text1) !important;
  --vscode-editor-background: var(--atk-bg0) !important;
  --vscode-foreground: var(--atk-text1) !important;
  --code-foreground: var(--atk-text1) !important;
  --shell: var(--atk-sidebar) !important;
  --sidebar: var(--atk-sidebar) !important;
  --vscode-sideBar-background: var(--atk-sidebar) !important;
  --sidebar-secondary: var(--atk-sidebar-active) !important;
  --sidebar-muted: var(--atk-bg3) !important;
  --sidebar-border: var(--atk-border1) !important;
  --card: var(--atk-card) !important;
  --card-border: var(--atk-border2) !important;
  --card-edge: var(--atk-border2) !important;
  --border: var(--atk-border1) !important;
  --sash-line: var(--atk-border2) !important;
  --glass: var(--atk-popover) !important;
  --glass-border: var(--atk-border2) !important;
  --popover: var(--atk-popover) !important;
  --popover-foreground: var(--atk-text1) !important;
  --secondary: var(--atk-bg2) !important;
  --secondary-foreground: var(--atk-text2) !important;
  --muted: var(--atk-bg1) !important;
  --muted-foreground: var(--atk-text4) !important;
  --placeholder: var(--atk-text5) !important;
  --primary: var(--atk-accent) !important;
  --primary-foreground: var(--atk-accent-fg, #FFFFFF) !important;
  --accent: var(--atk-accent) !important;
  --cta: var(--atk-accent) !important;
  --cta-foreground: var(--atk-accent-fg, #FFFFFF) !important;
  --link: var(--atk-accent-link) !important;
  --color-link: var(--atk-accent-link) !important;
  --focus-ring-color: color-mix(in srgb, var(--atk-accent) 26%, transparent) !important;
  --bg-selection: color-mix(in srgb, var(--atk-accent) 24%, transparent) !important;
  --sdk-background-base: var(--atk-bg0) !important;
  --sdk-background-primary: var(--atk-card) !important;
  --sdk-background-secondary: var(--atk-bg2) !important;
  --sdk-color-surface: var(--atk-card) !important;
  --sdk-color-surface-alt: var(--atk-bg2) !important;
  --sdk-border-color: var(--atk-border1) !important;
  --sdk-color-text-muted: var(--atk-text4) !important;
  --onyx-frame: var(--atk-bg3) !important;
  --onyx-well: var(--atk-bg2) !important;
  --onyx-raised: var(--atk-card) !important;
  --onyx-selected: var(--atk-sidebar-active) !important;
  --onyx-key: var(--atk-bg0) !important;
}`;
    setThemeVarsCssCache(cacheKey, css);
    return css;
  };

  const ensureStyleTag = (id, cssText) => {
    const head = document.head || document.documentElement;
    if (!head) return;
    let el = document.getElementById(id);
    if (!cssText) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = markNode(document.createElement('style'));
      el.id = id;
      head.appendChild(el);
    }
    if (el.textContent !== cssText) el.textContent = cssText;
  };

  const syncCurtainColor = (theme, polarity) => {
    if (!IS_TOP_WINDOW) return;
    if (!theme || !polarity) {
      lastCurtainHex = '';
      return;
    }
    try {
      const fn = window.electronNative && window.electronNative.wcvBrowser && window.electronNative.wcvBrowser.setThemeColor;
      if (typeof fn !== 'function') return;
      const hex = theme[polarity]?.bg0;
      if (hex && lastCurtainHex !== hex) {
        lastCurtainHex = hex;
        Promise.resolve(fn(hex)).catch(() => {});
      }
    } catch {}
  };

  // 向非 Swarm 的原生 Sidecar iframe 广播私有主题同步协议（避免使用官方 theme-change 触发 2.38.0 /preload.js TypeError）
  let lastSidecarSig = '';
  const syncSidecarTheme = (theme, polarity, force = false, iconMeta = null, strongContrast = false, paletteDepth = 1.0) => {
    if (!IS_TOP_WINDOW) return;
    const iframes = document.getElementsByTagName('iframe');
    if (!iframes || iframes.length === 0) { lastSidecarSig = ''; return; }
    const iconId = iconMeta ? iconMeta.id : 'none';
    const stNow = readState();
    const nativeCustom = !theme && ((stNow.mode === 'light' || stNow.mode === 'dark') || strongContrast || Math.abs(paletteDepth - 1.0) > 1e-4);
    const sig = `${theme ? theme.id : 'native'}|${polarity || 'auto'}|${iconId}|${strongContrast ? 1 : 0}|${paletteDepth}|${nativeCustom ? 1 : 0}|${iframes.length}`;
    if (!force && sig === lastSidecarSig) return;
    lastSidecarSig = sig;
    const rawP = polarity ? (theme ? theme[polarity] : (nativeCustom ? ATK_NATIVE_THEME_META[polarity] : null)) : null;
    const p = rawP ? applyContrastPalette(rawP, polarity, strongContrast, paletteDepth) : null;
    const ic = iconMeta || theme || ATK_NATIVE_THEME_META;
    const payload = {
      mode: polarity || 'auto',
      themeId: theme ? theme.id : 'native',
      name: theme ? theme.name : ATK_NATIVE_THEME_META.name,
      iconSvg: ic ? (ic.iconSvg || '') : '',
      iconMotion: ic ? (ic.iconMotion || 'sway') : 'sway',
      fontFamily: (() => { try { return getComputedStyle(document.body).fontFamily || ''; } catch { return ''; } })(),
      vars: p ? {
        bg0: p.bg0, bg1: p.bg1, card: p.card, layer2: p.bg2 || p.bg1, layer3: p.bg3, border1: p.border1, border2: p.border2,
        text1: p.text1, text2: p.text2, text3: p.text3, text4: p.text4,
        accent: p.accent, accentDeep: p.accentDeep, gold: p.gold,
        chartCache: p.chartCache, chartIn: p.chartUncached, chartOut: p.chartOutput,
        hm0: p.hm0, hm1: p.hm1, hm2: p.hm2, hm3: p.hm3, hm4: p.hm4, hm5: p.hm5, hm6: p.hm6, hm7: p.hm7,
      } : null,
    };
    document.querySelectorAll('iframe').forEach((iframe) => {
      try {
        const src = String(iframe.getAttribute('src') || '');
        if (/^plugin:\/\/swarm--/i.test(src)) return;
        iframe.contentWindow?.postMessage({ type: 'atk-sidecar-theme', payload }, '*');
      } catch {}
    });
  };

  const syncFeatureAttributes = (settings, slots = null) => {
    const html = document.documentElement;
    if (!html) return;
    const cfg = sanitizeSettings(settings);
    const sl = slots || getResolvedSlotIds(readState(), cfg);
    html.setAttribute('data-atk-ambient-theme', sl.ambientId);
    html.setAttribute('data-atk-stage-theme', sl.stageDecorId);
    html.setAttribute('data-atk-icon-theme', sl.iconId);
    html.setAttribute('data-atk-has-icon-theme', sl.iconId !== 'none' ? '1' : '0');
    const slotGate = (key) => {
      if (key === 'ambientFx') return sl.ambientId !== 'none';
      if (key === 'eqDock' || key === 'composerDecor' || key === 'composerTopArt' || key === 'composerCornerArt') return sl.stageDecorId !== 'none';
      if (key === 'workspaceVinyl' || key === 'sidebarEq' || key === 'playStopBtn' || key === 'playBtnPulse') return sl.iconId !== 'none';
      return true;
    };
    for (const f of FEATURE_META) {
      const want = (cfg[f.key] && slotGate(f.key)) ? '1' : '0';
      if (html.getAttribute(f.attr) !== want) html.setAttribute(f.attr, want);
    }
    for (const subs of Object.values(SUB_FEATURE_MAP)) {
      for (const s of subs) {
        if (!s.attr) continue;
        const want = (cfg[s.key] && slotGate(s.key)) ? '1' : '0';
        if (html.getAttribute(s.attr) !== want) html.setAttribute(s.attr, want);
      }
    }
    const wantStyle = cfg.playBtnStyle || 'arrow';
    if (html.getAttribute('data-atk-play-btn-style') !== wantStyle) {
      html.setAttribute('data-atk-play-btn-style', wantStyle);
    }
  };

  // 管理全部预加载主题的 extras.js 生命周期（切走即调用 dispose 释放离屏画布与位图，瞬时切换零延迟）
  const syncThemeExtras = (resolvedAmbientId, resolvedStageDecorId, polarity, settings) => {
    if (!IS_TOP_WINDOW) return;
    const eng = window.__ATK_AMBIENT_ENGINE__;
    if (!extrasRegistry.native && eng && typeof eng.createNativeAntigravityExtras === 'function') {
      extrasRegistry.native = eng.createNativeAntigravityExtras;
    }
    const ambFn = (polarity && resolvedAmbientId && resolvedAmbientId !== 'none' && typeof extrasRegistry[resolvedAmbientId] === 'function')
      ? extrasRegistry[resolvedAmbientId] : null;
    const stgFn = (polarity && resolvedStageDecorId && resolvedStageDecorId !== 'none' && typeof extrasRegistry[resolvedStageDecorId] === 'function')
      ? extrasRegistry[resolvedStageDecorId] : null;
    const pairKey = (ambFn || stgFn) ? `${ambFn ? resolvedAmbientId : 'none'}|${stgFn ? resolvedStageDecorId : 'none'}` : null;
    if (activeExtrasId !== pairKey) {
      if (typeof activeExtrasDispose === 'function') {
        try { activeExtrasDispose(); } catch {}
      }
      activeExtrasDispose = null;
      activeExtrasId = null;
      if (pairKey) {
        try {
          const api = {
            getSetting: (k) => {
              const _cfg = readSettings();
              const _sl = getResolvedSlotIds(readState(), _cfg);
              if (k === 'ambientFx') return Boolean(_cfg.ambientFx) && _sl.ambientId !== 'none';
              if (k === 'eqDock') return Boolean(_cfg.eqDock) && _sl.stageDecorId !== 'none';
              if (k === 'playStopBtn' || k === 'playBtnPulse' || k === 'workspaceVinyl' || k === 'sidebarEq') return Boolean(_cfg[k]) && _sl.iconId !== 'none';
              return Boolean(_cfg[k]);
            },
            getAmbientDensity: () => clampStep(readSettings().ambientDensity, 0.5, 5.0, 0.5, 2.5),
            getAmbientScale: () => clampStep(readSettings().ambientScale, 0.5, 5.0, 0.5, 2.5),
            getAmbientSpeed: () => clampStep(readSettings().ambientSpeed, 0.0, 5.0, 0.5, 1.0),
            getAmbientOpacity: () => clampStep(readSettings().ambientOpacity, 0.1, 1.0, 0.1, 0.6),
            getMode: () => {
              const _st = readState();
              const _th = findThemeById(_st.themeId);
              if (!_th) return (_st.mode === 'light' || _st.mode === 'dark') ? _st.mode : resolveNativePolarity();
              return _st.mode === 'auto' ? resolveSystemMode() : _st.mode;
            },
            isOfficialHolidayActive: () => document.documentElement?.getAttribute('data-atk-official-holiday') === '1',
            syncFeatureSettings: () => {
              const _st = readState();
              const _cfg = readSettings();
              const _th = findThemeById(_st.themeId);
              const _pol = !_th ? ((_st.mode === 'light' || _st.mode === 'dark') ? _st.mode : resolveNativePolarity()) : (_st.mode === 'auto' ? resolveSystemMode() : _st.mode);
              const _sl = getResolvedSlotIds(_st, _cfg);
              syncFeatureAttributes(_cfg, _sl);
              syncComposerDecor(getThemeMetaById(_sl.stageDecorId), _pol, _cfg);
            },
            markNode,
            IS_TOP_WINDOW,
            IS_SWARM_FRAME,
          };
          const ret = (eng && typeof eng.mountPair === 'function')
            ? eng.mountPair(api, ambFn, stgFn)
            : (ambFn ? ambFn(api) : (stgFn ? stgFn(api) : null));
          activeExtrasDispose = typeof ret === 'function' ? ret : null;
          activeExtrasId = pairKey;
        } catch (err) {
          console.warn('[ATK] extras mount failed:', pairKey, err);
        }
      }
    }
    if (activeExtrasId && typeof window.__ATK_EXTRAS_REFRESH__ === 'function') {
      try { window.__ATK_EXTRAS_REFRESH__({ ...(settings || {}), __fromApplyAll: true }); } catch {}
    }
  };

  // 原生设置页「主题」开关组挂载（将全部已安装主题直接注册进原生主题选择栏）
  const findNativeToggleGroup = () => {
    const existing = document.querySelector('[data-slot="toggle-group"][data-atk-theme-toggle-group="1"]');
    if (existing) return existing;
    const groups = document.querySelectorAll('[data-slot="toggle-group"]');
    for (let i = 0; i < groups.length; i += 1) {
      const g = groups[i];
      const nativeBtns = Array.from(g.children).filter((ch) => ch.tagName === 'BUTTON' && !ch.hasAttribute('data-atk-theme-btn'));
      if (nativeBtns.length < 3) continue;
      let sys = false, lt = false, dk = false;
      for (const b of nativeBtns) {
        const d = String(b.querySelector('svg path')?.getAttribute('d') || '');
        const a = String(b.getAttribute('aria-label') || b.getAttribute('title') || b.textContent || '').trim().toLowerCase();
        if (d.startsWith('M263.85-140') || a === 'system' || a.includes('跟随系统') || a.includes('系统')) sys = true;
        if (d.startsWith('M565-395') || a === 'light' || a.includes('浅色') || a.includes('亮色')) lt = true;
        if (a === 'dark' || a.includes('深色') || a.includes('暗色')) dk = true;
      }
      if ((sys && lt) || (lt && dk) || (sys && dk)) {
        g.setAttribute('data-atk-theme-toggle-group', '1');
        return g;
      }
    }
    return null;
  };

  const ensureSettingsButtons = (activeTheme, polarity) => {
    if (!IS_TOP_WINDOW) return;
    const group = findNativeToggleGroup();
    if (!group) return;
    if (!hookedToggleGroups.has(group)) {
      hookedToggleGroups.add(group);
      addListener(group, 'click', (ev) => {
        if (disposed) return;
        const btn = ev.target?.closest?.('button');
        if (!btn || !group.contains(btn) || btn.hasAttribute('data-atk-theme-btn')) return;
        const st = readState();
        if (st.themeId !== 'native' || st.mode !== 'auto') {
          writeState({ ...st, themeId: 'native', mode: 'auto' });
          if (st.themeId !== 'native') {
            writeSettings({ ...readSettings(), ambientTheme: 'follow', stageDecorTheme: 'follow', iconTheme: 'follow' });
          }
          setTimeout(() => { if (!disposed) applyAll(); }, 30);
          setTimeout(() => { if (!disposed) ensureSettingsPanel(false); }, 180);
        } else {
          setTimeout(() => { if (!disposed) applyAll(); }, 40);
        }
      }, true);
    }
    const sample = group.querySelector('button:not([data-atk-theme-btn])');
    const baseCls = sample ? sample.className : '';
    const st = readState();
    BUNDLE.themes.forEach((t, idx) => {
      let btn = group.querySelector(`button[data-atk-theme-btn="${t.id}"]`);
      const isSelected = st.themeId !== 'native' && activeTheme && activeTheme.id === t.id;
      const label = `${t.name}${t.description ? ' · ' + t.description : ''}`;
      if (!btn) {
        btn = markNode(document.createElement('button'));
        btn.type = 'button';
        btn.className = baseCls;
        btn.setAttribute('data-atk-theme-btn', t.id);
        btn.style.order = String(10 + idx);
        addListener(btn, 'click', (ev) => {
          ev.stopPropagation();
          const cur = readState();
          writeState({ themeId: t.id, mode: cur.mode });
          writeSettings({ ...readSettings(), ambientTheme: 'follow', stageDecorTheme: 'follow', iconTheme: 'follow' });
          applyAll();
          setTimeout(() => { if (!disposed) ensureSettingsPanel(false); }, 60);
          setTimeout(() => { if (!disposed) ensureSettingsPanel(false); }, 240);
        });
        group.appendChild(btn);
      }
      const pressed = String(Boolean(isSelected));
      if (btn.getAttribute('aria-label') !== label) {
        btn.setAttribute('aria-label', label);
        btn.setAttribute('title', label);
      }
      if (btn.getAttribute('aria-pressed') !== pressed) btn.setAttribute('aria-pressed', pressed);
      // 图标 SVG 在同一次注入生命周期内不会变；只在首次创建时写入，切换主题不再重建 5 个 SVG 节点
      if (!btn.__atkIconReady) {
        btn.innerHTML = `<span class="shrink-0 flex items-center">${t.iconSvg || ''}</span>`;
        btn.__atkIconReady = true;
      }
    });
  };

  // 工具函数
  const fmtTok = (n) => {
    const v = Number(n || 0);
    if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
    if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
    if (v >= 1e4) return `${Math.round(v / 1e3)}k`;
    if (v >= 1e3) return `${(v / 1e3).toFixed(1)}k`;
    return String(v);
  };
  const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const fetchStats = async (days) => {
    try {
      const r = await fetch(`${BUNDLE.statsUrl}?days=${encodeURIComponent(String(days))}`, { cache: 'no-store', headers: atkApiHeaders() });
      const d = await r.json();
      lastStatsPayload = d;
      return d;
    } catch (err) {
      return { ok: false, reason: `无法连接本地统计服务（${err?.message || '未启动'}）` };
    }
  };

  let lastLiveData = null;
  let lastLiveCid = '';
  let liveEpoch = 0;
  let liveAbortController = typeof AbortController === 'function' ? new AbortController() : null;
  let pendingPillTimer = 0;
  let liveCardHideTimer = 0;
  let liveCardPinned = false;
  const LS_OFFICIAL_QUOTA_KEY = 'atk_official_quota_cache_v1';
  let officialQuotaCache = null;
  let quotaProbing = false;
  let lastAutoQuotaProbeAt = 0;
  let officialQuotaStale = false;
  let lastKnownTurnSig = '';
  let autoQuotaTimer = 0;

  try {
    const rawQ = lsGet(LS_OFFICIAL_QUOTA_KEY);
    if (rawQ) {
      const parsedQ = JSON.parse(rawQ);
      if (parsedQ && typeof parsedQ === 'object') officialQuotaCache = parsedQ;
    }
  } catch {}

  const saveOfficialQuota = (snap) => {
    if (!snap || (!snap.context && (!snap.quotas || snap.quotas.length === 0))) return;
    const nowTs = Date.now();
    const hasNewQuotas = Boolean(snap.quotas && snap.quotas.length > 0);
    officialQuotaCache = {
      ts: nowTs,
      quotaTs: hasNewQuotas ? nowTs : (officialQuotaCache?.quotaTs || 0),
      context: snap.context || officialQuotaCache?.context || null,
      quotas: hasNewQuotas ? snap.quotas : (officialQuotaCache?.quotas || []),
    };
    try { lsSet(LS_OFFICIAL_QUOTA_KEY, JSON.stringify(officialQuotaCache)); } catch {}
  };

  // 定位输入框右下角的官方上下文进度圆环（优先匹配稳定的 data-testid="context-usage-indicator"，严格排除「+ 添加上下文」按钮）
  const findOfficialContextRingBtn = () => {
    const composer = document.querySelector('#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer');
    const exactList = Array.from((composer || document).querySelectorAll('[data-testid="context-usage-indicator"]'))
      .filter((el) => !el.closest?.('[data-atk-owned="1"]'));
    if (exactList.length > 0) {
      const visible = exactList.find((el) => { const r = el.getBoundingClientRect?.(); return r && r.width > 0 && r.height > 0; });
      return visible || exactList[exactList.length - 1];
    }
    if (!composer) return null;
    const candidates = composer.querySelectorAll('button:not([data-atk-owned="1"]), [role="button"]:not([data-atk-owned="1"])');
    for (let i = 0; i < candidates.length; i += 1) {
      const b = candidates[i];
      const tid = String(b.getAttribute('data-testid') || '').toLowerCase();
      if (tid.includes('send') || tid.includes('cancel') || tid.includes('stop') || tid.includes('voice') || tid.includes('attach')) continue;
      if (b.classList.contains('agy-send-button') || b.getAttribute('aria-haspopup') === 'menu') continue;
      const aria = `${b.getAttribute('aria-label') || ''} ${b.getAttribute('title') || ''}`;
      if (/添加|add\s+context|attach|upload/i.test(aria)) continue;
      if (/(上下文窗口已使用|context\s*window.*used|usage-indicator)/i.test(`${aria} ${tid}`)) return b;
    }
    for (let i = 0; i < candidates.length; i += 1) {
      const b = candidates[i];
      const tid = String(b.getAttribute('data-testid') || '').toLowerCase();
      if (tid.includes('send') || tid.includes('cancel') || tid.includes('stop') || tid.includes('voice') || tid.includes('attach')) continue;
      if (b.classList.contains('agy-send-button') || b.getAttribute('aria-haspopup') === 'menu') continue;
      const aria = `${b.getAttribute('aria-label') || ''} ${b.getAttribute('title') || ''}`;
      if (/添加|add\s+context|attach|upload/i.test(aria)) continue;
      const txt = String(b.textContent || '').trim();
      if (txt && !/^\d{1,3}%$/.test(txt)) continue;
      const circles = b.querySelectorAll('svg circle');
      if (circles.length >= 2) {
        let hasRingArc = false;
        for (let c = 0; c < circles.length; c += 1) {
          const da = circles[c].getAttribute('stroke-dasharray') || circles[c].style.strokeDasharray || '';
          const dof = circles[c].getAttribute('stroke-dashoffset') || circles[c].style.strokeDashoffset || '';
          if (da || dof) { hasRingArc = true; break; }
        }
        if (hasRingArc) return b;
      }
    }
    return null;
  };

  const tagOfficialContextRing = (captureContext = true) => {
    const hasUntaggedPrimary = Boolean(document.querySelector('[data-testid="context-usage-indicator"]:not([data-atk-official-ctx-ring="1"])'));
    let btn = hasUntaggedPrimary ? null : document.querySelector('[data-atk-official-ctx-ring="1"]');
    const reusedTagged = Boolean(btn && btn.isConnected);
    if (!reusedTagged) btn = findOfficialContextRingBtn();
    if (!reusedTagged) {
      document.querySelectorAll('[data-atk-official-ctx-ring="1"]').forEach((el) => {
        if (el !== btn) el.removeAttribute('data-atk-official-ctx-ring');
      });
    }
    if (btn) {
      btn.setAttribute('data-atk-official-ctx-ring', '1');
      // 被动同步官方圆环 aria-label 里的精确百分比（零弹窗、零闪烁，保持与官方口径 100% 一致）
      if (captureContext) {
        const aria = String(btn.getAttribute('aria-label') || btn.getAttribute('title') || '');
        const m = aria.match(/(\d{1,3})%/);
        if (m) {
          const pct = Math.max(0, Math.min(100, Number(m[1])));
          const prevCtx = officialQuotaCache?.context || {};
          if (prevCtx.pct !== pct) {
            saveOfficialQuota({ context: { ...prevCtx, pct } });
          }
        }
      }
    }
    return btn;
  };

  // 从 Antigravity 原生上下文/用量弹出层 DOM 被动解析精确数据（支持中/英文）
  const parseOfficialQuotaFromText = (rawText) => {
    const text = String(rawText || '').replace(/\r/g, '');
    if (!text) return null;
    const hasCtx = /上下文窗口|Context\s*Window/i.test(text);
    const hasQuota = /每周限额|5\s*小时限额|Weekly\s*limit|5[\s-]*hour\s*limit/i.test(text);
    if (!hasCtx && !hasQuota) return null;

    let context = null;
    if (hasCtx) {
      const pctM = text.match(/(\d{1,3})%\s*(?:已使用|used)/i);
      const tokM = text.match(/([\d.]+[KMB]?)\s*\/\s*([\d.]+[KMB]?)\s*Token/i);
      const sysM = text.match(/(?:指令与工具|Instructions?\s*(?:&|and)\s*tools?)\s*([\d.]+[KMB]?)/i);
      const chatM = text.match(/(?:对话|Conversation)\s*([\d.]+[KMB]?)/i);
      const remM = text.match(/(?:剩余|Remaining)\s*([\d.]+[KMB]?)/i);
      if (pctM || tokM) {
        context = {
          pct: pctM ? Number(pctM[1]) : null,
          usedText: tokM ? tokM[1] : '',
          maxText: tokM ? tokM[2] : '',
          systemTools: sysM ? sysM[1] : '',
          conversation: chatM ? chatM[1] : '',
          remaining: remM ? remM[1] : '',
        };
      }
    }

    const quotas = [];
    if (hasQuota) {
      const lines = text.split('\n').map((s) => s.trim()).filter(Boolean);
      let curGroup = null;
      let curItem = null;
      const pushCurItem = () => {
        if (curGroup && curItem && curItem.pct != null) {
          curGroup.items.push(curItem);
        }
        curItem = null;
      };
      for (let i = 0; i < lines.length; i += 1) {
        const ln = lines[i];
        if (/^(?:Gemini|Claude|GPT|OpenAI)/i.test(ln) && !/%/.test(ln)) {
          pushCurItem();
          curGroup = { group: ln, items: [] };
          quotas.push(curGroup);
          continue;
        }
        if (/^(?:每周限额|Weekly\s*limit|5\s*小时限额|5[\s-]*hour\s*limit)/i.test(ln)) {
          pushCurItem();
          if (!curGroup) {
            curGroup = { group: '模型额度', items: [] };
            quotas.push(curGroup);
          }
          const lbl = /每周|Weekly/i.test(ln) ? '每周限额' : '5 小时限额';
          const inlinePct = ln.match(/(\d{1,3})%/);
          curItem = { label: lbl, resetText: '', pct: inlinePct ? Number(inlinePct[1]) : null };
          continue;
        }
        if (curItem) {
          const pctMatch = ln.match(/(\d{1,3})%\s*(?:可用|available)?/i);
          if (pctMatch && curItem.pct == null) {
            curItem.pct = Number(pctMatch[1]);
            continue;
          }
          if (/重置|reset/i.test(ln) && !curItem.resetText) {
            curItem.resetText = ln;
            continue;
          }
        }
      }
      pushCurItem();
    }
    const cleanQuotas = quotas.filter((g) => g.items.length > 0);
    if (!context && cleanQuotas.length === 0) return null;
    return { context, quotas: cleanQuotas };
  };

  const OFFICIAL_POP_SEL = '[data-atk-probed-pop="1"], [data-radix-popper-content-wrapper], [data-slot="popover-content"], [data-slot="hover-card-content"], [data-slot="tooltip-content"], [data-floating-ui-portal], [role="dialog"], [role="tooltip"], [data-testid*="quota" i], [data-testid*="usage" i]';

  const scanVisibleOfficialPopovers = (extraNodes = null) => {
    const seen = new Set();
    const tryNode = (p) => {
      if (!p || p.nodeType !== 1 || seen.has(p)) return null;
      seen.add(p);
      if (p.hasAttribute('data-atk-owned') || p.closest?.('[data-atk-owned="1"]')) return null;
      const parsed = parseOfficialQuotaFromText(p.innerText || p.textContent || '');
      if (parsed) {
        saveOfficialQuota(parsed);
        return p;
      }
      return null;
    };
    if (extraNodes) {
      for (const n of extraNodes) {
        const hit = tryNode(n);
        if (hit) return hit;
      }
    }
    const pops = document.querySelectorAll(OFFICIAL_POP_SEL);
    for (let i = 0; i < pops.length; i += 1) {
      const hit = tryNode(pops[i]);
      if (hit) return hit;
    }
    return null;
  };

  // 纯本地回环 RPC 静默同步官方 5 小时/每周额度（由 daemon 直连本机 language_server RetrieveUserQuotaSummary，彻底零点击、零弹窗、零闪烁）
  const probeOfficialQuotaSilently = async (opts = false) => {
    if (disposed || quotaProbing || !IS_TOP_WINDOW) return false;
    const force = opts === true || Boolean(opts && opts.force);
    const maxAgeMs = (opts && typeof opts === 'object' && Number.isFinite(opts.maxAgeMs)) ? opts.maxAgeMs : 5000;
    const now = Date.now();
    const hasQuotas = Boolean(officialQuotaCache && Array.isArray(officialQuotaCache.quotas) && officialQuotaCache.quotas.length > 0);
    // 先免费被动读取（仅当用户自己手动打开官方弹层时生效，绝不模拟点击）
    if (scanVisibleOfficialPopovers() && !force) {
      officialQuotaStale = false;
    }
    const quotaRefTs = officialQuotaCache?.quotaTs || (hasQuotas ? (officialQuotaCache?.ts || 0) : 0);
    const cacheAge = quotaRefTs ? (now - quotaRefTs) : Number.MAX_SAFE_INTEGER;
    if (!force && !officialQuotaStale && hasQuotas && cacheAge < maxAgeMs) {
      return true;
    }
    if (!force && (now - lastAutoQuotaProbeAt) < 2500) {
      return hasQuotas;
    }
    if (!BUNDLE.quotaUrl) return hasQuotas;
    quotaProbing = true;
    lastAutoQuotaProbeAt = now;
    try {
      const url = force ? `${BUNDLE.quotaUrl}?nocache=1` : BUNDLE.quotaUrl;
      const r = await fetch(url, { cache: 'no-store', headers: atkApiHeaders() });
      if (!r.ok) return hasQuotas;
      const data = await r.json();
      if (data && data.ok && Array.isArray(data.quotas) && data.quotas.length > 0) {
        saveOfficialQuota({ context: null, quotas: data.quotas });
        officialQuotaStale = false;
        return true;
      }
      return hasQuotas;
    } catch {
      return hasQuotas;
    } finally {
      quotaProbing = false;
    }
  };

  const getCurrentConversationId = () => {
    try {
      const m = String(window.location.pathname || '').match(/\/c\/([0-9a-f-]{36})/i);
      return m ? m[1] : '';
    } catch { return ''; }
  };

  const fetchLive = async () => {
    const epoch = liveEpoch;
    const cid = getCurrentConversationId();
    if (!cid) {
      const empty = { ok: true, hasSession: false };
      if (epoch === liveEpoch) lastLiveData = empty;
      return empty;
    }
    try {
      const r = await fetch(`${BUNDLE.liveUrl}?cid=${encodeURIComponent(cid)}`, {
        cache: 'no-store',
        headers: atkApiHeaders(),
        signal: liveAbortController ? liveAbortController.signal : undefined,
      });
      const d = await r.json();
      if (disposed || epoch !== liveEpoch || getCurrentConversationId() !== cid) return null;
      if (d && d.ok) lastLiveData = d;
      return d;
    } catch { return null; }
  };

  // ==========================================================================
  // 律动统计看板 Modal
  // ==========================================================================
  const closeStatsModal = () => {
    const el = document.getElementById('atk-stats-backdrop');
    if (el) el.remove();
  };

  const exportCsv = () => {
    if (!lastStatsPayload || !Array.isArray(lastStatsPayload.daily)) return;
    const lines = ['Date,UncachedInput,CacheRead,Output,Total,Calls'];
    for (const d of lastStatsPayload.daily) lines.push([d.date, d.inTok, d.cacheRead, d.outTok, d.totalTokens, d.calls].join(','));
    const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `antigravity-usage-stats-${lastStatsPayload.todayStr || 'export'}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 400);
  };

  const renderStatsModal = (modal, data, loading) => {
    const ranges = [{ k: 7, l: '近 7 天' }, { k: 30, l: '近 30 天' }, { k: 90, l: '近 90 天' }, { k: 'all', l: '全部' }]
      .map((r) => `<button type="button" class="atk-sm-pill" data-atk-days="${r.k}" data-active="${String(statsDays) === String(r.k) ? '1' : '0'}">${r.l}</button>`)
      .join('');

    let body = '';
    if (loading) body = '<div class="atk-sm-empty">正在离线读取本地会话数据库…</div>';
    else if (!data || !data.ok) body = `<div class="atk-sm-empty">${esc(data?.reason || '暂无数据')}</div>`;
    else {
      const s = data.summary || {};
      const hm = data.heatmap || [];
      const hmMax = Math.max(1, ...hm.map((x) => x.totalTokens || 0));
      const firstD = hm.length ? new Date(hm[0].date + 'T00:00:00') : new Date();
      const leadPad = (firstD.getDay() + 6) % 7;
      const paddedHm = Array(leadPad).fill(null).concat(hm);
      const weeks = [];
      for (let wi = 0; wi < paddedHm.length; wi += 7) {
        const col = paddedHm.slice(wi, wi + 7);
        while (col.length < 7) col.push(null);
        weeks.push(col);
      }
      let lastMo = '';
      const hmCells = `<div class="atk-hm-scroll"><div class="atk-hm-cal"><div class="atk-hm-days"><span></span><span>一</span><span></span><span>三</span><span></span><span>五</span><span></span><span>日</span></div><div class="atk-hm-weeks">${weeks.map((col) => {
        let moLbl = '';
        const fr = col.find(Boolean);
        if (fr) { const m = fr.date.slice(5, 7); if (m !== lastMo) { lastMo = m; moLbl = Number(m) + '月'; } }
        return `<div class="atk-hm-col"><div class="atk-hm-m">${moLbl}</div>${col.map((x) => {
          if (!x) return '<div class="atk-hm-c pad"></div>';
          const r = x.totalTokens > 0 ? x.totalTokens / hmMax : 0;
          const lv = r <= 0 ? 0 : r < 0.14 ? 1 : r < 0.28 ? 2 : r < 0.44 ? 3 : r < 0.62 ? 4 : r < 0.78 ? 5 : r < 0.92 ? 6 : 7;
          return `<div class="atk-hm-c" style="background:var(--atk-hm-${lv})" title="${esc(`${x.date} · ${fmtTok(x.totalTokens)} Tokens · ${x.calls} 次`)}"></div>`;
        }).join('')}</div>`;
      }).join('')}</div></div></div>`;

      const daily = (data.daily || []).slice(-15);
      const dMax = Math.max(1, ...daily.map((d) => d.totalTokens || 0));
      const trend = daily.length === 0 ? '<div class="atk-sm-empty">暂无记录</div>' : `<div class="atk-trend">${daily.map((d) => {
        const pct = Math.max(4, Math.round((d.totalTokens / dMax) * 100));
        const cH = d.totalTokens > 0 ? Math.round((d.cacheRead / d.totalTokens) * 100) : 0;
        const iH = d.totalTokens > 0 ? Math.round((d.inTok / d.totalTokens) * 100) : 0;
        const oH = Math.max(0, 100 - cH - iH);
        const tip = `${d.date}\n总计: ${fmtTok(d.totalTokens)} (${d.calls} 次)\n缓存: ${fmtTok(d.cacheRead)} · 净入: ${fmtTok(d.inTok)} · 输出: ${fmtTok(d.outTok)}`;
        return `<div class="atk-tcol" title="${esc(tip)}"><div class="atk-tstack" style="height:${pct}%"><div style="height:${oH}%;background:var(--atk-chart-output)"></div><div style="height:${iH}%;background:var(--atk-chart-uncached)"></div><div style="height:${cH}%;background:var(--atk-chart-cache)"></div></div></div>`;
      }).join('')}</div><div class="atk-trend-x">${daily.map((d) => `<span class="atk-tx-lbl">${d.date.slice(5)}</span>`).join('')}</div>`;

      const models = (data.models || []).slice(0, 12);
      const mMax = Math.max(1, ...models.map((m) => m.totalTokens || 0));
      const mHtml = models.length === 0 ? '<div class="atk-sm-empty">暂无模型记录</div>' : `<div class="atk-m-list">${models.map((m) => {
        const pct = Math.max(3, Math.round((m.totalTokens / mMax) * 100));
        const sumP = Math.max(1, (m.cacheRead || 0) + (m.inTok || 0) + (m.outTok || 0));
        const pCR = Math.round(((m.cacheRead || 0) / sumP) * 100);
        const pIn = Math.round(((m.inTok || 0) / sumP) * 100);
        const pOut = Math.max(0, 100 - pCR - pIn);
        return `<div class="atk-m-row"><div class="atk-m-top"><span class="atk-m-name">${esc(m.model)}</span><span class="atk-m-meta">${fmtTok(m.totalTokens)} · ${m.calls} 次</span></div><div class="atk-m-track"><div class="atk-m-fill" style="width:${pct}%"><span style="width:${pCR}%;background:var(--atk-chart-cache);border-radius:999px 0 0 999px"></span><span style="width:${pIn}%;background:var(--atk-chart-uncached)"></span><span style="width:${pOut}%;background:var(--atk-chart-output);border-radius:0 999px 999px 0"></span></div></div></div>`;
      }).join('')}</div>`;

      body = `
        <div class="atk-sm-kpis">
          <div class="atk-kpi"><div class="atk-kpi-l">总 Token 消耗</div><div class="atk-kpi-v atk-kpi-v--accent">${fmtTok(s.totalTokens)}</div><div class="atk-kpi-s">净入 ${fmtTok(s.inTok)} · 输出 ${fmtTok(s.outTok)}</div></div>
          <div class="atk-kpi"><div class="atk-kpi-l">缓存命中率</div><div class="atk-kpi-v atk-kpi-v--gold">${s.cacheHitRate || 0}%</div><div class="atk-kpi-s">命中 ${fmtTok(s.cacheRead)}</div></div>
          <div class="atk-kpi"><div class="atk-kpi-l">总调用次数</div><div class="atk-kpi-v">${(s.calls || 0).toLocaleString('en-US')}</div><div class="atk-kpi-s">${s.sessions || 0} 会话 · 今日 ${s.todayCalls || 0} 次</div></div>
          <div class="atk-kpi"><div class="atk-kpi-l">日均消耗</div><div class="atk-kpi-v">${fmtTok(s.avgPerDay)}</div><div class="atk-kpi-s">活跃 ${s.activeDays || 0} 天 · 今日 ${fmtTok(s.todayTokens)}</div></div>
        </div>
        <div class="atk-sm-sec"><div class="atk-sm-sec-h"><span>90 天活跃热力图</span><span class="atk-sm-legend">少 <i class="atk-sm-dot" style="background:var(--atk-hm-1)"></i><i class="atk-sm-dot" style="background:var(--atk-hm-4)"></i><i class="atk-sm-dot" style="background:var(--atk-hm-7)"></i> 多</span></div>${hmCells}</div>
        <div class="atk-sm-sec"><div class="atk-sm-sec-h"><span>每日 Token 趋势</span><span class="atk-sm-legend"><span><i class="atk-sm-dot" style="background:var(--atk-chart-cache)"></i>缓存</span><span><i class="atk-sm-dot" style="background:var(--atk-chart-uncached)"></i>净入</span><span><i class="atk-sm-dot" style="background:var(--atk-chart-output)"></i>输出</span></span></div>${trend}</div>
        <div class="atk-sm-sec"><div class="atk-sm-sec-h"><span>模型消耗排行</span></div>${mHtml}</div>`;
    }

    modal.innerHTML = `
      <div class="atk-sm-header">
        <div><div class="atk-sm-title">用量统计看板</div><div class="atk-sm-sub">离线被动读取本地 SQLite · 零网络请求 · Ctrl+Shift+M</div></div>
        <div class="atk-sm-controls">${ranges}<button type="button" class="atk-sm-pill" data-atk-act="csv">导出 CSV</button><button type="button" class="atk-sm-pill" data-atk-act="ref">刷新</button><button type="button" class="atk-sm-pill" data-atk-act="cls">关闭</button></div>
      </div>${body}`;

    modal.querySelectorAll('[data-atk-days]').forEach((b) => {
      b.onclick = () => { statsDays = b.getAttribute('data-atk-days') === 'all' ? 'all' : Number(b.getAttribute('data-atk-days')); loadModal(modal); };
    });
    modal.querySelector('[data-atk-act="csv"]').onclick = exportCsv;
    modal.querySelector('[data-atk-act="ref"]').onclick = () => loadModal(modal);
    modal.querySelector('[data-atk-act="cls"]').onclick = closeStatsModal;
  };

  let statsLoadSeq = 0;
  const loadModal = async (modal) => {
    const seq = ++statsLoadSeq;
    renderStatsModal(modal, null, true);
    const data = await fetchStats(statsDays);
    if (modal.isConnected && seq === statsLoadSeq) renderStatsModal(modal, data, false);
  };

  const openStatsModal = () => {
    if (disposed || !IS_TOP_WINDOW || !document.body) return;
    if (!readSettings().rhythmStats) return;
    closeStatsModal();
    const bd = markNode(document.createElement('div'));
    bd.id = 'atk-stats-backdrop';
    bd.className = 'atk-stats-backdrop';
    const modal = markNode(document.createElement('div'));
    modal.id = 'atk-stats-modal';
    modal.className = 'atk-stats-modal';
    bd.appendChild(modal);
    bd.onclick = (e) => { if (e.target === bd) closeStatsModal(); };
    document.body.appendChild(bd);
    loadModal(modal);
  };

  // ==========================================================================
  // 右下角快捷控制胶囊 + 实时速度遥测胶囊 + 细粒度功能开关弹层
  // ==========================================================================
  // 将主题选择与 6 组扁平折叠卡片（对标 DSH 设置页）直接嵌进 Antigravity 系统设置页
  const openGroupState = { palette: true, ambient: false, stage: false, icons: false, stats: false, compat: false };
  const SLOT_SELECT_SPECS = [
    { key: 'ambientTheme', label: '氛围粒子' },
    { key: 'stageDecorTheme', label: '舞台与边角' },
    { key: 'iconTheme', label: '主题图标' },
  ];
  const GROUP_MASTER_KEYS = {
    ambient: ['ambientFx'],
    stage: ['eqDock', 'composerDecor'],
    icons: ['sidebarEq', 'workspaceVinyl', 'playStopBtn'],
    stats: ['liveMetricsPill', 'rhythmStats'],
  };
  const CARD_ICONS = {
    palette: '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 2.6a7.4 7.4 0 1 0 0 14.8c1.1 0 1.8-.65 1.8-1.5 0-.45-.18-.85-.4-1.18-.2-.3-.12-.82.38-.82h1.62a4 4 0 0 0 4-4C17.4 5.8 14.1 2.6 10 2.6Z"/><circle cx="6.7" cy="8.8" r="0.95" fill="currentColor" stroke="none"/><circle cx="9.6" cy="6.4" r="0.95" fill="currentColor" stroke="none"/><circle cx="13.1" cy="7.4" r="0.95" fill="currentColor" stroke="none"/></svg>',
    ambient: '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3v2.2M10 14.8V17M3 10h2.2M14.8 10H17M5.2 5.2l1.6 1.6M13.2 13.2l1.6 1.6M14.8 5.2l-1.6 1.6M6.8 13.2l-1.6 1.6"/><circle cx="10" cy="10" r="2.4"/></svg>',
    stage: '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.8" y="4.2" width="14.4" height="11.6" rx="2.6"/><path d="M6 8.5h8M6 11.8h5.2"/></svg>',
    icons: '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.2" y="3.2" width="5.4" height="5.4" rx="1.4"/><rect x="11.4" y="3.2" width="5.4" height="5.4" rx="1.4"/><rect x="3.2" y="11.4" width="5.4" height="5.4" rx="1.4"/><rect x="11.4" y="11.4" width="5.4" height="5.4" rx="1.4"/></svg>',
    stats: '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 15.8h13.6M5.2 12.6l3.2-3.4 2.8 2.4 3.8-4.8"/></svg>',
    compat: '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="2.6"/><path d="M10 3.2v1.6M10 15.2v1.6M3.2 10h1.6M15.2 10h1.6M5.2 5.2l1.1 1.1M13.7 13.7l1.1 1.1M14.8 5.2l-1.1 1.1M6.3 13.7l-1.1 1.1"/></svg>',
  };

  const ensureSettingsPanel = (force = true) => {
    if (disposed || !IS_TOP_WINDOW) return;
    const group = findNativeToggleGroup();
    if (!group) return;
    const hostCard = group.closest?.('.agy-card') || group.parentElement?.parentElement || group.parentElement;
    if (!hostCard) return;

    let panel = hostCard.querySelector('#atk-settings-panel');
    if (panel && !force) return;

    const buildSlotOptionsHtml = (selectedVal) => {
      const opts = [
        { v: 'follow', l: '跟随配色' },
        { v: 'native', l: ATK_NATIVE_THEME_META.name },
        ...BUNDLE.themes.map((t) => ({ v: t.id, l: t.name })),
      ];
      return opts.map((o) => `<option value="${esc(o.v)}"${selectedVal === o.v ? ' selected' : ''}>${esc(o.l)}</option>`).join('');
    };

    const syncPanelDom = (pEl) => {
      const st = readState();
      const cfg = readSettings();
      const activeTheme = findThemeById(st.themeId);
      const isNative = st.themeId === 'native' || !activeTheme;
      const activeId = isNative ? 'native' : activeTheme.id;
      const slots = getResolvedSlotIds(st, cfg);
      const activeLabel = isNative ? ATK_NATIVE_THEME_META.name : activeTheme.name;
      const depthVal = clampStep(cfg.paletteDepth, 0.2, 1.5, 0.1, 1.0);

      const verEl = pEl.querySelector('[data-atk-sp-status="1"]');
      if (verEl) verEl.textContent = `${activeLabel} · ${Math.round(depthVal * 100)}%`;

      pEl.querySelectorAll('[data-atk-pick-theme]').forEach((b) => {
        const on = b.getAttribute('data-atk-pick-theme') === activeId;
        b.setAttribute('data-active', on ? '1' : '0');
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });

      pEl.querySelectorAll('[data-atk-pick-mode]').forEach((b) => {
        b.setAttribute('data-active', st.mode === b.getAttribute('data-atk-pick-mode') ? '1' : '0');
      });

      const depthInp = pEl.querySelector('[data-atk-depth-range="1"]');
      if (depthInp) {
        const sv = String(depthVal);
        if (depthInp.value !== sv) depthInp.value = sv;
        depthInp.disabled = false;
      }
      const depthValEl = pEl.querySelector('[data-atk-depth-val="1"]');
      if (depthValEl) depthValEl.textContent = `${Math.round(depthVal * 100)}%`;
      pEl.querySelectorAll('[data-atk-depth-step]').forEach((sb) => {
        const dir = Number(sb.getAttribute('data-atk-depth-step')) || 0;
        sb.disabled = (dir < 0 ? depthVal <= 0.2 + 1e-6 : depthVal >= 1.5 - 1e-6);
      });

      const contrastVal = cfg.contrast === 'strong' ? 'strong' : 'default';
      pEl.querySelectorAll('[data-atk-contrast-btn]').forEach((b) => {
        b.setAttribute('data-active', b.getAttribute('data-atk-contrast-btn') === contrastVal ? '1' : '0');
      });

      let hasCustomSlot = false;
      for (const sp of SLOT_SELECT_SPECS) {
        const sel = pEl.querySelector(`[data-atk-slot-select="${sp.key}"]`);
        const curSlot = cfg[sp.key] || 'follow';
        if (curSlot !== 'follow') hasCustomSlot = true;
        if (sel && sel.value !== curSlot) sel.value = curSlot;
      }
      const resetSlotsBtn = pEl.querySelector('[data-atk-reset-slots="1"]');
      if (resetSlotsBtn) {
        resetSlotsBtn.style.display = hasCustomSlot ? '' : 'none';
      }

      const isPaletteOnly = FX_TOP_KEYS.every((k) => !cfg[k]);
      const isFullFx = FX_TOP_KEYS.every((k) => Boolean(cfg[k]));
      pEl.querySelectorAll('[data-atk-preset]').forEach((b) => {
        const mode = b.getAttribute('data-atk-preset');
        b.setAttribute('data-active', (mode === 'palette' ? isPaletteOnly : isFullFx) ? '1' : '0');
      });

      pEl.querySelectorAll('[data-atk-group-master]').forEach((sw) => {
        const gid = sw.getAttribute('data-atk-group-master');
        const keys = GROUP_MASTER_KEYS[gid] || [];
        const anyOn = keys.some((k) => Boolean(cfg[k]));
        sw.setAttribute('aria-checked', anyOn ? 'true' : 'false');
      });

      pEl.querySelectorAll('[data-atk-feat]').forEach((b) => {
        const k = b.getAttribute('data-atk-feat');
        const parentKey = b.getAttribute('data-atk-parent');
        const parentOff = Boolean(parentKey && !cfg[parentKey]);
        b.setAttribute('aria-checked', cfg[k] ? 'true' : 'false');
        b.disabled = parentOff;
      });
      pEl.querySelectorAll('[data-atk-sub-group]').forEach((g) => {
        const pk = g.getAttribute('data-atk-sub-group');
        g.classList.toggle('atk-is-disabled', !cfg[pk]);
      });
      pEl.querySelectorAll('[data-atk-btn-style]').forEach((b) => {
        const sk = b.getAttribute('data-atk-btn-style');
        b.setAttribute('data-active', cfg.playBtnStyle === sk ? '1' : '0');
        b.disabled = !cfg.playStopBtn || slots.iconId === 'none';
      });

      const ambientActive = Boolean(cfg.ambientFx) && slots.ambientId !== 'none';
      const slidersWrap = pEl.querySelector('.atk-sp-slider-list');
      if (slidersWrap) slidersWrap.classList.toggle('atk-is-disabled', !ambientActive);
      for (const sp of SLIDER_SPECS) {
        const curV = clampStep(cfg[sp.key], sp.min, sp.max, sp.step, sp.def);
        const inp = pEl.querySelector(`[data-atk-range="${sp.key}"]`);
        if (inp) {
          const sv = String(curV);
          if (inp.value !== sv) inp.value = sv;
          inp.disabled = !ambientActive;
        }
        const valEl = pEl.querySelector(`[data-atk-range-val="${sp.key}"]`);
        if (valEl) valEl.textContent = sp.fmt(curV);
        pEl.querySelectorAll(`[data-atk-step-key="${sp.key}"]`).forEach((sb) => {
          const dir = Number(sb.getAttribute('data-atk-step-dir')) || 0;
          sb.disabled = !ambientActive || (dir < 0 ? curV <= sp.min + 1e-6 : curV >= sp.max - 1e-6);
        });
      }

      pEl.querySelectorAll('[data-atk-group-card]').forEach((card) => {
        const gid = card.getAttribute('data-atk-group-card');
        const isOpen = openGroupState[gid] === true;
        card.setAttribute('data-open', isOpen ? '1' : '0');
        const toggle = card.querySelector('[data-atk-group-toggle]');
        if (toggle) toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        const bodyWrap = card.querySelector('.atk-sp-group-body-wrap');
        if (bodyWrap) {
          bodyWrap.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
          try { bodyWrap.inert = !isOpen; } catch {}
        }
      });

      const stageSubEl = pEl.querySelector('[data-atk-group-card="stage"] .atk-sp-card-sub');
      if (stageSubEl) {
        stageSubEl.textContent = slots.stageDecorId === 'native'
          ? '原生反重力无自带舞台，请在右侧下拉选择 5 套主题之一混搭'
          : '高清 Canvas 离屏绘制贴弧顶沿与边角场景，流式工作态自动平滑交叉淡入淡出';
      }

      const statsBtn = pEl.querySelector('[data-atk-open-stats="1"]');
      if (statsBtn) statsBtn.style.display = cfg.rhythmStats ? '' : 'none';
    };

    if (panel && panel.__atkBuilt) {
      syncPanelDom(panel);
      return;
    }
    if (!panel) {
      panel = markNode(document.createElement('div'));
      panel.id = 'atk-settings-panel';
      panel.className = 'atk-settings-panel';
      hostCard.appendChild(panel);
    }

    const st = readState();
    const cfg = readSettings();
    const activeTheme = findThemeById(st.themeId);
    const isNative = st.themeId === 'native' || !activeTheme;
    const activeId = isNative ? 'native' : activeTheme.id;
    const slots = getResolvedSlotIds(st, cfg);
    const activeLabel = isNative ? ATK_NATIVE_THEME_META.name : activeTheme.name;
    const isPaletteOnly = FX_TOP_KEYS.every((k) => !cfg[k]);
    const isFullFx = FX_TOP_KEYS.every((k) => Boolean(cfg[k]));
    const depthVal = clampStep(cfg.paletteDepth, 0.2, 1.5, 0.1, 1.0);
    const contrastVal = cfg.contrast === 'strong' ? 'strong' : 'default';
    const hasCustomSlot = SLOT_SELECT_SPECS.some((sp) => (cfg[sp.key] || 'follow') !== 'follow');

    const chevronSvg = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true"><path d="M6 3.5 L10.5 8 L6 12.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    const modeBtns = [
      { k: 'light', l: '浅色' }, { k: 'dark', l: '暗色' }, { k: 'auto', l: '跟随系统' },
    ].map((m) =>
      `<button type="button" class="atk-qp-mode-btn" data-atk-pick-mode="${m.k}" data-active="${st.mode === m.k ? '1' : '0'}">${m.l}</button>`
    ).join('');

    const contrastBtns = [
      { k: 'default', l: '默认' }, { k: 'strong', l: '强烈' },
    ].map((c) =>
      `<button type="button" class="atk-qp-mode-btn" data-atk-contrast-btn="${c.k}" data-active="${contrastVal === c.k ? '1' : '0'}">${c.l}</button>`
    ).join('');

    const allThemes = [...BUNDLE.themes, ATK_NATIVE_THEME_META];
    const themeCardsHtml = allThemes.map((t) => {
      const isOn = activeId === t.id;
      const iconHtml = t.iconSvg || PALETTE_ICON_SVG;
      const descText = t.description || '';
      return `
        <button type="button" class="atk-sp-theme-card" data-atk-pick-theme="${esc(t.id)}" data-active="${isOn ? '1' : '0'}" aria-pressed="${isOn ? 'true' : 'false'}" title="${esc(t.name + (descText ? '：' + descText : ''))}">
          <span class="atk-sp-theme-ico">${iconHtml}</span>
          <span class="atk-sp-theme-meta">
            <span class="atk-sp-theme-name">${esc(t.name)}</span>
            <span class="atk-sp-theme-desc">${esc(descText)}</span>
          </span>
        </button>
      `;
    }).join('');

    const sliderLabels = {
      ambientDensity: '氛围粒子密度',
      ambientScale: '氛围粒子大小',
      ambientSpeed: '氛围飘落速度',
      ambientOpacity: '氛围粒子深浅',
    };
    const slidersHtml = SLIDER_SPECS.map((sp) => {
      const curV = clampStep(cfg[sp.key], sp.min, sp.max, sp.step, sp.def);
      const lbl = sliderLabels[sp.key] || sp.label;
      return `
        <div class="atk-sp-row-item">
          <span class="atk-sp-row-label">${lbl}</span>
          <div class="atk-sp-range-wrap">
            <button type="button" class="atk-sp-step-btn" data-atk-step-key="${sp.key}" data-atk-step-dir="-1" aria-label="减小${lbl}">−</button>
            <input type="range" class="atk-sp-range" data-atk-range="${sp.key}" min="${sp.min}" max="${sp.max}" step="${sp.step}" value="${curV}" aria-label="${lbl}" />
            <button type="button" class="atk-sp-step-btn" data-atk-step-key="${sp.key}" data-atk-step-dir="1" aria-label="增大${lbl}">+</button>
            <span class="atk-sp-range-val" data-atk-range-val="${sp.key}">${sp.fmt(curV)}</span>
          </div>
        </div>
      `;
    }).join('');

    const renderSubControls = (parentKey) => {
      const subs = SUB_FEATURE_MAP[parentKey];
      if (!subs || subs.length === 0) return '';
      const rows = subs.map((s) => {
        if (s.type === 'style') {
          const segs = PLAY_BTN_STYLES.map((opt) =>
            `<button type="button" class="atk-qp-seg-btn" data-atk-btn-style="${opt.key}" data-active="${cfg.playBtnStyle === opt.key ? '1' : '0'}">${opt.label}</button>`
          ).join('');
          return `<div class="atk-qp-sub-row"><span>${s.label}</span><div class="atk-qp-seg">${segs}</div></div>`;
        }
        return `<div class="atk-qp-sub-row"><span>${s.label}</span><button type="button" class="atk-qp-switch atk-qp-switch-sm" data-atk-feat="${s.key}" data-atk-parent="${parentKey}" role="switch" aria-checked="${cfg[s.key] ? 'true' : 'false'}" aria-label="${s.label}"></button></div>`;
      }).join('');
      return `<div class="atk-qp-sub-group${cfg[parentKey] ? '' : ' atk-is-disabled'}" data-atk-sub-group="${parentKey}">${rows}</div>`;
    };

    const renderFeatCells = (keys) => keys.map((k) => {
      const f = FEATURE_META.find((m) => m.key === k);
      if (!f) return '';
      const subHtml = renderSubControls(f.key);
      const cls = subHtml ? 'atk-qp-cell atk-qp-cell-has-sub' : 'atk-qp-cell';
      return `<div class="${cls}"><div class="atk-qp-row"><span>${f.label}</span><button type="button" class="atk-qp-switch" data-atk-feat="${f.key}" role="switch" aria-checked="${cfg[f.key] ? 'true' : 'false'}" aria-label="${f.label}"></button></div>${subHtml}</div>`;
    }).join('');

    const renderCard = ({ id, icon, title, subtitle, rightHtml, bodyHtml }) => {
      const isOpen = openGroupState[id] === true;
      const bodyId = `atk-sp-grp-body-${id}`;
      return `
        <div class="atk-sp-card" data-atk-group-card="${id}" data-open="${isOpen ? '1' : '0'}">
          <div class="atk-sp-card-hdr">
            <button type="button" class="atk-sp-card-toggle" data-atk-group-toggle="${id}" aria-expanded="${isOpen ? 'true' : 'false'}" aria-controls="${bodyId}">
              <span class="atk-sp-card-icon">${icon}</span>
              <span class="atk-sp-card-title-wrap">
                <span class="atk-sp-card-title">${title}</span>
                <span class="atk-sp-card-sub">${subtitle}</span>
              </span>
            </button>
            <div class="atk-sp-card-actions">
              ${rightHtml || ''}
              <button type="button" class="atk-sp-chevron-btn" data-atk-group-toggle="${id}" aria-label="展开或收起${title}"><span class="atk-sp-chevron">${chevronSvg}</span></button>
            </div>
          </div>
          <div class="atk-sp-group-body-wrap" id="${bodyId}" role="region" aria-hidden="${isOpen ? 'false' : 'true'}"${isOpen ? '' : ' inert'}>
            <div class="atk-sp-group-body-inner">
              <div class="atk-sp-card-body">${bodyHtml}</div>
            </div>
          </div>
        </div>
      `;
    };

    const renderInlineSlotSelect = (slotKey, ariaLabel) => `
      <select class="atk-sp-slot-select atk-sp-slot-select-inline" data-atk-slot-select="${slotKey}" aria-label="${ariaLabel}">${buildSlotOptionsHtml(cfg[slotKey] || 'follow')}</select>
    `;

    const renderMasterSwitch = (gid, ariaLabel) => {
      const anyOn = (GROUP_MASTER_KEYS[gid] || []).some((k) => Boolean(cfg[k]));
      return `<button type="button" class="atk-qp-switch" data-atk-group-master="${gid}" role="switch" aria-checked="${anyOn ? 'true' : 'false'}" aria-label="${ariaLabel}"></button>`;
    };

    const statsEntry = `<button type="button" class="atk-qp-stats-btn" data-atk-open-stats="1" style="${cfg.rhythmStats ? '' : 'display:none'}"><span style="display:inline-flex;align-items:center;gap:6px">${STATS_ICON_SVG}<span>打开用量统计看板（Ctrl+Shift+M）</span></span><span id="atk-sp-today" style="font-size:11px;opacity:.85;">查看 →</span></button>`;

    const card1Body = `
      <div class="atk-sp-palette-toolbar">
        <button type="button" class="atk-sp-preset-btn" data-atk-reset-slots="1" style="${hasCustomSlot ? '' : 'display:none'}">槽位恢复跟随</button>
        <button type="button" class="atk-sp-preset-btn" data-atk-preset="palette" data-active="${isPaletteOnly ? '1' : '0'}">仅留配色</button>
        <button type="button" class="atk-sp-preset-btn" data-atk-preset="full" data-active="${isFullFx ? '1' : '0'}">恢复动效</button>
      </div>
      <div class="atk-sp-theme-grid">${themeCardsHtml}</div>
      <div class="atk-sp-row-list">
        <div class="atk-sp-row-item">
          <div class="atk-sp-row-info">
            <span class="atk-sp-row-title">配色深浅</span>
            <span class="atk-sp-row-desc">调低更趋近纯白/中性底色，调高增强主题色彩氛围与层次（默认 100%）</span>
          </div>
          <div class="atk-sp-range-wrap">
            <button type="button" class="atk-sp-step-btn" data-atk-depth-step="-1" aria-label="减小配色深浅">−</button>
            <input type="range" class="atk-sp-range" data-atk-depth-range="1" min="0.2" max="1.5" step="0.1" value="${depthVal}" aria-label="配色深浅" />
            <button type="button" class="atk-sp-step-btn" data-atk-depth-step="1" aria-label="增大配色深浅">+</button>
            <span class="atk-sp-range-val" data-atk-depth-val="1">${Math.round(depthVal * 100)}%</span>
          </div>
        </div>
        <div class="atk-sp-row-item">
          <div class="atk-sp-row-info">
            <span class="atk-sp-row-title">外观主题</span>
            <span class="atk-sp-row-desc">在亮色与暗色外观之间切换，或跟随系统深浅色</span>
          </div>
          <div class="atk-qp-mode-grid">${modeBtns}</div>
        </div>
        <div class="atk-sp-row-item">
          <div class="atk-sp-row-info">
            <span class="atk-sp-row-title">对比度</span>
            <span class="atk-sp-row-desc">增强文字、边框与侧栏层次的对比度（与 Antigravity 强烈对比度一致）</span>
          </div>
          <div class="atk-qp-mode-grid">${contrastBtns}</div>
        </div>
      </div>
    `;

    panel.innerHTML = [
      renderCard({
        id: 'palette',
        icon: CARD_ICONS.palette,
        title: '界面配色与默认搭配',
        subtitle: '点击下方 6 套推荐搭配一键整套切换；也可在下方氛围、舞台边饰与图标槽位中自由混搭',
        rightHtml: `<span class="atk-sp-ver" data-atk-sp-status="1">${esc(activeLabel)} · ${Math.round(depthVal * 100)}%</span>`,
        bodyHtml: card1Body,
      }),
      renderCard({
        id: 'ambient',
        icon: CARD_ICONS.ambient,
        title: '全屏主题氛围飘落特效',
        subtitle: '开启各主题专属的离屏缓存飘落特效与底部彩蛋巡游',
        rightHtml: `${renderInlineSlotSelect('ambientTheme', '氛围粒子主题槽位')}${renderMasterSwitch('ambient', '全屏主题氛围飘落特效总开关')}`,
        bodyHtml: `<div class="atk-sp-slider-list${cfg.ambientFx && slots.ambientId !== 'none' ? '' : ' atk-is-disabled'}">${slidersHtml}</div>`,
      }),
      renderCard({
        id: 'stage',
        icon: CARD_ICONS.stage,
        title: '输入框舞台与边饰',
        subtitle: '高清 Canvas 离屏绘制贴弧顶沿与边角场景，流式工作态自动平滑交叉淡入淡出',
        rightHtml: `${renderInlineSlotSelect('stageDecorTheme', '舞台与边角主题槽位')}${renderMasterSwitch('stage', '输入框舞台与边饰总开关')}`,
        bodyHtml: `<div class="atk-sp-group-grid">${renderFeatCells(['eqDock', 'composerDecor'])}</div>`,
      }),
      renderCard({
        id: 'icons',
        icon: CARD_ICONS.icons,
        title: '侧栏与交互图标',
        subtitle: '正在生成的会话在侧栏显示主题专属旋转图标与呼吸提示',
        rightHtml: `${renderInlineSlotSelect('iconTheme', '侧栏与交互图标主题槽位')}${renderMasterSwitch('icons', '侧栏与交互图标总开关')}`,
        bodyHtml: `<div class="atk-sp-group-grid">${renderFeatCells(['sidebarEq', 'workspaceVinyl', 'playStopBtn'])}</div>`,
      }),
      renderCard({
        id: 'stats',
        icon: CARD_ICONS.stats,
        title: '统计与遥测',
        subtitle: '关闭后仅保留主题皮肤，暂停会话日志归因与底栏胶囊',
        rightHtml: renderMasterSwitch('stats', '统计与遥测总开关'),
        bodyHtml: `<div class="atk-sp-group-grid">${renderFeatCells(['liveMetricsPill', 'rhythmStats', 'capsuleQuotaInfo', 'officialQuota'])}</div>${statsEntry}`,
      }),
      renderCard({
        id: 'compat',
        icon: CARD_ICONS.compat,
        title: '性能与兼容',
        subtitle: `当前版本 · v${esc(KIT_VERSION)}（已适配 Antigravity 2.41+）`,
        rightHtml: `<span class="atk-sp-ver-pill">v${esc(KIT_VERSION)}</span>`,
        bodyHtml: `<div class="atk-sp-group-grid">${renderFeatCells(['mergeContextRing', 'holidayAutoYield', 'completionSound', 'lowSpecMode', 'autoRelaunchOnUpgrade', 'nativeChinese'])}</div>`,
      }),
    ].join('');

    const commitSlider = (key, rawVal) => {
      const sp = SLIDER_SPECS.find((s) => s.key === key);
      if (!sp) return;
      const curCfg = readSettings();
      const val = clampStep(rawVal, sp.min, sp.max, sp.step, sp.def);
      if (Math.abs(val - clampStep(curCfg[key], sp.min, sp.max, sp.step, sp.def)) < 1e-6) return;
      const nextCfg = { ...curCfg, [key]: val };
      writeSettings(nextCfg);
      syncPanelDom(panel);
      if (typeof window.__ATK_EXTRAS_REFRESH__ === 'function') {
        try { window.__ATK_EXTRAS_REFRESH__(nextCfg); } catch {}
      }
    };

    const commitDepth = (rawVal) => {
      const curCfg = readSettings();
      const val = clampStep(rawVal, 0.2, 1.5, 0.1, 1.0);
      if (Math.abs(val - clampStep(curCfg.paletteDepth, 0.2, 1.5, 0.1, 1.0)) < 1e-6) return;
      writeSettings({ ...curCfg, paletteDepth: val });
      applyAll({ skipPanelRebuild: true });
      syncPanelDom(panel);
    };

    panel.querySelectorAll('[data-atk-pick-theme]').forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        const nextId = b.getAttribute('data-atk-pick-theme') || 'native';
        const cur = readState();
        writeState({ themeId: nextId, mode: cur.mode || 'auto' });
        writeSettings({ ...readSettings(), ambientTheme: 'follow', stageDecorTheme: 'follow', iconTheme: 'follow' });
        applyAll();
        setTimeout(() => { if (!disposed) ensureSettingsPanel(false); }, 60);
        setTimeout(() => { if (!disposed) ensureSettingsPanel(false); }, 240);
      };
    });

    panel.querySelectorAll('[data-atk-pick-mode]').forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        const cur = readState();
        const nextThemeId = cur.themeId || 'native';
        writeState({ themeId: nextThemeId, mode: b.getAttribute('data-atk-pick-mode') });
        applyAll();
        setTimeout(() => { if (!disposed) ensureSettingsPanel(false); }, 60);
        setTimeout(() => { if (!disposed) ensureSettingsPanel(false); }, 240);
      };
    });

    const depthInpEl = panel.querySelector('[data-atk-depth-range="1"]');
    if (depthInpEl) {
      depthInpEl.oninput = (e) => {
        e.stopPropagation();
        commitDepth(depthInpEl.value);
      };
    }
    panel.querySelectorAll('[data-atk-depth-step]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const dir = Number(btn.getAttribute('data-atk-depth-step')) || 0;
        if (!dir) return;
        const curV = clampStep(readSettings().paletteDepth, 0.2, 1.5, 0.1, 1.0);
        commitDepth(curV + dir * 0.1);
      };
    });

    panel.querySelectorAll('[data-atk-contrast-btn]').forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        const cVal = b.getAttribute('data-atk-contrast-btn') === 'strong' ? 'strong' : 'default';
        writeSettings({ ...readSettings(), contrast: cVal });
        applyAll();
      };
    });

    panel.querySelectorAll('[data-atk-slot-select]').forEach((sel) => {
      sel.onclick = (e) => { e.stopPropagation(); };
      sel.onchange = (e) => {
        e.stopPropagation();
        const k = sel.getAttribute('data-atk-slot-select');
        writeSettings({ ...readSettings(), [k]: sel.value || 'follow' });
        applyAll();
      };
    });

    const resetSlotsBtnEl = panel.querySelector('[data-atk-reset-slots="1"]');
    if (resetSlotsBtnEl) {
      resetSlotsBtnEl.onclick = (e) => {
        e.stopPropagation();
        writeSettings({ ...readSettings(), ambientTheme: 'follow', stageDecorTheme: 'follow', iconTheme: 'follow' });
        applyAll();
      };
    }

    panel.querySelectorAll('[data-atk-group-master]').forEach((sw) => {
      sw.onclick = (e) => {
        e.stopPropagation();
        const gid = sw.getAttribute('data-atk-group-master');
        const keys = GROUP_MASTER_KEYS[gid] || [];
        if (keys.length === 0) return;
        const curCfg = readSettings();
        const anyOn = keys.some((k) => Boolean(curCfg[k]));
        const nextCfg = { ...curCfg };
        for (const k of keys) nextCfg[k] = !anyOn;
        writeSettings(nextCfg);
        applyAll();
      };
    });

    panel.querySelectorAll('[data-atk-group-toggle]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const gid = btn.getAttribute('data-atk-group-toggle');
        openGroupState[gid] = !(openGroupState[gid] === true);
        syncPanelDom(panel);
      };
    });

    panel.querySelectorAll('[data-atk-preset]').forEach((b) => {
      b.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); };
      b.onclick = (e) => {
        e.stopPropagation();
        const wantOn = b.getAttribute('data-atk-preset') !== 'palette';
        const curCfg = readSettings();
        const nextCfg = { ...curCfg };
        for (const k of FX_TOP_KEYS) nextCfg[k] = wantOn;
        if (!wantOn) nextCfg.completionSound = false;
        writeSettings(nextCfg);
        applyAll();
      };
    });

    panel.querySelectorAll('[data-atk-range]').forEach((inp) => {
      inp.oninput = (e) => {
        e.stopPropagation();
        commitSlider(inp.getAttribute('data-atk-range'), inp.value);
      };
    });

    panel.querySelectorAll('[data-atk-step-key]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const key = btn.getAttribute('data-atk-step-key');
        const dir = Number(btn.getAttribute('data-atk-step-dir')) || 0;
        const sp = SLIDER_SPECS.find((s) => s.key === key);
        if (!sp || !dir) return;
        const curV = clampStep(readSettings()[key], sp.min, sp.max, sp.step, sp.def);
        commitSlider(key, curV + dir * sp.step);
      };
    });

    panel.querySelectorAll('[data-atk-btn-style]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const styleVal = btn.getAttribute('data-atk-btn-style');
        const curCfg = readSettings();
        const nextCfg = { ...curCfg, playBtnStyle: styleVal };
        writeSettings(nextCfg);
        applyAll();
      };
    });

    panel.querySelectorAll('[data-atk-feat]').forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        if (b.disabled) return;
        const k = b.getAttribute('data-atk-feat');
        const curCfg = readSettings();
        const nextCfg = { ...curCfg, [k]: !curCfg[k] };
        writeSettings(nextCfg);
        applyAll();
      };
    });
    syncPanelDom(panel);

    const statsBtn = panel.querySelector('[data-atk-open-stats="1"]');
    if (statsBtn) {
      statsBtn.onclick = (e) => {
        e.stopPropagation();
        openStatsModal();
      };
    }

    if (BUNDLE.statsUrl) {
      fetchStats(30).then((d) => {
        const el = document.getElementById('atk-sp-today');
        if (el && d && d.ok && d.today) {
          el.textContent = `今日 ${fmtTok(d.today.totalTokens)} tok →`;
        }
      });
    }
    panel.__atkBuilt = true;
  };

  const fmtCtxCeiling = (n) => (n >= 1e6 ? `${Number((n / 1e6).toFixed(1))}M` : `${Math.round(n / 1e3)}k`);

  const clearLiveCardState = () => {
    const card = document.getElementById('atk-live-card');
    if (card) card.remove();
    if (document.documentElement) document.documentElement.removeAttribute('data-atk-live-card-open');
  };

  const removeLiveCard = () => {
    liveCardPinned = false;
    if (liveCardHideTimer) { clearTimeout(liveCardHideTimer); liveCardHideTimer = 0; }
    clearLiveCardState();
  };

  const scheduleHideLiveCard = () => {
    if (liveCardPinned) return;
    if (liveCardHideTimer) clearTimeout(liveCardHideTimer);
    liveCardHideTimer = setTimeout(() => {
      liveCardHideTimer = 0;
      if (liveCardPinned) return;
      clearLiveCardState();
    }, 140);
  };

  const positionLiveCard = (card) => {
    const bar = document.getElementById('atk-dock-bar');
    if (!bar || !card) return;
    const r = bar.getBoundingClientRect();
    const maxW = Math.max(260, window.innerWidth - 20);
    const cardW = Math.min(maxW, Math.round(r.width));
    const leftPx = Math.max(10, Math.min(window.innerWidth - cardW - 10, Math.round(r.left + (r.width - cardW) / 2)));
    card.style.width = `${cardW}px`;
    card.style.left = `${leftPx}px`;
    card.style.bottom = `${Math.max(36, Math.round(window.innerHeight - r.top + 8))}px`;
    card.style.maxHeight = `${Math.max(180, Math.round(r.top - 16))}px`;
    card.style.overflowY = 'auto';
  };

  const renderLiveCardHtml = (d, themeIconSvg) => {
    const cardIcon = `<span class="atk-title-icon">${themeIconSvg || PALETTE_ICON_SVG}</span>`;
    if (!d || !d.ok || !d.hasSession) {
      return `<div class="atk-lc-head"><span class="atk-lc-title">${cardIcon}<span>当前轮次</span></span><span class="atk-lc-meta">待机中</span></div><div style="padding:10px 0;text-align:center;color:var(--atk-text4)">${d && d.sqliteAvailable === false ? "当前 Node 版本不支持内置 SQLite（需 Node 22.13+）" : "新建对话尚未产生遥测数据，发送首条消息后自动更新"}</div>`;
    }
    const t = d.turn || {};
    const fmtInt = (v) => Number(v || 0).toLocaleString('en-US');
    const isStreaming = document.documentElement?.getAttribute('data-atk-streaming') === '1';
    const turnCacheVal = Number(t.cacheRate || 0);
    const turnCacheStr = turnCacheVal.toFixed(2);
    const sessCacheStr = Number(d.cacheHitRate || 0).toFixed(2);
    return `
      <div class="atk-lc-head">
        <span class="atk-lc-title">${cardIcon}<span>当前轮次</span>${isStreaming ? '<span class="atk-lc-streaming">生成中</span>' : ''}</span>
        <span class="atk-lc-meta">第${d.turns}轮 总${d.calls}步 共耗时${d.totalDurSec}s</span>
      </div>
      <div class="atk-lc-row">
        <span class="atk-lc-lbl">生成速度</span>
        <span class="atk-lc-val">流式 ${t.streamSpeedTps || 0} tok/s <span class="atk-lc-sep">|</span> 端到端 ${t.e2eSpeedTps || 0} tok/s</span>
      </div>
      <div class="atk-lc-row">
        <span class="atk-lc-lbl">响应耗时</span>
        <span class="atk-lc-val">TTFT ${t.ttftSec || 0}s <span class="atk-lc-sep">|</span> 流式 ${t.streamSec || 0}s <span class="atk-lc-sep">|</span> 总计 ${d.totalDurSec}s</span>
      </div>
      <div class="atk-lc-row">
        <span class="atk-lc-lbl">本轮净增</span>
        <span class="atk-lc-val">+${fmtTok(t.netNewTok)} <span class="atk-lc-badge${turnCacheVal < 50 ? ' atk-lc-badge--low' : ''}">缓存率 ${turnCacheStr}%</span></span>
      </div>
      <div class="atk-lc-row">
        <span class="atk-lc-lbl">输出比例</span>
        <span class="atk-lc-ratio">
          <span style="color:var(--atk-accent)">思考链 ${t.thinkPct || 0}%</span>
          <span class="atk-lc-ratio-bar"><span class="atk-lc-ratio-think" style="width:${t.thinkPct || 0}%"></span></span>
          <span style="color:var(--atk-gold)">正文/工具 ${t.respPct ?? 100}%</span>
        </span>
      </div>
      <div class="atk-lc-divider"></div>
      <div class="atk-lc-total-row">
        <span>Token 用量</span>
        <span>${fmtInt(d.totalTokens)} tok</span>
      </div>
      <div class="atk-lc-row"><span class="atk-lc-lbl">缓存命中</span><span class="atk-lc-gold">${sessCacheStr}%</span></div>
      <div class="atk-lc-row"><span class="atk-lc-lbl">未缓存输入</span><span class="atk-lc-val">${fmtInt(d.totalIn)} tok</span></div>
      <div class="atk-lc-row"><span class="atk-lc-lbl">缓存读取</span><span class="atk-lc-val">${fmtInt(d.totalCache)} tok</span></div>
      <div class="atk-lc-row"><span class="atk-lc-lbl">输出</span><span class="atk-lc-val">${fmtInt(d.totalOut)} tok</span></div>
      ${(() => {
        const cfg = readSettings();
        if (!cfg.capsuleQuotaInfo) return '';
        const qList = officialQuotaCache?.quotas || [];
        const renderQuotaRing = (pct) => {
          const p = Math.max(0, Math.min(100, Number(pct || 0)));
          const c = 47.12;
          const off = (c * (1 - p / 100)).toFixed(2);
          const col = p < 20 ? 'var(--atk-accent-deep, #C20C0C)' : (p < 50 ? 'var(--atk-gold, #B87014)' : 'var(--atk-accent, var(--primary, #1A73E8))');
          return `<svg viewBox="0 0 20 20" width="15" height="15"><circle cx="10" cy="10" r="7.5" fill="none" stroke="var(--atk-bg3, var(--muted, rgba(128,128,128,0.2)))" stroke-width="2.2"/><circle cx="10" cy="10" r="7.5" fill="none" stroke="${col}" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${off}" transform="rotate(-90 10 10)"/></svg>`;
        };
        const bodyHtml = qList.length > 0
          ? `<div class="atk-lc-quota-grid">${qList.slice(0, 4).map((g) => `
              <div class="atk-lc-quota-card">
                <div class="atk-lc-quota-group">${esc(g.group || g.title || '模型额度')}</div>
                ${g.items.slice(0, 3).map((it) => `
                  <div class="atk-lc-quota-item">
                    <div class="atk-lc-quota-l">
                      <span class="atk-lc-quota-k">${esc(it.label)}</span>
                      <span class="atk-lc-quota-reset">${esc(it.resetText || (it.pct >= 100 ? '满额可用' : '实时可用'))}</span>
                    </div>
                    <div class="atk-lc-quota-r">
                      <span>${it.pct}%</span>
                      ${renderQuotaRing(it.pct)}
                    </div>
                  </div>`).join('')}
              </div>`).join('')}</div>`
          : `<div class="atk-lc-quota-empty">${quotaProbing ? '正在自动读取官方实时额度…' : '悬停查看将自动同步官方额度'}</div>`;
        const quotaRefTs = officialQuotaCache?.quotaTs || (qList.length > 0 ? (officialQuotaCache?.ts || 0) : 0);
        const ageSec = quotaRefTs ? Math.max(0, Math.round((Date.now() - quotaRefTs) / 1000)) : -1;
        const syncLabel = quotaProbing
          ? '更新中…'
          : (ageSec < 0 ? '自动同步' : (ageSec < 15 ? '刚刚更新' : (ageSec < 60 ? `${ageSec}秒前` : `${Math.floor(ageSec / 60)}分钟前`)));
        return `
          <div class="atk-lc-quota">
            <div class="atk-lc-quota-head">
              <span class="atk-lc-quota-title">模型额度</span>
              <button type="button" class="atk-lc-quota-sync" data-atk-sync-quota="1" title="悬停自动刷新，点击可立即重读">${syncLabel}</button>
            </div>
            ${bodyHtml}
          </div>`;
      })()}
      ${(() => {
        const cfg = readSettings();
        const oCtx = cfg.mergeContextRing ? officialQuotaCache?.context : null;
        const pctVal = oCtx && Number.isFinite(oCtx.pct) ? oCtx.pct : Number(d.ctxPct || 0);
        const pctClamped = Math.max(0, Math.min(100, pctVal));
        const ctxText = oCtx && oCtx.usedText && oCtx.maxText
          ? `${esc(oCtx.usedText)} / ${esc(oCtx.maxText)} (${pctVal}%)`
          : `${fmtTok(d.ctxTok)}/${fmtCtxCeiling(d.maxCtx)} (${pctVal}%)`;
        const breakdownHtml = oCtx && (oCtx.systemTools || oCtx.conversation || oCtx.remaining)
          ? `<div class="atk-lc-ctx-breakdown">
              ${oCtx.systemTools ? `<span><i class="atk-lc-ctx-dot" style="background:var(--atk-accent-deep, var(--primary, #1557B0))"></i>指令与工具 ${esc(oCtx.systemTools)}</span>` : ''}
              ${oCtx.conversation ? `<span><i class="atk-lc-ctx-dot" style="background:var(--atk-accent, var(--primary, #1A73E8))"></i>对话 ${esc(oCtx.conversation)}</span>` : ''}
              ${oCtx.remaining ? `<span><i class="atk-lc-ctx-dot" style="background:var(--atk-bg3, var(--muted, rgba(128,128,128,0.28)))"></i>剩余 ${esc(oCtx.remaining)}</span>` : ''}
            </div>`
          : '';
        return `
          <div class="atk-lc-foot">
            <div class="atk-lc-foot-top">
              <span class="atk-lc-ctx">
                <span class="atk-lc-ctx-track"><span class="atk-lc-ctx-fill" style="width:${pctClamped}%"></span></span>
                <span class="atk-lc-gold">${ctxText}</span>
              </span>
              <span class="atk-lc-meta">${d.turns} 轮 / ${d.calls} 步 · 均速 ${d.avgSpeedTps} tok/s</span>
            </div>
            ${breakdownHtml}
          </div>`;
      })()}
    `;
  };

  const showLiveCard = () => {
    if (disposed || !document.body || !readSettings().liveMetricsPill) return;
    if (liveCardHideTimer) { clearTimeout(liveCardHideTimer); liveCardHideTimer = 0; }
    let card = document.getElementById('atk-live-card');
    if (!card) {
      card = markNode(document.createElement('div'));
      card.id = 'atk-live-card';
      card.className = 'atk-live-card';
      card.addEventListener('mouseenter', () => {
        if (liveCardHideTimer) { clearTimeout(liveCardHideTimer); liveCardHideTimer = 0; }
      });
      card.addEventListener('mouseleave', scheduleHideLiveCard);
      document.body.appendChild(card);
    }
    if (document.documentElement) document.documentElement.setAttribute('data-atk-live-card-open', '1');
    const refreshCardView = (dataObj) => {
      if (!card.isConnected) return;
      const _sl = getResolvedSlotIds();
      const _im = getThemeMetaById(_sl.iconId);
      const _svg = (_im && _im.iconSvg) || PALETTE_ICON_SVG;
      const nextHtml = renderLiveCardHtml(dataObj, _svg);
      if (card.__atkLastHtml !== nextHtml) {
        card.__atkLastHtml = nextHtml;
        card.innerHTML = nextHtml;
        const syncBtn = card.querySelector('[data-atk-sync-quota="1"]');
        if (syncBtn) {
          syncBtn.onclick = (e) => {
            e.stopPropagation();
            syncBtn.textContent = '更新中…';
            probeOfficialQuotaSilently({ force: true }).then((ok) => {
              card.__atkLastHtml = '';
              refreshCardView(lastLiveData);
              updateLivePillText();
              if (!ok) {
                const sb = card.querySelector('[data-atk-sync-quota="1"]');
                if (sb) sb.textContent = '本地额度接口未就绪 · 重试';
              }
            });
          };
        }
      }
      positionLiveCard(card);
    };
    card.__atkRefreshView = refreshCardView;
    refreshCardView(lastLiveData);
    const cfgNow = readSettings();
    if (cfgNow.capsuleQuotaInfo || cfgNow.mergeContextRing) {
      const syncBtn = card.querySelector('[data-atk-sync-quota="1"]');
      const qTsNow = officialQuotaCache?.quotaTs || 0;
      if (syncBtn && (officialQuotaStale || !qTsNow || (Date.now() - qTsNow) >= 4000)) {
        syncBtn.textContent = '更新中…';
      }
      probeOfficialQuotaSilently({ maxAgeMs: 4000 }).then((ok) => {
        if (card.isConnected) {
          refreshCardView(lastLiveData);
          if (!ok) {
            const sb = card.querySelector('[data-atk-sync-quota="1"]');
            if (sb) sb.textContent = '未同步 · 点击重试';
          }
        }
      });
    }
    fetchLive().then((fresh) => {
      if (card.isConnected && fresh) {
        refreshCardView(fresh);
      }
    });
  };

  let lastPillMetricsHtml = '';
  let lastPillIdle = false;
  let lastLiveFetchAt = 0;
  let lastStreamingAt = 0;

  const updateLivePillText = async (forceFetch = false) => {
    const pill = document.getElementById('atk-live-pill');
    if (!pill || document.hidden || !readSettings().liveMetricsPill) return;
    const epoch = liveEpoch;
    const cidAtStart = getCurrentConversationId();
    const now = Date.now();
    const isStreaming = document.documentElement?.getAttribute('data-atk-streaming') === '1';
    if (isStreaming) lastStreamingAt = now;
    const cardOpen = Boolean(document.getElementById('atk-live-card'));
    // 纯空闲且未打开详情卡时自动放宽到 12s 轮询；流式期/流式刚结束 20s 内/悬停卡片时保持 4s 高灵敏
    if (!forceFetch && !isStreaming && !cardOpen && (now - lastStreamingAt > 20000) && (now - lastLiveFetchAt < 11500)) {
      return;
    }
    lastLiveFetchAt = now;
    const d = await fetchLive();
    if (disposed || epoch !== liveEpoch || getCurrentConversationId() !== cidAtStart) return;
    if (!pill.isConnected) return;
    // 网络失败/被取消时保留当前显示，避免旧请求把新会话内容误刷成“待机中”
    if (d === null) return;
    if (!d.ok || !d.hasSession) {
      if (!lastPillIdle) {
        lastPillIdle = true;
        lastPillMetricsHtml = '';
        pill.innerHTML = `<span class="atk-live-dot"></span><span>待机中</span>`;
      }
      return;
    }
    lastPillIdle = false;
    const spd = d.turn && d.turn.streamSpeedTps > 0 ? Math.round(d.turn.streamSpeedTps) : Math.round(d.avgSpeedTps || 0);
    const avgSpd = Math.round(d.avgSpeedTps || 0);
    const oCtx = readSettings().mergeContextRing ? officialQuotaCache?.context : null;
    const rawPct = oCtx && Number.isFinite(oCtx.pct) ? oCtx.pct : Number(d.ctxPct || 0);
    const pctNum = Math.max(0, Math.min(100, rawPct));
    const ringColor = pctNum >= 90 ? 'var(--atk-accent-deep, #C20C0C)' : (pctNum >= 70 ? 'var(--atk-gold, #F59E0B)' : 'var(--atk-accent, #EC4141)');
    const ringC = (2 * Math.PI * 10.5).toFixed(2);
    const ringOff = (2 * Math.PI * 10.5 * (1 - pctNum / 100)).toFixed(2);
    const _pillSlots = getResolvedSlotIds();
    const curIconMeta = getThemeMetaById(_pillSlots.iconId);
    const coreThemeKey = `${curIconMeta ? curIconMeta.id : 'none'}|${curIconMeta ? (curIconMeta.iconMotion || 'sway') : 'sway'}`;
    const coreSvg = (curIconMeta && curIconMeta.iconSvg) ? curIconMeta.iconSvg : PALETTE_ICON_SVG;
    const motionCls = (curIconMeta && curIconMeta.iconMotion === 'spin') ? 'atk-icon-spin' : 'atk-icon-sway';
    const sep = '<span class="atk-live-sep">·</span>';
    const metricsHtml = `<span>${spd} tok/s</span>${sep}<span>${d.turns}轮 ${d.calls}步</span>${sep}<span>均 ${avgSpd} tok/s</span>${sep}<span>${fmtTok(d.totalTokens)} tok</span>${sep}<span>缓存 ${Number(d.cacheHitRate || 0).toFixed(2)}%</span>`;
    // 复用 .atk-qc-core 节点避免每 4 秒轮询重建 DOM 导致雪花/唱片旋转角度跳回 0°
    let ctxGroup = pill.querySelector(':scope > .atk-dock-ctx-group');
    let metricsBox = pill.querySelector(':scope > .atk-live-metrics');
    if (!ctxGroup || !metricsBox) {
      const iconHtml = `<span class="atk-qc-disc"><svg viewBox="0 0 24 24" width="18" height="18" fill="none"><circle cx="12" cy="12" r="10.5" stroke="var(--atk-border2, #D8CFD3)" stroke-width="1.8" opacity="0.52"/><circle data-atk-ring-prog="1" cx="12" cy="12" r="10.5" stroke="${ringColor}" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="${ringC}" stroke-dashoffset="${ringOff}" transform="rotate(-90 12 12)"/></svg><span class="atk-qc-core ${motionCls}" data-atk-core-key="${coreThemeKey}">${coreSvg}</span></span>`;
      lastPillMetricsHtml = metricsHtml;
      pill.innerHTML = `<span class="atk-dock-ctx-group">${iconHtml}<b data-atk-ring-pct="1" style="color:${ringColor}">${pctNum}%</b>${sep}</span><span class="atk-live-metrics" style="display:contents">${metricsHtml}</span>`;
    } else {
      const prog = ctxGroup.querySelector('[data-atk-ring-prog="1"]');
      if (prog) {
        prog.setAttribute('stroke', ringColor);
        prog.setAttribute('stroke-dasharray', ringC);
        prog.setAttribute('stroke-dashoffset', ringOff);
      }
      const pctEl = ctxGroup.querySelector('[data-atk-ring-pct="1"]');
      if (pctEl) {
        pctEl.style.color = ringColor;
        pctEl.textContent = `${pctNum}%`;
      }
      const coreEl = ctxGroup.querySelector('.atk-qc-core');
      if (coreEl && coreEl.getAttribute('data-atk-core-key') !== coreThemeKey) {
        coreEl.setAttribute('data-atk-core-key', coreThemeKey);
        coreEl.className = `atk-qc-core ${motionCls}`;
        coreEl.innerHTML = coreSvg;
      }
      if (lastPillMetricsHtml !== metricsHtml) {
        lastPillMetricsHtml = metricsHtml;
        metricsBox.innerHTML = metricsHtml;
      }
    }
    const turnSig = `${d.cid || ''}:${d.turns || 0}:${d.calls || 0}`;
    if (lastKnownTurnSig && turnSig !== lastKnownTurnSig) {
      officialQuotaStale = true;
      const cfgQ = readSettings();
      if (IS_TOP_WINDOW && !isStreaming && !document.hidden && (cfgQ.capsuleQuotaInfo || cfgQ.mergeContextRing)) {
        const lastQTs = officialQuotaCache?.quotaTs || 0;
        if (!quotaProbing && (Date.now() - lastQTs) >= 12000) {
          if (autoQuotaTimer) clearTimeout(autoQuotaTimer);
          autoQuotaTimer = setTimeout(() => {
            autoQuotaTimer = 0;
            if (disposed || document.hidden || quotaProbing) return;
            if (document.documentElement?.getAttribute('data-atk-streaming') === '1') return;
            probeOfficialQuotaSilently({ maxAgeMs: 12000 }).then((ok) => {
              if (!ok) return;
              const openCard = document.getElementById('atk-live-card');
              if (openCard && openCard.isConnected && typeof openCard.__atkRefreshView === 'function') {
                openCard.__atkRefreshView(lastLiveData);
              }
            });
          }, 1600);
        }
      }
    }
    lastKnownTurnSig = turnSig;
    const card = document.getElementById('atk-live-card');
    if (card && card.isConnected) {
      if (typeof card.__atkRefreshView === 'function') {
        card.__atkRefreshView(d);
      } else {
        const theme = findThemeById(readState().themeId);
        card.innerHTML = renderLiveCardHtml(d, (theme && theme.iconSvg) || '');
        positionLiveCard(card);
      }
    }
  };

  let dockAlignTimer = 0;
  let dockRemoveTimer = 0;
  let lastDockGeomKey = '';
  let cachedPrimaryComposer = null;
  let dockResizeObs = null;
  let dockObservedComposer = null;

  const getPrimaryComposerWithRect = () => {
    if (cachedPrimaryComposer && cachedPrimaryComposer.isConnected) {
      const r = cachedPrimaryComposer.getBoundingClientRect();
      if (r.width >= 160 && r.height >= 24 && r.bottom > 0 && r.top < window.innerHeight) {
        return { el: cachedPrimaryComposer, rect: r };
      }
    }
    cachedPrimaryComposer = document.querySelector(
      '#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer'
    );
    if (!cachedPrimaryComposer) return null;
    const r = cachedPrimaryComposer.getBoundingClientRect();
    return { el: cachedPrimaryComposer, rect: r };
  };
  const getPrimaryComposer = () => {
    const found = getPrimaryComposerWithRect();
    return found ? found.el : null;
  };

  // 将胶囊精准锚定在主对话框正下方居中（单次 getBoundingClientRect + 几何脏检查 + 输入框引用复用，零冗余回流）
  const positionDockBar = () => {
    const bar = document.getElementById('atk-dock-bar');
    if (!bar) return;
    const found = getPrimaryComposerWithRect();
    if (found) {
      const r = found.rect;
      if (r.width >= 160 && r.height >= 24 && r.bottom > 0 && r.top < window.innerHeight) {
        if (dockRemoveTimer) { clearTimeout(dockRemoveTimer); dockRemoveTimer = 0; }
        const cx = Math.round(r.left + r.width / 2);
        const unifiedW = Math.min(520, Math.max(260, Math.round(r.width - 48)));
        const topPx = Math.min(Math.round(r.bottom), Math.max(8, window.innerHeight - 28));
        const geomKey = `1|${cx}|${unifiedW}|${topPx}`;
        if (lastDockGeomKey !== geomKey) {
          lastDockGeomKey = geomKey;
          bar.style.display = 'flex';
          bar.style.width = `${unifiedW}px`;
          bar.style.maxWidth = `${unifiedW}px`;
          bar.style.left = `${cx}px`;
          bar.style.top = `${topPx}px`;
          bar.style.bottom = 'auto';
          bar.style.transform = 'translateX(-50%)';
        }
        if (document.documentElement && document.documentElement.getAttribute('data-atk-has-dock') !== '1') {
          document.documentElement.setAttribute('data-atk-has-dock', '1');
        }
        if (typeof ResizeObserver === 'function') {
          if (!dockResizeObs) {
            dockResizeObs = new ResizeObserver(() => { if (!disposed) positionDockBar(); });
          }
          if (dockObservedComposer !== found.el) {
            try {
              dockResizeObs.disconnect();
              dockResizeObs.observe(found.el);
              dockObservedComposer = found.el;
            } catch {}
          }
        }
        return;
      }
    }
    // 非对话页隐藏底栏；对 data-atk-has-dock 延迟 700ms 移除，防止切会话重挂载瞬间输入框高度跳变
    if (lastDockGeomKey !== '0') {
      lastDockGeomKey = '0';
      bar.style.display = 'none';
    }
    removeLiveCard();
    if (!dockRemoveTimer) {
      dockRemoveTimer = setTimeout(() => {
        dockRemoveTimer = 0;
        if (!disposed && document.documentElement && bar.style.display === 'none') {
          document.documentElement.removeAttribute('data-atk-has-dock');
        }
      }, 700);
    }
  };

  let dockFixSeq = 0;
  let dockFollowTimers = [];
  let dockFollowRaf = 0;
  const scheduleDockFollow = () => {
    dockFixSeq += 1;
    const seq = dockFixSeq;
    if (dockFollowRaf) { cancelAnimationFrame(dockFollowRaf); dockFollowRaf = 0; }
    for (const t of dockFollowTimers) clearTimeout(t);
    dockFollowTimers = [];
    const run = () => { if (!disposed && seq === dockFixSeq) positionDockBar(); };
    dockFollowRaf = requestAnimationFrame(() => { dockFollowRaf = 0; run(); });
    for (const ms of [50, 120, 240, 450, 700, 1000, 1500]) {
      dockFollowTimers.push(setTimeout(run, ms));
    }
  };
  const handleConversationChange = (cid) => {
    if (disposed || cid === lastLiveCid) return;
    lastLiveCid = cid;
    lastLiveData = null;
    cachedPrimaryComposer = null;
    liveEpoch += 1;
    if (liveAbortController) { try { liveAbortController.abort(); } catch {} }
    liveAbortController = typeof AbortController === 'function' ? new AbortController() : null;
    officialQuotaStale = true;
    if (officialQuotaCache && officialQuotaCache.context) {
      officialQuotaCache = { ...officialQuotaCache, context: null };
    }
    lastPillMetricsHtml = '';
    lastPillIdle = false;
    lastLiveFetchAt = 0;
    lastKnownTurnSig = '';
    if (typeof window.__ATK_EXTRAS_REFRESH__ === 'function') {
      try { window.__ATK_EXTRAS_REFRESH__({ conversationChanged: true, cid }); } catch {}
    }
    const epochAtSwitch = liveEpoch;
    // 等 React 完成新会话的上下文圆环渲染后再读取 aria-label，避免把旧会话的圆环百分比写回缓存
    setTimeout(() => {
      if (!disposed && epochAtSwitch === liveEpoch) tagOfficialContextRing(false);
    }, 180);
    // 新会话数据若超过 140ms 仍未返回，再显示占位；快响应时不闪“读取中”
    if (pendingPillTimer) clearTimeout(pendingPillTimer);
    pendingPillTimer = setTimeout(() => {
      pendingPillTimer = 0;
      if (disposed || epochAtSwitch !== liveEpoch || lastLiveData) return;
      const pill = document.getElementById('atk-live-pill');
      if (!pill || !pill.isConnected) return;
      lastPillMetricsHtml = '';
      lastPillIdle = false;
      pill.innerHTML = `<span class="atk-live-dot"></span><span>读取中…</span>`;
    }, 140);
    updateLivePillText(true);
    // 会话切换时输入框通常会在几帧内重建/改高度；新会话页的建议区也会把输入框顶上去。
    // 用 1.5s 的渐进重排覆盖这段布局稳定期，最终仍由 ResizeObserver + 2s 兜底。
    scheduleDockFollow();
  };

  const ensureDockBar = (theme, polarity, settings) => {
    if (!IS_TOP_WINDOW || !document.body) return;
    let bar = document.getElementById('atk-dock-bar');
    if (!settings.liveMetricsPill) {
      if (bar) bar.remove();
      lastDockGeomKey = '';
      removeLiveCard();
      if (liveTimerId) { clearInterval(liveTimerId); liveTimerId = 0; }
      if (dockAlignTimer) { clearInterval(dockAlignTimer); dockAlignTimer = 0; }
    if (dockRemoveTimer) { clearTimeout(dockRemoveTimer); dockRemoveTimer = 0; }
    if (modalClearTimer) { clearTimeout(modalClearTimer); modalClearTimer = 0; }
      if (document.documentElement) document.documentElement.removeAttribute('data-atk-has-dock');
      return;
    }
    if (document.documentElement) document.documentElement.setAttribute('data-atk-has-dock', '1');
    if (!bar) {
      bar = markNode(document.createElement('div'));
      bar.id = 'atk-dock-bar';
      bar.className = 'atk-dock-bar';
      lastDockGeomKey = '';
      document.body.appendChild(bar);
    }

    let livePill = document.getElementById('atk-live-pill');
    if (!livePill) {
      livePill = markNode(document.createElement('button'));
      livePill.id = 'atk-live-pill';
      livePill.type = 'button';
      livePill.className = 'atk-live-pill';
      livePill.innerHTML = `<span class="atk-qc-disc">${(theme && theme.iconSvg) || ''}</span><span>等待当前会话遥测…</span>`;
      addListener(livePill, 'mouseenter', showLiveCard);
      addListener(livePill, 'mouseleave', scheduleHideLiveCard);
      addListener(livePill, 'click', (e) => {
        e.stopPropagation();
        liveCardPinned = !liveCardPinned;
        if (liveCardPinned) showLiveCard();
        else removeLiveCard();
      });
      bar.appendChild(livePill);
      updateLivePillText();
    }
    if (!liveTimerId) liveTimerId = setInterval(updateLivePillText, 4000);
    positionDockBar();
    if (!dockAlignTimer) {
      let alignTick = 0;
      dockAlignTimer = setInterval(() => {
        if (disposed || document.hidden) return;
        positionDockBar();
        syncComposerFocus();
        if (document.documentElement?.getAttribute('data-atk-modal-open') === '1') syncModalOpenState();
        alignTick = (alignTick + 1) % 20;
        if (alignTick === 0 && readSettings().holidayAutoYield) syncOfficialHolidayState();
        if (alignTick % 2 === 0) tagOfficialContextRing();
        if (alignTick % 4 === 0) {
          const _cfg = readSettings();
          if (_cfg.composerDecor && cachedPrimaryComposer && !cachedPrimaryComposer.hasAttribute('data-atk-composer-host')) {
            const _st = readState(); const _th = findThemeById(_st.themeId);
            const _sl = getResolvedSlotIds(_st, _cfg);
            const _pol = !_th ? ((_st.mode === 'light' || _st.mode === 'dark') ? _st.mode : resolveNativePolarity()) : (_st.mode === 'auto' ? resolveSystemMode() : _st.mode);
            syncComposerDecor(getThemeMetaById(_sl.stageDecorId), _pol, _cfg);
          }
        }
        const cid = getCurrentConversationId();
        if (cid !== lastLiveCid) {
          handleConversationChange(cid);
        }
      }, 2000);
    }
  };

  // 检测官方不定期节日/季节特效（全屏非本插件 Canvas、节日属性或节日装饰遮罩层）
  const HOLIDAY_ATTR_RE = /^data-(?:holiday|festival|festive|seasonal|celebration)/i;
  const HOLIDAY_TOKEN_RE = /(?:^|[-_\s])(?:holiday|festival|festive|seasonal|celebration|confetti|firework|snowfall|snowflake|lantern|christmas|xmas|halloween|lunar|spring-fest|mid-autumn|dragon-boat|valentine)(?:[-_]?(?:fx|effect|overlay|canvas|layer|anim|banner|decor|particle|snow|rain|petals))?(?:$|[-_\s])/i;
  const detectOfficialHolidayFx = (deep = true) => {
    if (!IS_TOP_WINDOW || !document.documentElement || !document.body) return false;
    // 1. 检查 html / body 根节点的节日属性
    for (const root of [document.documentElement, document.body]) {
      if (!root || !root.attributes) continue;
      for (let i = 0; i < root.attributes.length; i += 1) {
        const a = root.attributes[i];
        if (!a || !HOLIDAY_ATTR_RE.test(a.name)) continue;
        const val = String(a.value || '').trim().toLowerCase();
        if (val && val !== '0' && val !== 'false' && val !== 'off' && val !== 'none') return true;
      }
    }
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    // 2. 检查非本插件的大面积固定/绝对定位无交互 Canvas（官方飘雪/烟花/礼花/灯笼等常用方案）
    const canvases = document.querySelectorAll('canvas');
    for (let i = 0; i < canvases.length; i += 1) {
      const c = canvases[i];
      if (c.hasAttribute('data-atk-owned') || c.closest?.('[data-atk-owned="1"]')) continue;
      let cs = null;
      try { cs = getComputedStyle(c); } catch {}
      if (!cs) continue;
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') <= 0.01) continue;
      if (cs.pointerEvents !== 'none') continue;
      if (cs.position !== 'fixed' && cs.position !== 'absolute') continue;
      const r = c.getBoundingClientRect();
      if (r.width >= vw * 0.45 && r.height >= vh * 0.35) return true;
    }
    if (!deep) return false;
    // 3. 仅检查 body 顶层直接子节点中的显式节日遮罩（避免全文档 13 条件通配扫描拖慢长对话）
    const overlays = document.body.children;
    for (let i = 0; i < overlays.length; i += 1) {
      const el = overlays[i];
      if (!el || el.nodeType !== 1 || el.hasAttribute('data-atk-owned')) continue;
      const ident = `${el.id || ''} ${typeof el.className === 'string' ? el.className : ''} ${el.getAttribute('data-testid') || ''}`;
      if (!HOLIDAY_TOKEN_RE.test(ident)) continue;
      let cs = null;
      try { cs = getComputedStyle(el); } catch {}
      if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') <= 0.01) continue;
      if (cs.pointerEvents !== 'none') continue;
      if (cs.position !== 'fixed' && cs.position !== 'absolute') continue;
      const r = el.getBoundingClientRect();
      if (r.width >= 100 && r.height >= 60) return true;
    }
    return false;
  };

  let lastOfficialHoliday = false;
  const syncOfficialHolidayState = (deep = true) => {
    if (disposed || !document.documentElement) return;
    const active = detectOfficialHolidayFx(deep || lastOfficialHoliday);
    if (active) document.documentElement.setAttribute('data-atk-official-holiday', '1');
    else document.documentElement.removeAttribute('data-atk-official-holiday');
    if (active !== lastOfficialHoliday) {
      lastOfficialHoliday = active;
      if (activeExtrasId && typeof window.__ATK_EXTRAS_REFRESH__ === 'function') {
        try { window.__ATK_EXTRAS_REFRESH__(readSettings()); } catch {}
      }
    }
  };

  // 检测原生设置弹窗/对话框是否打开，自动避让隐藏底部胶囊与实时卡片（120ms 退场去抖避免闪动）
  let modalClearTimer = 0;
  const syncModalOpenState = () => {
    if (disposed || !document.documentElement) return;
    let hasModal = false;
    const firstModal = document.querySelector('[role="dialog"]:not([data-closed]):not([hidden]):not([data-atk-owned="1"]), .settings-modal-container:not([data-closed])');
    const dialogs = firstModal ? document.querySelectorAll('[role="dialog"]:not([data-closed]):not([hidden]):not([data-atk-owned="1"]), .settings-modal-container:not([data-closed])') : [];
    for (let i = 0; i < dialogs.length; i += 1) {
      const el = dialogs[i];
      if (el.closest?.('[data-atk-owned="1"]') || el.matches?.('[data-slot="popover-content"]') || el.closest?.('[data-radix-popper-content-wrapper]')) continue;
      try { if (getComputedStyle(el).pointerEvents === 'none') continue; } catch {}
      const r = el.getBoundingClientRect();
      if (r.width >= 200 && r.height >= 140) {
        hasModal = true;
        break;
      }
    }
    if (hasModal) {
      if (modalClearTimer) { clearTimeout(modalClearTimer); modalClearTimer = 0; }
      if (document.documentElement.getAttribute('data-atk-modal-open') !== '1') {
        document.documentElement.setAttribute('data-atk-modal-open', '1');
      }
      removeLiveCard();
    } else if (document.documentElement.hasAttribute('data-atk-modal-open') && !modalClearTimer) {
      modalClearTimer = setTimeout(() => {
        modalClearTimer = 0;
        if (!disposed && document.documentElement) {
          document.documentElement.removeAttribute('data-atk-modal-open');
        }
      }, 120);
    }
  };

  // 让侧栏「用量统计」插件图标在 <img> 与内联 <svg> 两种渲染方式下均实时跟随当前主题配色
  let lastPluginLogoSig = '';
  let lastPluginLogoMissTs = 0;
  const syncPluginLogo = (theme, polarity) => {
    if (!IS_TOP_WINDOW || !document.body) return;
    const sig = `${theme ? theme.id : ''}|${polarity || ''}`;
    const tagged = document.querySelectorAll('img[data-atk-plugin-logo="1"]');
    if (tagged.length > 0 && sig === lastPluginLogoSig && polarity) return;
    const nowTs = Date.now();
    if (tagged.length === 0 && sig === lastPluginLogoSig && nowTs - lastPluginLogoMissTs < 4000) return;
    const imgs = new Set();
    tagged.forEach((im) => imgs.add(im));
    document.querySelectorAll('img[src*="atk-rhythm-stats"], img[src*="logo.svg"]').forEach((im) => imgs.add(im));
    if (imgs.size === 0) {
      const sidebarRoot = document.querySelector('.bg-sidebar, aside, nav') || document.body;
      sidebarRoot.querySelectorAll('a, button, [role="button"], [role="treeitem"]').forEach((row) => {
        if (row.closest?.('[data-atk-owned="1"]')) return;
        const t = String(row.textContent || '').trim();
        if (t.length <= 20 && t.includes('用量统计')) {
          row.querySelectorAll('img').forEach((im) => imgs.add(im));
        }
      });
    }
    if (imgs.size === 0) { lastPluginLogoSig = sig; lastPluginLogoMissTs = nowTs; return; }
    lastPluginLogoSig = sig;
    if (!polarity || !theme || !theme[polarity]) {
      imgs.forEach((im) => {
        const orig = im.getAttribute('data-atk-orig-src');
        if (orig) { im.src = orig; im.removeAttribute('data-atk-orig-src'); im.removeAttribute('data-atk-plugin-logo'); }
      });
      return;
    }
    const p = theme[polarity];
    const acc = p.accent || '#EC4141';
    const accDeep = p.accentDeep || acc;
    const bar1 = p.accentHover || acc;
    const gold = p.gold || '#E5A93C';
    const bgTint = p.accentSoft || (polarity === 'dark' ? 'rgba(255,255,255,0.08)' : '#FCEAEA');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none"><rect x="2.5" y="3.5" width="19" height="17" rx="4" fill="${bgTint}" stroke="${acc}" stroke-width="1.5"/><rect x="6" y="13" width="2.8" height="4.8" rx="1" fill="${bar1}" opacity="0.72"/><rect x="10.6" y="10.2" width="2.8" height="7.6" rx="1" fill="${acc}"/><rect x="15.2" y="7.5" width="2.8" height="10.3" rx="1" fill="${accDeep}"/><path d="M6.4 10.8 L11.6 8 L17.2 5.6" stroke="${gold}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    imgs.forEach((im) => {
      if (!im.hasAttribute('data-atk-orig-src') && im.getAttribute('src') && !im.getAttribute('src').startsWith('data:image/svg+xml')) {
        im.setAttribute('data-atk-orig-src', im.getAttribute('src'));
      }
      im.setAttribute('data-atk-plugin-logo', '1');
      if (im.getAttribute('src') !== dataUri) im.setAttribute('src', dataUri);
    });
  };

  // 全主题声明式同步侧边栏工作区文件夹双态图标（位点 6）与运行中旋转图标（位点 7）
  const syncSingleFolderIcon = (hdr) => {
    if (!IS_TOP_WINDOW || !hdr || !hdr.isConnected) return;
    const iconWrap = hdr.querySelector('[data-testid="project-header-icon"], [data-project-icon="folder"]');
    if (!iconWrap) return;
    const st = readState();
    const cfg = readSettings();
    const iconMeta = getThemeMetaById(getResolvedSlotIds(st, cfg).iconId);
    const wantWs = Boolean(iconMeta && cfg && cfg.workspaceVinyl && (iconMeta.workspaceIconOpenSvg || iconMeta.workspaceIconClosedSvg));
    if (!wantWs) {
      iconWrap.removeAttribute('data-atk-ws-icon');
      return;
    }
    const expanded = hdr.getAttribute('aria-expanded') === 'true' || hdr.getAttribute('data-state') === 'open';
    const nextState = expanded ? 'open' : 'closed';
    if (iconWrap.getAttribute('data-atk-ws-icon') !== nextState) {
      iconWrap.setAttribute('data-atk-ws-icon', nextState);
    }
  };

  const syncSidebarIcons = (theme, polarity, settings) => {
    if (!IS_TOP_WINDOW || !document.body) return;
    const active = Boolean(theme && polarity);
    const wantWs = active && settings && settings.workspaceVinyl && (theme.workspaceIconOpenSvg || theme.workspaceIconClosedSvg);
    const wantRun = active && settings && settings.sidebarEq;

    const sbRoot = document.querySelector('.bg-sidebar, aside, nav') || document;
    if (wantWs || sbRoot.querySelector('[data-atk-ws-icon]')) {
      sbRoot.querySelectorAll('button[data-testid="project-header"]').forEach((hdr) => {
        const iconWrap = hdr.querySelector('[data-testid="project-header-icon"], [data-project-icon="folder"]');
        if (!iconWrap) return;
        if (!wantWs) {
          iconWrap.removeAttribute('data-atk-ws-icon');
          return;
        }
        const expanded = hdr.getAttribute('aria-expanded') === 'true' || hdr.getAttribute('data-state') === 'open';
        const nextState = expanded ? 'open' : 'closed';
        if (iconWrap.getAttribute('data-atk-ws-icon') !== nextState) {
          iconWrap.setAttribute('data-atk-ws-icon', nextState);
        }
      });
    }

    const runningRows = new Set();
    if (wantRun) {
      const collectSpinners = (root) => {
        if (!root) return;
        root.querySelectorAll('[data-testid="status-loading-spinner"]').forEach((sp) => {
          const row = sp.closest('.agy-sidebar-row, [data-testid="conversation-row-sidebar"], [data-testid="subagent-node"], [data-side-panel-strip] [data-tab-id]');
          if (row) runningRows.add(row);
        });
      };
      // 仅扫描侧边栏与侧栏标签条，避免在长对话时全文档遍历数千聊天节点
      collectSpinners(sbRoot);
      if (sbRoot !== document) {
        const strip = document.querySelector('[data-side-panel-strip]');
        if (strip && !sbRoot.contains(strip)) collectSpinners(strip);
      }
    }
    document.querySelectorAll('[data-atk-now-playing="1"]').forEach((row) => {
      if (!runningRows.has(row)) {
        row.removeAttribute('data-atk-now-playing');
        const ic = row.querySelector('.atk-running-icon[data-atk-owned="1"]');
        if (ic) ic.remove();
      }
    });
    const runSvg = (theme && (theme.runningIconSvg || theme.iconSvg)) || '';
    const runThemeId = theme ? theme.id : '';
    for (const row of runningRows) {
      row.setAttribute('data-atk-now-playing', '1');
      let ic = row.querySelector('.atk-running-icon[data-atk-owned="1"]');
      if (!ic) {
        ic = markNode(document.createElement('span'));
        ic.className = 'atk-running-icon';
        ic.setAttribute('aria-hidden', 'true');
        row.appendChild(ic);
      }
      if (ic.getAttribute('data-atk-run-theme') !== runThemeId) {
        ic.setAttribute('data-atk-run-theme', runThemeId);
        ic.innerHTML = runSvg;
      }
    }
  };

  let lastStrongContrast = false;
  let lastAppliedVisualSig = '';
  let switchClearRaf = 0;
  let switchClearTimer = 0;

  // ==========================================================================
  // 输入框贴弧顶沿 + 边角氛围纹理（1:1 真实 CSS 像素 Canvas 2D 渲染 + ResizeObserver 防抖）
  // 彻底消除宽窗非等比拉伸变形与椭圆微粒，将 577 个 SVG DOM 节点压减为 2 个 GPU 合成 Canvas
  // ==========================================================================
  const OFFICIAL_COMPOSER_FX_RE = /(?:snow|frost|icicle|winter|holiday|festiv|seasonal|xmas|christmas)/i;
  const cdMkRng = (seed) => {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  };

  // 按真实宽度 W 与外框圆角 boxR 动态生成起伏控制点：
  // 顶沿雪地从最左铺满到最右，两端沿外框渲染层圆弧（R_out = boxR + 3.5）向下弯曲并精确切合接触，绝不侵入框内或压住外框
  const cdTopRimY = (x, W, boxR, topPad = 14, bezel = 3.5) => {
    const rOut = boxR + bezel;
    const flatY = topPad - bezel; // 10.5px：外框光环顶沿
    if (x < boxR) {
      const dx = Math.min(rOut - 0.1, Math.max(0, boxR - x));
      return (topPad + boxR) - Math.sqrt(Math.max(0, rOut * rOut - dx * dx));
    }
    if (x > W - boxR) {
      const dx = Math.min(rOut - 0.1, Math.max(0, x - (W - boxR)));
      return (topPad + boxR) - Math.sqrt(Math.max(0, rOut * rOut - dx * dx));
    }
    return flatY;
  };

  const cdGenRidgePts = (W, seed, yMin, yMax, stepPx = 66, boxR = 22) => {
    const sh = Math.min(Math.max(16, boxR + 4), W * 0.22);
    const innerW = Math.max(20, W - sh * 2);
    const segs = Math.max(2, Math.round(innerW / stepPx));
    const r = cdMkRng(seed);
    const pts = [];
    const midY = (yMin + yMax) * 0.5;
    const amp = (yMax - yMin) * 0.5;
    for (let i = 0; i <= segs; i += 1) {
      const t = i / segs;
      const x = sh + t * innerW;
      let y;
      if (i === 0 || i === segs) {
        y = midY + (r() - 0.5) * amp * 0.35;
      } else {
        const alt = (i % 2 === 1 ? -1 : 1);
        y = midY + alt * amp * (0.55 + r() * 0.45);
      }
      pts.push([x, y]);
    }
    return { pts, sh, boxR };
  };

  const cdSampleRidgeY = (pts, sh, W, x, boxR = 22) => {
    const endX = 2;
    if (x <= sh) {
      const rim = cdTopRimY(x, W, boxR);
      const t = Math.max(0, Math.min(1, (x - endX) / Math.max(1, sh - endX)));
      const thick = (cdTopRimY(sh, W, boxR) - pts[0][1]) * Math.pow(t, 0.82);
      return rim - thick;
    }
    if (x >= W - sh) {
      const rim = cdTopRimY(x, W, boxR);
      const t = Math.max(0, Math.min(1, (W - endX - x) / Math.max(1, sh - endX)));
      const thick = (cdTopRimY(W - sh, W, boxR) - pts[pts.length - 1][1]) * Math.pow(t, 0.82);
      return rim - thick;
    }
    for (let i = 0; i < pts.length - 1; i += 1) {
      if (x >= pts[i][0] && x <= pts[i + 1][0]) {
        const t = (x - pts[i][0]) / Math.max(1e-3, pts[i + 1][0] - pts[i][0]);
        return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t;
      }
    }
    return 4.5;
  };

  // 全宽铺满、贴合外框圆弧的起伏填充路径：底边逐点紧贴外框圆弧 R_out，顶脊在左右肩部随圆弧顺滑弯下收束到外弧接触点
  const cdTraceUndulatingFill = (ctx, pts, sh, W, boxR = 22) => {
    const endX = 2;
    const steps = 10;
    const leftRim0 = cdTopRimY(endX, W, boxR);
    ctx.beginPath();
    ctx.moveTo(endX, leftRim0);
    // 左肩顶脊：从外弧接触点 (endX, leftRim0) 随弧度向上增厚过渡到 pts[0]
    for (let i = 1; i <= steps; i += 1) {
      const x = endX + (sh - endX) * (i / steps);
      ctx.lineTo(x, cdSampleRidgeY(pts, sh, W, x, boxR));
    }
    for (let i = 0; i < pts.length - 1; i += 1) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[i + 1];
      ctx.quadraticCurveTo(x0, y0, (x0 + x1) * 0.5, (y0 + y1) * 0.5);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
    // 右肩顶脊：从 last 随外弧顺滑弯下收束到右端外弧接触点 (W - endX, rightRim0)
    for (let i = 1; i <= steps; i += 1) {
      const x = (W - sh) + (sh - endX) * (i / steps);
      ctx.lineTo(x, cdSampleRidgeY(pts, sh, W, x, boxR));
    }
    // 底边回程：严格贴合外框圆弧 R_out（右圆弧 -> 顶部直边 -> 左圆弧）
    for (let i = steps - 1; i >= 0; i -= 1) {
      const x = (W - sh) + (sh - endX) * (i / steps);
      ctx.lineTo(x, cdTopRimY(x, W, boxR));
    }
    ctx.lineTo(sh, cdTopRimY(sh, W, boxR));
    for (let i = steps - 1; i >= 0; i -= 1) {
      const x = endX + (sh - endX) * (i / steps);
      ctx.lineTo(x, cdTopRimY(x, W, boxR));
    }
    ctx.closePath();
  };

  const cdTraceCrestStroke = (ctx, pts, sh, W, boxR = 22) => {
    const endX = 3;
    const steps = 10;
    ctx.beginPath();
    ctx.moveTo(endX, cdSampleRidgeY(pts, sh, W, endX, boxR));
    for (let i = 1; i <= steps; i += 1) {
      const x = endX + (sh - endX) * (i / steps);
      ctx.lineTo(x, cdSampleRidgeY(pts, sh, W, x, boxR));
    }
    for (let i = 0; i < pts.length - 1; i += 1) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[i + 1];
      ctx.quadraticCurveTo(x0, y0, (x0 + x1) * 0.5, (y0 + y1) * 0.5);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
    for (let i = 1; i <= steps; i += 1) {
      const x = (W - sh) + (sh - endX) * (i / steps);
      ctx.lineTo(x, cdSampleRidgeY(pts, sh, W, x, boxR));
    }
  };

  const cdDrawFrostFern = (ctx, x, y, ang, len, depth, maxDepth = depth) => {
    if (depth <= 0 || len < 2.0) return;
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;
    const prevAlpha = ctx.globalAlpha;
    // 越靠近外沿（depth 大）越清晰，向内梢部逐渐变淡柔和
    const fadeMul = 0.55 + 0.45 * (depth / Math.max(1, maxDepth));
    ctx.globalAlpha = prevAlpha * fadeMul;
    ctx.lineWidth = 0.36 + depth * 0.17;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.globalAlpha = prevAlpha;
    const steps = depth >= 3 ? 3 : 2;
    for (let i = 1; i <= steps; i += 1) {
      const t = i / (steps + 0.55);
      const bx = x + (x2 - x) * t;
      const by = y + (y2 - y) * t;
      const subLen = len * (0.45 - t * 0.12);
      cdDrawFrostFern(ctx, bx, by, ang - 0.65, subLen, depth - 1, maxDepth);
      cdDrawFrostFern(ctx, bx, by, ang + 0.65, subLen, depth - 1, maxDepth);
    }
    cdDrawFrostFern(ctx, x2, y2, ang + (depth % 2 ? 0.06 : -0.06), len * 0.54, depth - 1, maxDepth);
  };

  // 发丝级淡蓝微裂纹（穿插交叠在冬日冰晶霜蕨枝杈之间）
  const cdDrawIceCrack = (ctx, pts, d, alphaScale = 1) => {
    if (!pts || pts.length < 2) return;
    const n = pts.length - 1;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < n; i += 1) {
      const x0 = pts[i][0];
      const y0 = pts[i][1];
      const x1 = pts[i + 1][0];
      const y1 = pts[i + 1][1];
      const fade = (1 - (i / n) * 0.72) * alphaScale;
      ctx.strokeStyle = d
        ? `rgba(147, 210, 255, ${(0.34 * fade).toFixed(3)})`
        : `rgba(82, 148, 232, ${(0.28 * fade).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.32, 0.56 - i * 0.09);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    ctx.restore();
  };

  // 固定像素角落区域正圆微粒（对话框内部右上角 115px + 左下角 55px，浓度由外向内自然递减）
  // 秋日浅淡枯树枝与迷你沙棘果簇（低饱和微透明，不突兀）
  const cdDrawMapleTwig = (ctx, x, y, ang, len, depth, d, berryCols) => {
    if (depth <= 0 || len < 3.5) return;
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;
    ctx.save();
    ctx.strokeStyle = d ? 'rgba(214,178,148,0.28)' : 'rgba(146,105,76,0.24)';
    ctx.lineWidth = 0.42 + depth * 0.14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo((x + x2) / 2 + Math.sin(ang) * 2.0, (y + y2) / 2 - Math.cos(ang) * 2.0, x2, y2);
    ctx.stroke();
    if (depth <= 2) {
      const berries = depth === 2 ? [[0, 0], [2.4, -1.6]] : [[0, 0]];
      berries.forEach(([bx, by], idx) => {
        ctx.fillStyle = berryCols[(depth + idx) % berryCols.length];
        ctx.globalAlpha = d ? 0.42 : 0.48;
        ctx.beginPath();
        ctx.arc(x2 + bx, y2 + by, depth === 2 ? 1.55 : 1.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,250,240,0.55)';
        ctx.beginPath();
        ctx.arc(x2 + bx - 0.4, y2 + by - 0.4, 0.42, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    ctx.restore();
    cdDrawMapleTwig(ctx, x2, y2, ang - 0.50, len * 0.64, depth - 1, d, berryCols);
    cdDrawMapleTwig(ctx, x2, y2, ang + 0.46, len * 0.58, depth - 1, d, berryCols);
  };

  const cdDrawWillowLeaf = (ctx, x, y, ang, len, wid, d, alpha = 1) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.globalAlpha *= alpha;
    // 细长尖瓣柳叶（嫩青浅绿半透填充 + 柔和叶脉）
    const g = ctx.createLinearGradient(0, 0, len, 0);
    if (d) {
      g.addColorStop(0, 'rgba(52,211,153,0.46)');
      g.addColorStop(0.55, 'rgba(110,231,183,0.34)');
      g.addColorStop(1, 'rgba(167,243,208,0.22)');
    } else {
      g.addColorStop(0, 'rgba(16,185,129,0.44)');
      g.addColorStop(0.55, 'rgba(52,211,153,0.30)');
      g.addColorStop(1, 'rgba(110,231,183,0.18)');
    }
    ctx.fillStyle = g;
    ctx.strokeStyle = d ? 'rgba(110,231,183,0.52)' : 'rgba(13,148,136,0.42)';
    ctx.lineWidth = 0.48;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(len * 0.28, -wid, len * 0.74, -wid * 0.65, len, 0);
    ctx.bezierCurveTo(len * 0.74, wid * 0.65, len * 0.28, wid, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 细叶中脉
    ctx.strokeStyle = d ? 'rgba(167,243,208,0.42)' : 'rgba(15,118,110,0.30)';
    ctx.lineWidth = 0.35;
    ctx.beginPath();
    ctx.moveTo(0.8, 0);
    ctx.lineTo(len * 0.82, 0);
    ctx.stroke();
    ctx.restore();
  };

  const cdDrawWillowBranch = (ctx, x0, y0, cx, cy, x1, y1, leafCount, leafLen, d, seed = 101) => {
    // 随风轻拂、疏密错落的自然垂柳枝（打破对称，角度/长短/间距带随机扰动）
    const rng = cdMkRng(seed);
    ctx.save();
    ctx.strokeStyle = d ? 'rgba(110,231,183,0.42)' : 'rgba(15,118,110,0.36)';
    ctx.lineWidth = 0.65 + rng() * 0.25;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx, cy, x1, y1);
    ctx.stroke();

    let side = rng() > 0.5 ? 1 : -1;
    for (let i = 0; i < leafCount; i += 1) {
      const baseT = (i + 0.45) / (leafCount + 0.35);
      const t = Math.max(0.08, Math.min(0.95, baseT + (rng() - 0.5) * 0.14));
      const mt = 1 - t;
      const px = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
      const py = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
      const tx = 2 * mt * (cx - x0) + 2 * t * (x1 - cx);
      const ty = 2 * mt * (cy - y0) + 2 * t * (y1 - cy);
      const tang = Math.atan2(ty, tx);
      // 偶尔同侧连生两片或跳过，打破机械左右交替
      if (rng() > 0.24) side = -side;
      const spread = 0.20 + rng() * 0.62;
      const windBias = (rng() - 0.35) * 0.28;
      const ll = leafLen * (0.62 + rng() * 0.68);
      const lw = ll * (0.17 + rng() * 0.10);
      cdDrawWillowLeaf(ctx, px, py, tang + side * spread + windBias, ll, lw, d, 0.72 + rng() * 0.26);
      // 约 25% 概率在同一节点多生一片歪斜小嫩叶，更有自然杂乱感
      if (rng() < 0.26) {
        const ll2 = leafLen * (0.48 + rng() * 0.40);
        cdDrawWillowLeaf(ctx, px, py, tang - side * (0.28 + rng() * 0.55), ll2, ll2 * 0.21, d, 0.62 + rng() * 0.24);
      }
    }
    const endAng = Math.atan2(y1 - cy, x1 - cx) + (rng() - 0.5) * 0.35;
    cdDrawWillowLeaf(ctx, x1, y1, endAng, leafLen * (0.68 + rng() * 0.35), leafLen * 0.18, d, 0.76);
    ctx.restore();
  };

  const cdDrawMusicCorner = (ctx, W, H, d) => {
    // 飘逸浅淡五线谱丝带 + 错落跳动小音符（右上角为主、左下角轻呼应）
    const rng = cdMkRng(119);
    const staffCol = d ? 'rgba(252,165,165,0.28)' : 'rgba(225,29,72,0.22)';
    const drawRibbonStaff = (x0, y0, cx1, cy1, x1, y1, gap) => {
      ctx.save();
      ctx.strokeStyle = staffCol;
      ctx.lineWidth = 0.55;
      for (let i = -2; i <= 2; i += 1) {
        const dy = i * gap;
        ctx.beginPath();
        ctx.moveTo(x0, y0 + dy);
        ctx.quadraticCurveTo(cx1, cy1 + dy * 1.15, x1, y1 + dy * 0.85);
        ctx.stroke();
      }
      ctx.restore();
    };
    const drawMiniNote = (nx, ny, sc, rot, dbl, gold) => {
      ctx.save();
      ctx.translate(nx, ny);
      ctx.rotate(rot);
      ctx.scale(sc, sc);
      const col = gold
        ? (d ? 'rgba(253,224,138,0.62)' : 'rgba(217,119,6,0.52)')
        : (d ? 'rgba(252,165,165,0.62)' : 'rgba(225,29,72,0.50)');
      ctx.fillStyle = col;
      ctx.strokeStyle = col;
      ctx.lineWidth = 0.95;
      ctx.lineCap = 'round';
      if (!dbl) {
        ctx.beginPath(); ctx.ellipse(-1.4, 2.0, 2.2, 1.5, -0.35, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(0.6, 1.5); ctx.lineTo(0.6, -5.2); ctx.quadraticCurveTo(3.4, -4.4, 2.6, -2.0); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.ellipse(-3.2, 2.2, 2.0, 1.4, -0.35, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(2.6, 1.0, 2.0, 1.4, -0.35, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-1.3, 1.8); ctx.lineTo(-1.3, -4.6); ctx.lineTo(4.5, -5.8); ctx.lineTo(4.5, 0.5); ctx.stroke();
      }
      ctx.restore();
    };
    // 右上角两条错落交织的柔和五线谱弧带
    drawRibbonStaff(W - 118, -2, W - 56, 18, W + 4, Math.min(48, H * 0.56), 2.5);
    drawRibbonStaff(W - 76, -4, W - 34, 26, W + 2, Math.min(72, H * 0.80), 2.2);
    // 右上角 7 个大小错落、角度微乱的红金小音符
    const trNotes = [
      [W - 102, 10, 0.72, -0.22, false, false],
      [W - 78,  17, 0.86,  0.14, true,  true],
      [W - 56,  11, 0.68, -0.18, false, false],
      [W - 38,  26, 0.96,  0.10, true,  false],
      [W - 22,  16, 0.76, -0.26, false, true],
      [W - 16,  42, 0.84,  0.20, false, false],
      [W - 10,  62, 0.66, -0.14, true,  true],
    ];
    trNotes.forEach(([x, y, sc, rot, dbl, gold]) => {
      drawMiniNote(x + (rng() - 0.5) * 4, y + (rng() - 0.5) * 3, sc, rot, dbl, gold);
    });
    // 左下角轻呼应短五线谱 + 2 枚小音符
    drawRibbonStaff(-2, H - 14, 16, H - 18, 38, H + 2, 2.1);
    drawMiniNote(12, H - 14, 0.74, -0.18, false, false);
    drawMiniNote(26, H - 8,  0.66,  0.16, true,  true);
  };

  const cdDrawStippleCorners = (ctx, W, H, seed, count, colMain, colHi, d) => {
    const r = cdMkRng(seed);
    for (let i = 0; i < count; i += 1) {
      const zone = i < count * 0.78 ? 'right' : 'left';
      const u = Math.pow(r(), 2.35);
      const v = r();
      let x, y, fade;
      if (zone === 'right') {
        if (i % 3 === 0) {
          const dTop = Math.pow(r(), 1.85);
          x = W - 1 - dTop * Math.min(120, W * 0.34);
          y = 1 + Math.pow(r(), 2.5) * Math.min(22, H * 0.28);
          fade = Math.pow(1 - dTop, 1.45) * Math.pow(Math.max(0, 1 - y / 26), 1.3);
        } else {
          x = W - 1 - u * Math.min(92, W * 0.26);
          y = 2 + Math.pow(v, 1.25) * Math.max(12, H - 8);
          fade = Math.pow(1 - u, 1.65) * Math.pow(Math.max(0.15, 1 - y / Math.max(24, H * 1.1)), 0.75);
        }
      } else {
        const ul = Math.pow(r(), 2.25);
        const vl = Math.pow(r(), 1.85);
        x = 1 + ul * Math.min(54, W * 0.2);
        y = H - 1 - vl * Math.min(36, H * 0.45);
        fade = Math.pow(1 - ul, 1.5) * Math.pow(1 - vl * 0.9, 1.3);
      }
      const rad = 0.35 + r() * 0.65;
      ctx.fillStyle = (i % 5 === 0) ? colHi : colMain;
      ctx.globalAlpha = Math.max(0.015, fade * (d ? 0.30 : 0.36) * (0.45 + r() * 0.75));
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  const drawComposerTopCanvas = (canvas, W, H, themeId, polarity, lowSpec, boxR = 22) => {
    const dpr = lowSpec ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    const pw = Math.max(1, Math.round(W * dpr));
    const ph = Math.max(1, Math.round(H * dpr));
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const d = polarity === 'dark';
    const gradH = 14;
    const dotScale = (lowSpec ? 0.55 : 1) * Math.min(2.2, Math.max(0.7, W / 740));

    if (themeId === 'native') {
      // 原生反重力主题保持输入框上沿绝对干净，不绘制波浪或饰边
      return;
    } else if (themeId === 'snow-sled') {
      // 平缓三层淡冰蓝松软雪坡（贴合顶边圆角、无大波浪、无蓝点）
      const drawSnowLayer = (amp, baseH, freq, phase, topCol, botCol, shadowBlur = 0) => {
        ctx.save();
        ctx.beginPath();
        const xStart = Math.max(8, boxR * 0.7);
        const xEnd = Math.max(xStart + 16, W - xStart);
        const span = xEnd - xStart;
        const steps = 40;
        ctx.moveTo(xStart, cdTopRimY(xStart, W, boxR) + 1.5);
        for (let i = 0; i <= steps; i += 1) {
          const t = i / steps;
          const x = xStart + span * t;
          const rimY = cdTopRimY(x, W, boxR);
          const edge = Math.sin(Math.min(1, t * 7) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - t) * 7) * Math.PI * 0.5);
          const undul = Math.sin(t * Math.PI * freq + phase) * amp + Math.sin(t * Math.PI * (freq * 1.9) + phase * 1.7) * (amp * 0.35);
          const y = rimY - (baseH + undul) * edge;
          ctx.lineTo(x, y);
        }
        for (let i = steps; i >= 0; i -= 1) {
          const t = i / steps;
          const x = xStart + span * t;
          ctx.lineTo(x, cdTopRimY(x, W, boxR) + 1.5);
        }
        ctx.closePath();
        if (shadowBlur > 0) {
          ctx.shadowColor = d ? 'rgba(15,23,42,0.42)' : 'rgba(148,175,205,0.20)';
          ctx.shadowBlur = shadowBlur;
          ctx.shadowOffsetY = 1;
        }
        const g = ctx.createLinearGradient(0, 0, 0, gradH + 2);
        g.addColorStop(0, topCol);
        g.addColorStop(1, botCol);
        ctx.fillStyle = g;
        ctx.fill();
        ctx.restore();
      };

      // 远层淡冰蓝雪影
      drawSnowLayer(
        1.4, 7.6, 3.2, 0.4,
        d ? 'rgba(147,197,253,0.30)' : 'rgba(206,229,252,0.86)',
        d ? 'rgba(96,165,250,0.14)' : 'rgba(186,217,248,0.72)'
      );
      // 中层浅冰蓝粉雪
      drawSnowLayer(
        1.1, 5.5, 4.1, 2.1,
        d ? 'rgba(186,224,255,0.52)' : 'rgba(230,243,254,0.95)',
        d ? 'rgba(147,197,253,0.28)' : 'rgba(207,230,252,0.86)'
      );
      // 前层微蓝柔白雪面
      drawSnowLayer(
        0.85, 3.6, 2.7, 4.0,
        d ? 'rgba(224,242,254,0.82)' : '#F6FAFF',
        d ? 'rgba(176,214,250,0.58)' : '#E2F0FD',
        2.5
      );

      // 前层雪脊极细高光
      ctx.save();
      ctx.beginPath();
      const xStart = Math.max(8, boxR * 0.7);
      const xEnd = Math.max(xStart + 16, W - xStart);
      const span = xEnd - xStart;
      for (let i = 0; i <= 40; i += 1) {
        const t = i / 40;
        const x = xStart + span * t;
        const rimY = cdTopRimY(x, W, boxR);
        const edge = Math.sin(Math.min(1, t * 7) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - t) * 7) * Math.PI * 0.5);
        const undul = Math.sin(t * Math.PI * 2.7 + 4.0) * 0.85 + Math.sin(t * Math.PI * 5.13 + 6.8) * 0.30;
        const y = rimY - (3.6 + undul) * edge + 0.4;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = d ? 'rgba(255,255,255,0.52)' : 'rgba(255,255,255,0.92)';
      ctx.lineWidth = 0.95;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    } else if (themeId === 'violet-bloom') {
      // 双层嫩绿春日草坡 + 细密草叶 + 四瓣淡紫小野花（与工作态春日紫陌草坪 1:1 统一）
      const xStart = Math.max(8, boxR * 0.72);
      const xEnd = Math.max(xStart + 16, W - xStart);
      const span = xEnd - xStart;
      const drawHill = (baseH, amp, freq, phase, c0, c1) => {
        ctx.beginPath();
        ctx.moveTo(xStart, cdTopRimY(xStart, W, boxR) + 1.5);
        for (let i = 0; i <= 48; i += 1) {
          const t = i / 48;
          const x = xStart + span * t;
          const edge = Math.sin(Math.min(1, t * 8) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - t) * 8) * Math.PI * 0.5);
          const y = cdTopRimY(x, W, boxR) - (baseH + Math.sin(t * Math.PI * freq + phase) * amp) * edge;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(xEnd, cdTopRimY(xEnd, W, boxR) + 1.5);
        ctx.closePath();
        const g = ctx.createLinearGradient(0, 4, 0, gradH + 1);
        g.addColorStop(0, c0);
        g.addColorStop(1, c1);
        ctx.fillStyle = g;
        ctx.fill();
      };
      drawHill(
        7.4, 1.2, 3.6, 0.5,
        d ? 'rgba(74,160,96,0.42)' : 'rgba(168,220,120,0.82)',
        d ? 'rgba(34,92,58,0.22)' : 'rgba(217,245,186,0.86)'
      );
      drawHill(
        5.0, 0.9, 5.1, 2.2,
        d ? 'rgba(100,196,120,0.52)' : 'rgba(140,203,94,0.88)',
        d ? 'rgba(46,125,74,0.34)' : 'rgba(200,238,162,0.92)'
      );

      const r = cdMkRng(323);
      const grassCols = d ? ['#4ADE80', '#22C55E', '#86EFAC'] : ['#65A30D', '#4D9F3C', '#84CC16'];
      const flowerCols = d ? ['#DDD6FE', '#C4B5FD', '#E9D5FF'] : ['#8B5CF6', '#A78BFA', '#9333EA'];
      const bn = Math.max(24, Math.round(92 * dotScale));
      ctx.lineCap = 'round';
      for (let i = 0; i < bn; i += 1) {
        const t = (i + 0.5) / bn;
        const x = xStart + 6 + t * Math.max(10, span - 12) + (r() - 0.5) * 4.0;
        const edge = Math.sin(Math.min(1, t * 8) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - t) * 8) * Math.PI * 0.5);
        const baseY = cdTopRimY(x, W, boxR) - (4.8 + Math.sin(t * Math.PI * 5.1 + 2.2) * 0.9) * edge + 1.4;
        const h = (3.0 + r() * 3.8) * edge;
        const lean = (r() - 0.48) * 3.0;
        ctx.strokeStyle = grassCols[i % grassCols.length];
        ctx.lineWidth = 0.65 + r() * 0.35;
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.moveTo(x, baseY);
        ctx.quadraticCurveTo(x + lean * 0.4, baseY - h * 0.55, x + lean, baseY - h);
        ctx.stroke();

        if ((i % 5 === 1 || i % 7 === 3) && edge > 0.65) {
          const fx = x + lean;
          const fy = baseY - h - 0.6;
          const rad = 1.45 + r() * 0.55;
          ctx.fillStyle = flowerCols[i % flowerCols.length];
          ctx.globalAlpha = 0.90;
          for (let p = 0; p < 4; p += 1) {
            const a = (p * Math.PI) / 2 + 0.4;
            ctx.beginPath();
            ctx.ellipse(fx + Math.cos(a) * rad * 0.7, fy + Math.sin(a) * rad * 0.7, rad * 0.62, rad * 0.38, a, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = d ? '#FEF08A' : '#FACC15';
          ctx.beginPath();
          ctx.arc(fx, fy, 0.55, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    } else if (themeId === 'willow-rain') {
      // 温润清透的青碧双层静水 + 浮萍小荷叶与点点粉荷花苞（与工作态荷塘 1:1 统一）
      const xStart = Math.max(8, boxR * 0.72);
      const xEnd = Math.max(xStart + 16, W - xStart);
      const span = xEnd - xStart;
      const drawWaterLayer = (baseH, amp, freq, phase, c0, c1) => {
        ctx.beginPath();
        ctx.moveTo(xStart, cdTopRimY(xStart, W, boxR) + 1.5);
        for (let i = 0; i <= 48; i += 1) {
          const t = i / 48;
          const x = xStart + span * t;
          const edge = Math.sin(Math.min(1, t * 8) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - t) * 8) * Math.PI * 0.5);
          const y = cdTopRimY(x, W, boxR) - (baseH + Math.sin(t * Math.PI * freq + phase) * amp) * edge;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(xEnd, cdTopRimY(xEnd, W, boxR) + 1.5);
        ctx.closePath();
        const g = ctx.createLinearGradient(0, 4, 0, gradH + 1);
        g.addColorStop(0, c0);
        g.addColorStop(1, c1);
        ctx.fillStyle = g;
        ctx.fill();
      };
      drawWaterLayer(
        7.2, 0.75, 4.2, 0.6,
        d ? 'rgba(45,212,191,0.28)' : 'rgba(103,232,249,0.44)',
        d ? 'rgba(14,165,164,0.12)' : 'rgba(204,251,241,0.18)'
      );

      const padCount = Math.max(4, Math.round((W / 120) * (lowSpec ? 0.7 : 1)));
      const r = cdMkRng(419);
      for (let i = 0; i < padCount; i += 1) {
        const px = xStart + span * ((i + 0.35 + r() * 0.3) / padCount);
        const py = cdTopRimY(px, W, boxR) - 6.8 + (r() - 0.5) * 1.0;
        const pw = 6.5 + r() * 3.5;
        ctx.save();
        ctx.fillStyle = d ? '#1F8A70' : '#3DAE7E';
        ctx.beginPath();
        ctx.ellipse(px, py, pw, 2.1, 0, 0.18, Math.PI * 2 - 0.18);
        ctx.lineTo(px, py);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = d ? 'rgba(167,243,208,0.40)' : 'rgba(220,252,231,0.70)';
        ctx.lineWidth = 0.55;
        ctx.stroke();
        if (i % 2 === 0) {
          ctx.fillStyle = d ? '#F9A8D4' : '#F472B6';
          ctx.beginPath();
          ctx.ellipse(px + pw * 0.35, py - 2.2, 2.0, 3.0, -0.15, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = d ? '#FCE7F3' : '#FBCFE8';
          ctx.beginPath();
          ctx.ellipse(px + pw * 0.35, py - 2.6, 1.0, 2.0, -0.15, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      drawWaterLayer(
        5.2, 0.55, 3.1, 2.3,
        d ? 'rgba(56,189,248,0.34)' : 'rgba(76,181,174,0.44)',
        d ? 'rgba(13,148,136,0.22)' : 'rgba(153,246,228,0.68)'
      );

      ctx.beginPath();
      for (let i = 0; i <= 48; i += 1) {
        const t = i / 48;
        const x = xStart + span * t;
        const edge = Math.sin(Math.min(1, t * 8) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - t) * 8) * Math.PI * 0.5);
        const y = cdTopRimY(x, W, boxR) - (5.2 + Math.sin(t * Math.PI * 3.1 + 2.3) * 0.55) * edge;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = d ? 'rgba(204,251,241,0.46)' : 'rgba(255,255,255,0.82)';
      ctx.lineWidth = 0.9;
      ctx.lineCap = 'round';
      ctx.stroke();
    } else if (themeId === 'autumn-grove') {
      // 深褐泥底 + 3 层密实错落的红枫/银杏/橡树叶/小橡果落叶地毯（与工作态秋林落叶毯 1:1 统一）
      const xStart = Math.max(8, boxR * 0.72);
      const xEnd = Math.max(xStart + 16, W - xStart);
      const span = xEnd - xStart;

      ctx.beginPath();
      ctx.moveTo(xStart, cdTopRimY(xStart, W, boxR) + 1.5);
      for (let i = 0; i <= 48; i += 1) {
        const t = i / 48;
        const x = xStart + span * t;
        const edge = Math.sin(Math.min(1, t * 9) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - t) * 9) * Math.PI * 0.5);
        const mound = 5.4 + Math.sin(t * Math.PI * 4.5 + 0.5) * 1.4 + Math.sin(t * Math.PI * 11 + 1.2) * 0.7;
        ctx.lineTo(x, cdTopRimY(x, W, boxR) - mound * edge);
      }
      ctx.lineTo(xEnd, cdTopRimY(xEnd, W, boxR) + 1.5);
      ctx.closePath();
      const ug = ctx.createLinearGradient(0, 4, 0, gradH + 1);
      if (d) {
        ug.addColorStop(0, 'rgba(138,52,20,0.72)');
        ug.addColorStop(1, 'rgba(72,26,12,0.86)');
      } else {
        ug.addColorStop(0, 'rgba(186,88,36,0.58)');
        ug.addColorStop(1, 'rgba(128,50,18,0.72)');
      }
      ctx.fillStyle = ug;
      ctx.fill();

      const drawLeaf = (lx, ly, sc, rot, kind, col, veinCol, alpha) => {
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(rot);
        ctx.scale(sc, sc);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = col;
        ctx.beginPath();
        if (kind === 0) {
          ctx.moveTo(0, -5.8);
          ctx.lineTo(1.3, -2.2); ctx.lineTo(4.8, -3.1); ctx.lineTo(2.4, -0.3);
          ctx.lineTo(5.0, 1.6); ctx.lineTo(1.5, 1.4); ctx.lineTo(0.8, 3.3);
          ctx.lineTo(0, 2.3); ctx.lineTo(-0.8, 3.3); ctx.lineTo(-1.5, 1.4);
          ctx.lineTo(-5.0, 1.6); ctx.lineTo(-2.4, -0.3); ctx.lineTo(-4.8, -3.1);
          ctx.lineTo(-1.3, -2.2);
        } else if (kind === 1) {
          ctx.moveTo(0, 3.2);
          ctx.quadraticCurveTo(-4.6, 0.2, -3.8, -3.4);
          ctx.quadraticCurveTo(-1.2, -4.6, -0.3, -2.4);
          ctx.lineTo(0, -3.2);
          ctx.lineTo(0.3, -2.4);
          ctx.quadraticCurveTo(1.2, -4.6, 3.8, -3.4);
          ctx.quadraticCurveTo(4.6, 0.2, 0, 3.2);
        } else if (kind === 2) {
          ctx.moveTo(0, -5.2);
          ctx.bezierCurveTo(3.4, -3.2, 3.6, 2.2, 0, 4.4);
          ctx.bezierCurveTo(-3.6, 2.2, -3.4, -3.2, 0, -5.2);
        } else {
          ctx.arc(0, 0.8, 2.6, 0, Math.PI * 2);
        }
        ctx.closePath();
        ctx.fill();
        if (kind !== 3 && veinCol) {
          ctx.strokeStyle = veinCol;
          ctx.lineWidth = 0.55;
          ctx.beginPath();
          ctx.moveTo(0, 2.6);
          ctx.lineTo(0, -3.6);
          ctx.stroke();
        } else if (kind === 3) {
          ctx.fillStyle = '#5c2d16';
          ctx.beginPath();
          ctx.ellipse(0, -1.3, 2.7, 1.35, 0, Math.PI, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      };

      const r = cdMkRng(517);
      const pal = d
        ? ['#DC4A26', '#EA6A2A', '#EAB308', '#F59E0B', '#B93518', '#D97706', '#FBBF24']
        : ['#C93B1D', '#E05A24', '#E6A117', '#F2B830', '#A82E16', '#D4681E', '#EB8424'];
      const vein = d ? 'rgba(255,235,190,0.45)' : 'rgba(120,40,12,0.35)';
      const count = Math.max(48, Math.round(136 * dotScale));
      for (let pass = 0; pass <= 2; pass += 1) {
        for (let i = 0; i < count; i += 1) {
          const t = (i + (r() - 0.5) * 0.9) / count;
          if (t < 0.015 || t > 0.985) continue;
          const x = xStart + span * t;
          const edge = Math.sin(Math.min(1, t * 9) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - t) * 9) * Math.PI * 0.5);
          const mound = (5.4 + Math.sin(t * Math.PI * 4.5 + 0.5) * 1.4 + Math.sin(t * Math.PI * 11 + 1.2) * 0.7) * edge;
          const rimY = cdTopRimY(x, W, boxR);
          const yFrac = pass === 0 ? (0.35 + r() * 0.55) : (pass === 1 ? (0.55 + r() * 0.50) : (0.75 + r() * 0.35));
          const y = rimY - mound * yFrac + (pass === 0 ? 1.2 : 0.2);
          const kind = (i + pass * 3) % 9 === 0 ? 3 : ((i + pass) % 3);
          const sc = (0.62 + r() * 0.36) * (pass === 2 ? 1.05 : 0.92);
          const rot = (r() - 0.5) * 2.4;
          drawLeaf(x, y, sc, rot, kind, pal[(i + pass * 2) % pal.length], vein, pass === 0 ? 0.85 : 0.96);
        }
      }
      ctx.globalAlpha = 1;
    } else {
      // crimson-vinyl 及默认兜底：柔波声浪弧沿 & 丝绸五线谱
      const ridge = cdGenRidgePts(W, 111, 2.8, 6.0, 76, boxR);
      const gf = ctx.createLinearGradient(0, 0, 0, gradH);
      gf.addColorStop(0, d ? 'rgba(255,128,128,0.34)' : 'rgba(244,139,139,0.40)');
      gf.addColorStop(1, d ? 'rgba(255,128,128,0.08)' : 'rgba(252,232,232,0.76)');
      cdTraceUndulatingFill(ctx, ridge.pts, ridge.sh, W, boxR);
      ctx.fillStyle = gf;
      ctx.fill();
      ctx.strokeStyle = d ? 'rgba(255,148,148,0.56)' : 'rgba(236,107,107,0.56)';
      ctx.lineWidth = 0.65;
      ctx.stroke();

      ctx.save();
      ctx.clip();
      ctx.strokeStyle = d ? 'rgba(255,168,168,0.36)' : 'rgba(220,56,56,0.30)';
      ctx.lineWidth = 0.45;
      for (const dy of [0, 1.8]) {
        ctx.beginPath();
        for (let x = 8; x <= W - 8; x += 12) {
          const y = 7.2 + dy + Math.sin(x * 0.025) * 0.8;
          if (x === 8) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      const r = cdMkRng(111);
      const dn = Math.round(70 * dotScale);
      for (let i = 0; i < dn; i += 1) {
        const x = 6 + r() * Math.max(10, W - 12);
        const topY = cdSampleRidgeY(ridge.pts, ridge.sh, W, x, boxR);
        const rimY = cdTopRimY(x, W, boxR);
        const y = topY + 0.8 + r() * Math.max(1.2, rimY - topY - 0.8);
        ctx.fillStyle = i % 3 === 0 ? (d ? '#F5C451' : '#D98A1A') : (d ? '#FFA3A3' : '#E04848');
        ctx.globalAlpha = 0.16 + r() * 0.30;
        ctx.beginPath();
        ctx.arc(x, y, 0.28 + r() * 0.46, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      ctx.strokeStyle = d ? 'rgba(252,165,165,0.42)' : 'rgba(255,255,255,0.78)';
      ctx.lineWidth = 0.85;
      cdTraceCrestStroke(ctx, ridge.pts, ridge.sh, W, boxR);
      ctx.stroke();

      // 1:1 比例精致小音符点缀
      const noteCol = d ? '#FFA3A3' : '#D93838';
      ctx.fillStyle = noteCol;
      ctx.strokeStyle = noteCol;
      ctx.globalAlpha = d ? 0.62 : 0.56;
      const drawTinyNote = (nx, ny, dbl) => {
        ctx.beginPath(); ctx.ellipse(nx, ny, 1.5, 0.95, -0.35, 0, Math.PI * 2); ctx.fill();
        ctx.lineWidth = 0.72; ctx.lineCap = 'round';
        if (dbl) {
          ctx.beginPath(); ctx.ellipse(nx + 7, ny - 0.6, 1.45, 0.95, -0.35, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.moveTo(nx + 1.2, ny - 0.3); ctx.lineTo(nx + 1.2, ny - 4.0); ctx.lineTo(nx + 8.2, ny - 4.5); ctx.lineTo(nx + 8.2, ny - 0.9); ctx.stroke();
        } else {
          ctx.beginPath(); ctx.moveTo(nx + 1.3, ny - 0.3); ctx.lineTo(nx + 1.3, ny - 4.1); ctx.quadraticCurveTo(nx + 3.8, ny - 4.6, nx + 5.2, ny - 3.3); ctx.stroke();
        }
      };
      if (W > 220) drawTinyNote(Math.round(W * 0.22), 8.0, false);
      if (W > 360) drawTinyNote(Math.round(W * 0.64), 7.2, true);
      ctx.globalAlpha = 1;
    }

    // 末步用外框圆角矩形精确镂空，确保顶沿饰带只与外框圆弧外沿刚好接触，0 像素压住外框或侵入框内
    const bezel = 3.5;
    const punchR = boxR + bezel;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(-bezel, 14 - bezel, W + bezel * 2, Math.max(80, H + 60), punchR);
    } else {
      const px = -bezel, py = 14 - bezel, pw2 = W + bezel * 2, ph2 = Math.max(80, H + 60);
      ctx.moveTo(px + punchR, py);
      ctx.arcTo(px + pw2, py, px + pw2, py + ph2, punchR);
      ctx.arcTo(px + pw2, py + ph2, px, py + ph2, punchR);
      ctx.arcTo(px, py + ph2, px, py, punchR);
      ctx.arcTo(px, py, px + pw2, py, punchR);
      ctx.closePath();
    }
    ctx.fill();
    ctx.restore();
  };

  
  const cdDrawSpringCorner = (ctx, W, H, d) => {
    const r = cdMkRng(319);
    const stemCol = d ? 'rgba(134,239,172,0.52)' : 'rgba(90,152,118,0.56)';
    const budCols = d
      ? ['rgba(221,214,254,0.82)', 'rgba(196,181,253,0.78)', 'rgba(167,139,250,0.74)']
      : ['rgba(124,92,230,0.68)', 'rgba(139,92,246,0.62)', 'rgba(167,139,250,0.66)'];
    const petalCol = d ? 'rgba(233,213,255,0.72)' : 'rgba(147,112,238,0.54)';
    const goldCol = d ? 'rgba(253,224,71,0.82)' : 'rgba(234,179,8,0.78)';

    const drawBud = (x, y, ang, len, wid, ci) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.fillStyle = budCols[ci % budCols.length];
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(len * 0.32, -wid, len * 0.85, -wid * 0.72, len, 0);
      ctx.bezierCurveTo(len * 0.85, wid * 0.72, len * 0.32, wid, 0, 0);
      ctx.fill();
      ctx.restore();
    };

    const drawSprig = (x0, y0, cx, cy, x1, y1, pairs, scale) => {
      ctx.save();
      ctx.strokeStyle = stemCol;
      ctx.lineWidth = (1.15 * scale);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx, cy, x1, y1);
      ctx.stroke();

      for (let i = 0; i < pairs; i += 1) {
        const t = 0.28 + (i / Math.max(1, pairs - 1)) * 0.68;
        const mt = 1 - t;
        const px = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
        const py = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
        const tx = 2 * mt * (cx - x0) + 2 * t * (x1 - cx);
        const ty = 2 * mt * (cy - y0) + 2 * t * (y1 - cy);
        const tang = Math.atan2(ty, tx);
        const sz = (1.0 - t * 0.32) * scale;
        const jitterL = (r() - 0.5) * 0.42;
        const jitterR = (r() - 0.5) * 0.42;
        if (r() > 0.14) {
          drawBud(px, py, tang - 0.58 + jitterL, 6.4 * sz, 2.25 * sz, i);
        }
        if (r() > 0.16) {
          drawBud(px, py, tang + 0.58 + jitterR, 6.0 * sz, 2.15 * sz, i + 1);
        }
      }
      const endAng = Math.atan2(y1 - cy, x1 - cx);
      drawBud(x1, y1, endAng + (r() - 0.5) * 0.2, 5.4 * scale, 2.0 * scale, 2);
      ctx.restore();
    };

    const drawMiniBlossom = (x, y, rad, rot) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = petalCol;
      for (let k = 0; k < 5; k += 1) {
        ctx.save();
        ctx.rotate((k * Math.PI * 2) / 5);
        ctx.beginPath();
        ctx.ellipse(rad * 0.58, 0, rad * 0.54, rad * 0.30, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = goldCol;
      ctx.beginPath();
      ctx.arc(0, 0, rad * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const drawLoosePetal = (x, y, ang, len, wid, ci) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.fillStyle = budCols[ci % budCols.length];
      ctx.globalAlpha = d ? 0.68 : 0.56;
      ctx.beginPath();
      ctx.moveTo(-len * 0.5, 0);
      ctx.bezierCurveTo(-len * 0.1, -wid, len * 0.35, -wid * 0.8, len * 0.5, 0);
      ctx.bezierCurveTo(len * 0.35, wid * 0.8, -len * 0.1, wid, -len * 0.5, 0);
      ctx.fill();
      ctx.restore();
    };

    ctx.save();
    ctx.globalAlpha = d ? 0.78 : 0.82;
    drawSprig(W - 122, -2, W - 118, 12, W - 138, 22, 4, 0.82);
    drawSprig(W - 88,  -2, W - 98,  17, W - 88,  36, 5, 0.94);
    drawSprig(W - 58,  -2, W - 66,  24, W - 86,  42, 6, 1.02);
    drawSprig(W - 28,  -2, W - 44,  21, W - 36,  50, 6, 0.98);
    drawSprig(W + 2,   Math.min(12, H * 0.16), W - 26, Math.min(26, H * 0.34), W - 42, Math.min(54, H * 0.62), 5, 0.92);
    drawSprig(W + 2,   Math.min(36, H * 0.44), W - 16, Math.min(48, H * 0.58), W - 30, Math.min(70, H * 0.80), 4, 0.82);
    drawMiniBlossom(W - 64, 15, 6.2, 0.35);
    drawMiniBlossom(W - 22, 34, 5.2, 1.15);
    drawLoosePetal(W - 104, 24, 2.45, 7.2, 2.3, 0);
    drawLoosePetal(W - 72,  46, 1.92, 6.6, 2.1, 1);
    drawLoosePetal(W - 48,  60, 2.75, 6.2, 2.0, 2);
    drawLoosePetal(W - 16,  66, 2.10, 5.8, 1.9, 0);
    drawLoosePetal(W - 136, 14, 2.60, 5.4, 1.8, 1);
    drawSprig(-2, H - 14, 15, H - 22, 32, H - 15, 4, 0.80);
    drawSprig(14, H + 2,  24, H - 12, 40, H - 24, 3, 0.72);
    drawLoosePetal(46, H - 12, -0.45, 6.0, 2.0, 2);
    drawLoosePetal(26, H - 30, -0.82, 5.2, 1.8, 0);
    ctx.restore();
  };

const drawComposerCornerCanvas = (canvas, W, H, themeId, polarity, lowSpec) => {
    // 边角冰晶与氛围微粒位于对话框内部（.surface-composer-card），底色由外角边缘向框内平滑递减至 0
    const dpr = lowSpec ? 1 : Math.min(window.devicePixelRatio || 1, 1.25);
    const pw = Math.max(1, Math.round(W * dpr));
    const ph = Math.max(1, Math.round(H * dpr));
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const d = polarity === 'dark';
    const dotScale = lowSpec ? 0.55 : 1;

    // 锚定在外角顶点处的 5 段平滑径向衰减渐变：外沿最浓，向对话框内部逐层淡化归零
    const drawCornerGlow = (cx, cy, rad, col, op0) => {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      g.addColorStop(0, `rgba(${col},${op0.toFixed(3)})`);
      g.addColorStop(0.28, `rgba(${col},${(op0 * 0.56).toFixed(3)})`);
      g.addColorStop(0.56, `rgba(${col},${(op0 * 0.22).toFixed(3)})`);
      g.addColorStop(0.80, `rgba(${col},${(op0 * 0.06).toFixed(3)})`);
      g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g;
      const x0 = Math.max(0, Math.floor(cx - rad));
      const y0 = Math.max(0, Math.floor(cy - rad));
      const x1 = Math.min(W, Math.ceil(cx + rad));
      const y1 = Math.min(H, Math.ceil(cy + rad));
      if (x1 > x0 && y1 > y0) ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    };

    if (themeId === 'native') {
      drawCornerGlow(W, 0, 150, d ? '138,180,248' : '26,115,232', d ? 0.20 : 0.14);
      drawCornerGlow(0, H, 92, d ? '138,180,248' : '26,115,232', d ? 0.14 : 0.11);
      const rngBranch = cdMkRng(20261216);
      const drawTwig = (x, y, ang, len, depth) => {
        if (depth <= 0 || len < 2.2) return;
        const bend = (rngBranch() - 0.5) * 0.28;
        const mx = x + Math.cos(ang + bend * 0.5) * len * 0.52;
        const my = y + Math.sin(ang + bend * 0.5) * len * 0.52;
        const ex = x + Math.cos(ang + bend) * len;
        const ey = y + Math.sin(ang + bend) * len;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(mx, my, ex, ey);
        ctx.lineWidth = Math.max(0.55, depth * 0.5);
        ctx.lineCap = 'round';
        ctx.stroke();
        if (depth === 1 && rngBranch() < 0.6) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(ex, ey, 1.15, 0, Math.PI * 2);
          ctx.fillStyle = d ? 'rgba(224,242,254,0.68)' : 'rgba(147,197,253,0.84)';
          ctx.fill();
          ctx.restore();
        }
        const sp = 0.36 + rngBranch() * 0.24;
        drawTwig(ex, ey, ang + bend - sp, len * 0.69, depth - 1);
        drawTwig(ex, ey, ang + bend + sp * 0.92, len * 0.67, depth - 1);
      };
      ctx.save();
      const cg = ctx.createLinearGradient(W - 120, 0, W, 80);
      cg.addColorStop(0, d ? '#93C5FD' : '#4285F4');
      cg.addColorStop(0.55, d ? '#60A5FA' : '#1A73E8');
      cg.addColorStop(1, d ? '#3B82F6' : '#1557B0');
      ctx.strokeStyle = cg;
      ctx.globalAlpha = d ? 0.30 : 0.32;
      drawTwig(W - 104, -1, Math.PI * 0.56, 10.0, 3);
      drawTwig(W - 72, -1, Math.PI * 0.60, 13.0, 3);
      drawTwig(W - 40, -1, Math.PI * 0.66, 15.0, 4);
      drawTwig(W - 10, 3, Math.PI * 0.78, 16.5, 4);
      drawTwig(W + 1, Math.min(24, H * 0.26), Math.PI * 0.88, 14.0, 3);
      drawTwig(W + 1, Math.min(48, H * 0.52), Math.PI * 0.96, 12.0, 3);
      drawTwig(W + 1, Math.min(72, H * 0.76), Math.PI * 1.04, 9.5, 2);
      ctx.globalAlpha = d ? 0.26 : 0.28;
      drawTwig(-1, H - 10, -Math.PI * 0.14, 11.5, 3);
      drawTwig(14, H + 1, -Math.PI * 0.38, 10.0, 3);
      ctx.restore();
      cdDrawStippleCorners(ctx, W, H, 518, Math.round(95 * dotScale), d ? '#8AB4F8' : '#1A73E8', d ? '#DBEAFE' : '#4285F4', d);
    } else if (themeId === 'snow-sled') {
      drawCornerGlow(W, 0, 148, d ? '124,181,249' : '157,199,245', d ? 0.28 : 0.36);
      drawCornerGlow(0, H, 92, d ? '124,181,249' : '157,199,245', d ? 0.22 : 0.28);
      ctx.save();
      ctx.strokeStyle = d ? '#CFE7FF' : '#7AAEE6';
      ctx.lineCap = 'round';
      ctx.globalAlpha = d ? 0.30 : 0.36;
      cdDrawFrostFern(ctx, W - 104, 0, Math.PI * 0.54, 10, 2);
      cdDrawFrostFern(ctx, W - 74, 0, Math.PI * 0.58, 13, 3);
      cdDrawFrostFern(ctx, W - 44, 0, Math.PI * 0.64, 15, 3);
      cdDrawFrostFern(ctx, W - 12, 4, Math.PI * 0.78, 17, 3);
      cdDrawFrostFern(ctx, W - 1, Math.min(22, H * 0.26), Math.PI * 0.88, 15, 3);
      cdDrawFrostFern(ctx, W - 1, Math.min(44, H * 0.52), Math.PI * 0.96, 13, 2);
      cdDrawFrostFern(ctx, W - 1, Math.min(68, H * 0.78), Math.PI * 1.04, 10, 2);
      cdDrawFrostFern(ctx, 1, H - 7, -Math.PI * 0.16, 11, 2);
      cdDrawFrostFern(ctx, 12, H - 1, -Math.PI * 0.40, 9, 2);
      ctx.restore();
      // 发丝级淡蓝微裂纹：与原版冰晶枝杈相互交叠穿插
      cdDrawIceCrack(ctx, [[W - 102, 1], [W - 107, 9], [W - 114, 15], [W - 121, 18]], d, 0.90);
      cdDrawIceCrack(ctx, [[W - 107, 9], [W - 101, 16]], d, 0.70);
      cdDrawIceCrack(ctx, [[W - 72, 1], [W - 77, 10], [W - 84, 18], [W - 92, 24], [W - 98, 28]], d, 0.95);
      cdDrawIceCrack(ctx, [[W - 77, 10], [W - 70, 18], [W - 73, 25]], d, 0.72);
      cdDrawIceCrack(ctx, [[W - 84, 18], [W - 88, 27]], d, 0.65);
      cdDrawIceCrack(ctx, [[W - 42, 1], [W - 48, 11], [W - 56, 20], [W - 64, 27], [W - 71, 33]], d, 1.0);
      cdDrawIceCrack(ctx, [[W - 48, 11], [W - 41, 21], [W - 45, 29]], d, 0.75);
      cdDrawIceCrack(ctx, [[W - 56, 20], [W - 53, 30]], d, 0.64);
      cdDrawIceCrack(ctx, [[W - 10, 3], [W - 20, 12], [W - 30, 23], [W - 39, 32], [W - 46, 39]], d, 1.0);
      cdDrawIceCrack(ctx, [[W - 20, 12], [W - 17, 23], [W - 23, 32]], d, 0.76);
      cdDrawIceCrack(ctx, [[W - 30, 23], [W - 26, 34]], d, 0.66);
      cdDrawIceCrack(ctx, [[W - 2, 22], [W - 12, 30], [W - 22, 39], [W - 30, 48]], d, 0.92);
      cdDrawIceCrack(ctx, [[W - 12, 30], [W - 11, 41], [W - 17, 49]], d, 0.70);
      cdDrawIceCrack(ctx, [[W - 2, 44], [W - 12, 51], [W - 20, 59], [W - 26, 66]], d, 0.85);
      cdDrawIceCrack(ctx, [[W - 12, 51], [W - 8, 61]], d, 0.62);
      cdDrawIceCrack(ctx, [[W - 2, 68], [W - 10, 74], [W - 16, 80]], d, 0.76);
      cdDrawIceCrack(ctx, [[2, H - 7], [11, H - 10], [19, H - 14], [27, H - 16]], d, 0.90);
      cdDrawIceCrack(ctx, [[11, H - 10], [15, H - 18], [20, H - 24]], d, 0.70);
      cdDrawIceCrack(ctx, [[12, H - 2], [16, H - 10], [23, H - 18], [28, H - 24]], d, 0.82);
      cdDrawStippleCorners(ctx, W, H, 619, Math.round(160 * dotScale), d ? '#A5D0FC' : '#74AEED', '#FFFFFF', d);
    } else if (themeId === 'violet-bloom') {
      drawCornerGlow(W, 0, 150, '196,181,253', d ? 0.24 : 0.30);
      drawCornerGlow(0, H, 92, '196,181,253', d ? 0.18 : 0.22);
      cdDrawSpringCorner(ctx, W, H, d);
    } else if (themeId === 'willow-rain') {
      drawCornerGlow(W, 0, 148, d ? '45,212,191' : '125,211,252', d ? 0.22 : 0.26);
      drawCornerGlow(0, H, 92, d ? '45,212,191' : '125,211,252', d ? 0.16 : 0.22);
      ctx.save();
      ctx.globalAlpha = d ? 0.62 : 0.70;
      // 右上角 7 枝自然风拂垂柳（长短、弯弧、交叉角度各异，随风微乱）
      cdDrawWillowBranch(ctx, W - 118, 0, W - 122, 13, W - 134, 21, 4, 7.2, d, 401);
      cdDrawWillowBranch(ctx, W - 88,  0, W - 98,  15, W - 94,  33, 5, 8.6, d, 409);
      cdDrawWillowBranch(ctx, W - 56,  0, W - 64,  22, W - 82,  41, 6, 9.4, d, 417);
      cdDrawWillowBranch(ctx, W - 32,  0, W - 46,  19, W - 42,  48, 7, 9.6, d, 423);
      cdDrawWillowBranch(ctx, W - 4,  Math.min(10, H * 0.14), W - 26, Math.min(26, H * 0.34), W - 36, Math.min(54, H * 0.62), 6, 9.0, d, 431);
      cdDrawWillowBranch(ctx, W - 1,  Math.min(30, H * 0.36), W - 12, Math.min(46, H * 0.54), W - 28, Math.min(68, H * 0.76), 5, 8.0, d, 439);
      cdDrawWillowBranch(ctx, W - 1,  Math.min(54, H * 0.62), W - 15, Math.min(66, H * 0.74), W - 14, Math.min(82, H * 0.90), 4, 7.0, d, 447);
      // 几片随风飘散的零星小柳叶
      cdDrawWillowLeaf(ctx, W - 76, 18, 2.35, 6.8, 1.5, d, 0.58);
      cdDrawWillowLeaf(ctx, W - 54, 44, 1.85, 6.2, 1.35, d, 0.52);
      cdDrawWillowLeaf(ctx, W - 26, 62, 2.65, 5.8, 1.3, d, 0.48);
      // 左下角 2 枝自然歪斜小柳枝
      cdDrawWillowBranch(ctx, 0, H - 12, 11, H - 19, 26, H - 20, 4, 7.4, d, 457);
      cdDrawWillowBranch(ctx, 11, H, 23, H - 7, 30, H - 16, 3, 6.6, d, 463);
      ctx.restore();
      cdDrawStippleCorners(ctx, W, H, 420, Math.round(115 * dotScale), d ? '#5EEAD4' : '#38BDF8', '#FFFFFF', d);
      ctx.globalAlpha = 1;
    } else if (themeId === 'autumn-grove') {
      drawCornerGlow(W, 0, 148, d ? '251,146,60' : '253,186,116', d ? 0.22 : 0.26);
      drawCornerGlow(0, H, 92, d ? '245,158,11' : '253,230,138', d ? 0.16 : 0.22);
      const twigCols = d ? ['#FDBA74', '#FCD34D', '#FB923C'] : ['#F59E0B', '#FB923C', '#EA580C'];
      ctx.save();
      ctx.globalAlpha = d ? 0.52 : 0.60;
      // 参照冬日主题布局：右上角沿顶边与右边错落排布大大小小 7 簇枯树枝+沙棘果
      cdDrawMapleTwig(ctx, W - 104, 0, Math.PI * 0.54, 9.5, 2, d, twigCols);
      cdDrawMapleTwig(ctx, W - 74, 0, Math.PI * 0.58, 12.5, 3, d, twigCols);
      cdDrawMapleTwig(ctx, W - 44, 0, Math.PI * 0.64, 14.5, 3, d, twigCols);
      cdDrawMapleTwig(ctx, W - 12, 4, Math.PI * 0.78, 16.5, 3, d, twigCols);
      cdDrawMapleTwig(ctx, W - 1, Math.min(22, H * 0.26), Math.PI * 0.88, 14.5, 3, d, twigCols);
      cdDrawMapleTwig(ctx, W - 1, Math.min(44, H * 0.52), Math.PI * 0.96, 12.0, 2, d, twigCols);
      cdDrawMapleTwig(ctx, W - 1, Math.min(68, H * 0.78), Math.PI * 1.04, 9.5, 2, d, twigCols);
      // 左下角 2 簇呼应小枝
      cdDrawMapleTwig(ctx, 1, H - 7, -Math.PI * 0.16, 10.5, 2, d, twigCols);
      cdDrawMapleTwig(ctx, 12, H - 1, -Math.PI * 0.40, 8.5, 2, d, twigCols);
      ctx.restore();
      cdDrawStippleCorners(ctx, W, H, 519, Math.round(140 * dotScale), d ? '#FB923C' : '#EA7430', d ? '#FDE68A' : '#F59E0B', d);
    } else {
      drawCornerGlow(W, 0, 148, d ? '255,122,122' : '244,138,138', d ? 0.22 : 0.26);
      drawCornerGlow(0, H, 88, d ? '255,122,122' : '244,138,138', d ? 0.14 : 0.18);
      cdDrawMusicCorner(ctx, W, H, d);
      cdDrawStippleCorners(ctx, W, H, 119, Math.round(135 * dotScale), d ? '#FF9494' : '#E86868', d ? '#F5C451' : '#E5A93C', d);
    }
  };

  // 标记官方附着在输入框上的节日积雪/结霜装饰层（开启本插件「输入框边角纹理」时通过 CSS 隐藏，关闭时立即恢复）
  const tagOfficialComposerDecor = (composer, innerCard) => {
    const cr = composer.getBoundingClientRect();
    if (!cr || cr.width < 120 || cr.height < 24) return;
    const containers = [composer, innerCard, composer.parentElement].filter(Boolean);
    const seen = new Set();
    for (const parent of containers) {
      const children = parent.children || [];
      for (let i = 0; i < children.length; i += 1) {
        const el = children[i];
        if (!el || seen.has(el) || el === composer || el === innerCard) continue;
        seen.add(el);
        if (el.hasAttribute('data-atk-owned') || el.closest?.('[data-atk-owned="1"]')) continue;
        if (el.contains(composer) || (innerCard && el.contains(innerCard))) continue;
        if (el.querySelector?.('textarea, input, button, [contenteditable="true"], [role="textbox"]')) continue;
        if ((el.textContent || '').trim().length > 0) continue;

        const ident = `${el.id || ''} ${typeof el.className === 'string' ? el.className : ''} ${el.getAttribute('data-testid') || ''} ${el.getAttribute('aria-label') || ''} ${el.getAttribute('alt') || ''} ${el.getAttribute('src') || ''}`;
        if (OFFICIAL_COMPOSER_FX_RE.test(ident)) {
          el.setAttribute('data-atk-official-composer-fx', '1');
          continue;
        }

        let cs = null;
        try { cs = getComputedStyle(el); } catch {}
        if (!cs || (cs.position !== 'absolute' && cs.position !== 'fixed')) continue;
        if (cs.pointerEvents !== 'none' && el.getAttribute('aria-hidden') !== 'true') continue;
        const tag = (el.tagName || '').toUpperCase();
        const hasGraphic = tag === 'SVG' || tag === 'CANVAS' || tag === 'IMG'
          || Boolean(el.querySelector?.('svg, canvas, img'))
          || (cs.backgroundImage && cs.backgroundImage !== 'none');
        if (!hasGraphic) continue;

        const r = el.getBoundingClientRect();
        if (!r || r.width < 20 || r.height < 4) continue;
        const isTopStrip = r.width >= cr.width * 0.38 && r.height <= 48 && r.bottom >= cr.top - 14 && r.top <= cr.top + 22;
        const isFullOverlay = r.width >= cr.width * 0.55 && r.height >= cr.height * 0.55 && Math.abs(r.left - cr.left) <= 24 && Math.abs(r.top - cr.top) <= 24;
        const isCornerOverlay = r.width >= 24 && r.height >= 24 && r.width <= cr.width * 0.65 && (
          (r.right >= cr.right - 22 && r.top <= cr.top + 26) ||
          (r.left <= cr.left + 22 && r.bottom >= cr.bottom - 26)
        );
        if (isTopStrip || isFullOverlay || isCornerOverlay) {
          el.setAttribute('data-atk-official-composer-fx', '1');
        }
      }
    }
  };

  const findComposerTargets = () => {
    const raw = Array.from(document.querySelectorAll('.surface-composer, [data-side-panel-composer], [data-testid="side-question-tab-composer"]'));
    const list = raw.length > 0 ? raw : Array.from(document.querySelectorAll('#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"]'));
    // 若存在嵌套命中，仅保留最内层的输入框外框，避免重复挂载两层
    return list.filter((el) => {
      if (el.closest?.('[data-atk-owned="1"]')) return false;
      const r = el.getBoundingClientRect?.();
      if (!r || r.width < 120 || r.height < 24) return false;
      return !list.some((other) => other !== el && el.contains(other));
    });
  };

  let decorResizeObs = null;
  let decorResizeTimer = 0;
  let decorObservedHosts = new WeakSet();

  const clearComposerDecor = () => {
    if (decorResizeTimer) { clearTimeout(decorResizeTimer); decorResizeTimer = 0; }
    if (decorResizeObs) { try { decorResizeObs.disconnect(); } catch {} decorResizeObs = null; }
    decorObservedHosts = new WeakSet();
    document.querySelectorAll('.atk-composer-top-art, .atk-composer-corner-art').forEach((el) => el.remove());
    document.querySelectorAll('[data-atk-composer-host="1"]').forEach((el) => el.removeAttribute('data-atk-composer-host'));
    document.querySelectorAll('[data-atk-composer-card-host="1"]').forEach((el) => el.removeAttribute('data-atk-composer-card-host'));
  };

  const ensureDecorResizeObserver = () => {
    if (decorResizeObs || typeof ResizeObserver !== 'function') return;
    decorResizeObs = new ResizeObserver(() => {
      if (disposed || document.hidden) return;
      if (decorResizeTimer) clearTimeout(decorResizeTimer);
      // 65ms 防抖：吞掉小窗切换会话时官方 L7 padding-left 56px 瞬时跳变，等尺寸稳定后再 1:1 精准重绘
      decorResizeTimer = setTimeout(() => {
        decorResizeTimer = 0;
        if (disposed || document.hidden) return;
        const st = readState();
        const cfg = readSettings();
        const th = findThemeById(st.themeId);
        const sl = getResolvedSlotIds(st, cfg);
        const pol = !th ? ((st.mode === 'light' || st.mode === 'dark') ? st.mode : resolveNativePolarity()) : (st.mode === 'auto' ? resolveSystemMode() : st.mode);
        syncComposerDecor(getThemeMetaById(sl.stageDecorId), pol, cfg);
      }, 65);
    });
  };

  const syncComposerDecor = (theme, polarity, cfg) => {
    if (disposed) return;
    if (!theme || !polarity || !cfg || !cfg.composerDecor) {
      clearComposerDecor();
      return;
    }
    const lowSpec = Boolean(cfg.lowSpecMode);
    const baseSig = `${theme.id}|${polarity}|${lowSpec ? 1 : 0}`;
    const hosts = findComposerTargets();
    const activeHosts = new Set(hosts);
    ensureDecorResizeObserver();

    // 清理已失效宿主上的残留节点
    document.querySelectorAll('[data-atk-composer-host="1"]').forEach((el) => {
      if (!activeHosts.has(el)) {
        el.removeAttribute('data-atk-composer-host');
        el.querySelectorAll(':scope > .atk-composer-top-art, :scope > .atk-composer-corner-art').forEach((n) => n.remove());
      }
    });

    for (const host of hosts) {
      const innerCard = host.querySelector(':scope > .surface-composer-card') || host.querySelector('.surface-composer-card') || host;
      if (host.getAttribute('data-atk-composer-host') !== '1') host.setAttribute('data-atk-composer-host', '1');
      if (innerCard.getAttribute('data-atk-composer-card-host') !== '1') innerCard.setAttribute('data-atk-composer-card-host', '1');
      // 清理曾挂在 host 外层的角纹节点，确保冰晶/角纹正确归位到对话框内部卡片
      if (innerCard !== host) {
        host.querySelectorAll(':scope > .atk-composer-corner-art').forEach((n) => n.remove());
      }
      const childSig = `${host.childElementCount}|${innerCard.childElementCount}|${host.parentElement?.childElementCount || 0}`;
      if (composerOfficialTagSig.get(host) !== childSig) {
        composerOfficialTagSig.set(host, childSig);
        tagOfficialComposerDecor(host, innerCard);
      }
      if (decorResizeObs && !decorObservedHosts.has(host)) {
        decorObservedHosts.add(host);
        try { decorResizeObs.observe(host); } catch {}
      }

      const wantTop = cfg.composerTopArt !== false && theme.id !== 'native';
      const wantCorner = cfg.composerCornerArt !== false;
      const hr = host.getBoundingClientRect();
      const cr = innerCard.getBoundingClientRect();
      let boxR = 22;
      try {
        const parsedR = parseFloat(getComputedStyle(host).borderTopLeftRadius);
        if (Number.isFinite(parsedR) && parsedR > 0) boxR = Math.max(10, Math.min(30, parsedR));
      } catch {}
      const topW = Math.max(120, Math.round(hr.width));
      const topH = 26;
      const cornerW = Math.max(120, Math.round(cr.width || hr.width));
      const cornerH = Math.max(40, Math.round(cr.height || hr.height));

      let topEl = host.querySelector(':scope > .atk-composer-top-art');
      if (!wantTop) {
        if (topEl) {
          const oldCv = topEl.querySelector('canvas');
          if (oldCv) { oldCv.width = 0; oldCv.height = 0; }
          topEl.remove();
        }
      } else {
        if (!topEl) {
          topEl = markNode(document.createElement('div'));
          topEl.className = 'atk-composer-top-art';
          topEl.setAttribute('aria-hidden', 'true');
          host.prepend(topEl);
        }
        if (topEl.style.left) topEl.style.left = '';
        if (topEl.style.right) topEl.style.right = '';
        let topCv = topEl.querySelector(':scope > canvas');
        if (!topCv) {
          topEl.innerHTML = '';
          topCv = markNode(document.createElement('canvas'));
          topEl.appendChild(topCv);
        }
        const topSig = `${baseSig}|${topW}x${topH}|${Math.round(boxR)}`;
        const prevTopW = Number(topEl.getAttribute('data-atk-decor-w') || 0);
        const prevTopR = Number(topEl.getAttribute('data-atk-decor-r') || 0);
        const prevTopBase = topEl.getAttribute('data-atk-decor-base') || '';
        if (prevTopBase !== baseSig || Math.abs(topW - prevTopW) >= 2 || Math.abs(Math.round(boxR) - prevTopR) >= 1) {
          drawComposerTopCanvas(topCv, topW, topH, theme.id, polarity, lowSpec, boxR);
          topEl.setAttribute('data-atk-decor-sig', topSig);
          topEl.setAttribute('data-atk-decor-base', baseSig);
          topEl.setAttribute('data-atk-decor-w', String(topW));
          topEl.setAttribute('data-atk-decor-r', String(Math.round(boxR)));
        }
      }

      let cornerEl = innerCard.querySelector(':scope > .atk-composer-corner-art');
      if (!wantCorner) {
        if (cornerEl) {
          const oldCv = cornerEl.querySelector('canvas');
          if (oldCv) { oldCv.width = 0; oldCv.height = 0; }
          cornerEl.remove();
        }
      } else {
        if (!cornerEl) {
          cornerEl = markNode(document.createElement('div'));
          cornerEl.className = 'atk-composer-corner-art';
          cornerEl.setAttribute('aria-hidden', 'true');
          innerCard.prepend(cornerEl);
        }
        let cornerCv = cornerEl.querySelector(':scope > canvas');
        if (!cornerCv) {
          cornerEl.innerHTML = '';
          cornerCv = markNode(document.createElement('canvas'));
          cornerEl.appendChild(cornerCv);
        }
        const cornerSig = `${baseSig}|${cornerW}x${cornerH}`;
        const prevCW = Number(cornerEl.getAttribute('data-atk-decor-w') || 0);
        const prevCH = Number(cornerEl.getAttribute('data-atk-decor-h') || 0);
        const prevCBase = cornerEl.getAttribute('data-atk-decor-base') || '';
        if (prevCBase !== baseSig || Math.abs(cornerW - prevCW) >= 2 || Math.abs(cornerH - prevCH) >= 2) {
          drawComposerCornerCanvas(cornerCv, cornerW, cornerH, theme.id, polarity, lowSpec);
          cornerEl.setAttribute('data-atk-decor-sig', cornerSig);
          cornerEl.setAttribute('data-atk-decor-base', baseSig);
          cornerEl.setAttribute('data-atk-decor-w', String(cornerW));
          cornerEl.setAttribute('data-atk-decor-h', String(cornerH));
        }
      }
    }
  };

  // ==========================================================================
  // 主刷新循环
  // ==========================================================================
  const applyAll = (opts = {}) => {
    if (disposed) return;
    const html = document.documentElement;
    const st = readState();
    const cfg = readSettings();
    syncNativeChineseLocale(cfg);
    const theme = findThemeById(st.themeId);
    const nativeForced = !theme && (st.mode === 'light' || st.mode === 'dark');
    const polarity = !theme ? (nativeForced ? st.mode : null) : (st.mode === 'auto' ? resolveSystemMode() : st.mode);
    const effectivePolarity = polarity || resolveNativePolarity();
    const slots = getResolvedSlotIds(st, cfg);
    const iconMeta = getThemeMetaById(slots.iconId);
    const stageMeta = getThemeMetaById(slots.stageDecorId);
    const paletteDepth = clampStep(cfg.paletteDepth, 0.2, 1.5, 0.1, 1.0);
    const strongContrast = cfg.contrast === 'strong';
    lastStrongContrast = strongContrast;

    const visualSig = `${theme ? theme.id : 'native'}|${effectivePolarity}|${strongContrast ? 1 : 0}|${paletteDepth}|${slots.ambientId}|${slots.stageDecorId}|${slots.iconId}`;
    const isVisualSwap = Boolean(lastAppliedVisualSig && lastAppliedVisualSig !== visualSig);
    lastAppliedVisualSig = visualSig;
    if (isVisualSwap && !document.hidden) {
      html.setAttribute('data-atk-switching', '1');
      if (switchClearRaf) { cancelAnimationFrame(switchClearRaf); switchClearRaf = 0; }
      if (switchClearTimer) { clearTimeout(switchClearTimer); switchClearTimer = 0; }
      const clearSwitching = () => {
        switchClearRaf = 0;
        if (switchClearTimer) { clearTimeout(switchClearTimer); switchClearTimer = 0; }
        if (!disposed && document.documentElement) document.documentElement.removeAttribute('data-atk-switching');
      };
      switchClearTimer = setTimeout(clearSwitching, 120);
      switchClearRaf = requestAnimationFrame(() => {
        switchClearRaf = requestAnimationFrame(clearSwitching);
      });
    }

    syncFeatureAttributes(cfg, slots);
    ensureStyleTag('atk-base-style', BUNDLE.baseCss || '');

    const extrasCssParts = [];
    const ambThemeObj = BUNDLE.themes.find((t) => t.id === slots.ambientId);
    const stgThemeObj = BUNDLE.themes.find((t) => t.id === slots.stageDecorId);
    if (ambThemeObj && ambThemeObj.extrasCss) extrasCssParts.push(ambThemeObj.extrasCss);
    if (stgThemeObj && stgThemeObj.id !== slots.ambientId && stgThemeObj.extrasCss) extrasCssParts.push(stgThemeObj.extrasCss);

    if (polarity && theme) {
      html.setAttribute('data-atk-mode', polarity);
      html.setAttribute('data-atk-theme-id', theme.id);
      if (strongContrast) html.setAttribute('data-atk-contrast', 'strong');
      else html.removeAttribute('data-atk-contrast');
      ensureStyleTag('atk-theme-vars', buildThemeVarsCss(theme, polarity, strongContrast, paletteDepth, iconMeta, false));
      ensureStyleTag('atk-theme-extras', extrasCssParts.join('\n'));
    } else {
      if (nativeForced || strongContrast || paletteDepth !== 1.0) {
        html.setAttribute('data-atk-mode', effectivePolarity);
      } else {
        html.removeAttribute('data-atk-mode');
      }
      html.setAttribute('data-atk-theme-id', 'native');
      if (strongContrast) html.setAttribute('data-atk-contrast', 'strong');
      else html.removeAttribute('data-atk-contrast');
      ensureStyleTag('atk-theme-vars', buildThemeVarsCss(null, effectivePolarity, strongContrast, paletteDepth, iconMeta, nativeForced));
      ensureStyleTag('atk-theme-extras', extrasCssParts.join('\n'));
    }

    syncCurtainColor(theme || (nativeForced ? ATK_NATIVE_THEME_META : null), theme ? polarity : (nativeForced ? effectivePolarity : null));
    syncSidecarTheme(theme, effectivePolarity, true, iconMeta, strongContrast, paletteDepth);
    syncOfficialHolidayState();
    syncThemeExtras(slots.ambientId, slots.stageDecorId, effectivePolarity, cfg);
    syncPluginLogo(theme || iconMeta, effectivePolarity);
    syncSidebarIcons(iconMeta, effectivePolarity, cfg);
    syncComposerDecor(stageMeta, effectivePolarity, cfg);
    syncModalOpenState();
    tagOfficialContextRing();
    ensureSettingsButtons(theme, polarity);
    if (!opts || !opts.skipPanelRebuild) ensureSettingsPanel(true);
    ensureDockBar(theme, polarity, cfg);
    if (isVisualSwap && cfg.liveMetricsPill) updateLivePillText();
  };

  // 后台休眠 & 快捷键 & 外部点击关闭弹层
  const syncHidden = () => {
    if (disposed || !document.documentElement) return;
    if (document.hidden) document.documentElement.setAttribute('data-atk-window-hidden', '1');
    else document.documentElement.removeAttribute('data-atk-window-hidden');
  };
  const COMPOSER_FOCUS_SEL = '#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer';
  const syncComposerFocus = () => {
    const html = document.documentElement;
    if (disposed || !html) return;
    let focused = false;
    if (document.hasFocus()) {
      const ae = document.activeElement;
      if (ae && ae !== document.body && ae !== html) {
        focused = Boolean(ae.closest?.(COMPOSER_FOCUS_SEL));
      }
      if (!focused) {
        const primary = getPrimaryComposer();
        try { if (primary && primary.matches(':focus-within')) focused = true; } catch {}
      }
    }
    const wasFocused = html.getAttribute('data-atk-composer-focused') === '1';
    if (focused && !wasFocused) html.setAttribute('data-atk-composer-focused', '1');
    else if (!focused && wasFocused) html.removeAttribute('data-atk-composer-focused');
  };
  let focusSyncTimer = 0;
  const scheduleComposerFocusSync = () => {
    if (disposed || focusSyncTimer) return;
    focusSyncTimer = setTimeout(() => {
      focusSyncTimer = 0;
      syncComposerFocus();
    }, 0);
  };
  addListener(document, 'focusin', syncComposerFocus, true);
  addListener(document, 'focusout', () => { syncComposerFocus(); scheduleComposerFocusSync(); }, true);
  addListener(document, 'pointerdown', scheduleComposerFocusSync, true);
  addListener(window, 'blur', () => {
    if (!disposed && document.documentElement) document.documentElement.removeAttribute('data-atk-composer-focused');
  });
  addListener(window, 'focus', () => { syncComposerFocus(); cachedPrimaryComposer = null; scheduleDockFollow(); });
  addListener(window, 'pagehide', () => { if (prefsPushTimer || prefsDirty) flushPrefsToDaemonNow(true); });
  addListener(window, 'beforeunload', () => { if (prefsPushTimer || prefsDirty) flushPrefsToDaemonNow(true); });
  addListener(document, 'visibilitychange', () => {
    syncHidden();
    syncComposerFocus();
    if (disposed) return;
    if (document.hidden) {
      if (prefsPushTimer || prefsDirty) flushPrefsToDaemonNow(true);
      if (liveTimerId) { clearInterval(liveTimerId); liveTimerId = 0; }
      if (dockAlignTimer) { clearInterval(dockAlignTimer); dockAlignTimer = 0; }
    } else {
      // 从托盘/最小化恢复时 DOM 布局可能已在不可见期间变化：清掉 composer 缓存、恢复轮询并重新贴附胶囊
      cachedPrimaryComposer = null;
      const _st = readState();
      const _cfg = readSettings();
      const _th = findThemeById(_st.themeId);
      const _pol = !_th ? null : (_st.mode === 'auto' ? resolveSystemMode() : _st.mode);
      ensureDockBar(_th, _pol, _cfg);
      scheduleDockFollow();
    }
  });
  const notifyRouteSwitch = () => {
    if (disposed) return;
    const cid = getCurrentConversationId();
    if (cid !== lastLiveCid) {
      handleConversationChange(cid);
    }
  };
  addListener(window, 'popstate', notifyRouteSwitch);
  addListener(window, 'hashchange', notifyRouteSwitch);
  let routeCheckRaf = 0;
  const scheduleRouteCheck = () => {
    if (disposed || routeCheckRaf) return;
    routeCheckRaf = requestAnimationFrame(() => {
      routeCheckRaf = 0;
      if (!disposed) notifyRouteSwitch();
    });
  };
  let historyRoutePatched = false;
  let origPushState = null;
  let origReplaceState = null;
  try {
    if (window.navigation && typeof window.navigation.addEventListener === 'function') {
      // Navigation API 能覆盖 pushState/replaceState 等同文档导航；currententrychange 在 URL 提交后触发
      addListener(window.navigation, 'navigate', scheduleRouteCheck);
      addListener(window.navigation, 'currententrychange', scheduleRouteCheck);
    }
    // 同时保留 history 包装作为兜底；两端都触发时 scheduleRouteCheck 会自行去重
    if (window.history && typeof window.history.pushState === 'function') {
      origPushState = window.history.pushState;
      origReplaceState = window.history.replaceState;
      const wrapHistory = (orig) => function (...args) {
        const ret = orig.apply(this, args);
        scheduleRouteCheck();
        return ret;
      };
      window.history.pushState = wrapHistory(origPushState);
      window.history.replaceState = wrapHistory(origReplaceState);
      historyRoutePatched = true;
    }
  } catch {}
  let dockResizeRaf = 0;
  const scheduleDockResize = () => {
    if (disposed || dockResizeRaf) return;
    dockResizeRaf = requestAnimationFrame(() => {
      dockResizeRaf = 0;
      if (!disposed) {
        positionDockBar();
        const lc = document.getElementById('atk-live-card');
        if (lc && lc.isConnected) positionLiveCard(lc);
      }
    });
  };
  addListener(window, 'resize', scheduleDockResize);
  syncHidden();
  syncComposerFocus();

  addListener(document, 'click', (ev) => {
    if (liveCardPinned) {
      const card = document.getElementById('atk-live-card');
      const pill = document.getElementById('atk-live-pill');
      if (!card?.contains(ev.target) && !pill?.contains(ev.target)) {
        removeLiveCard();
      }
    }

  });

  addListener(document, 'keydown', (ev) => {
    if (disposed) return;
    if (ev.key === 'Escape' && document.getElementById('atk-stats-backdrop')) {
      closeStatsModal();
      return;
    }
    if (ev.key === 'Escape' && document.getElementById('atk-live-card')) {
      removeLiveCard();
      return;
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && String(ev.key || '').toLowerCase() === 'm') {
      ev.preventDefault();
      if (document.getElementById('atk-stats-backdrop')) closeStatsModal();
      else openStatsModal();
    }
  });

  // 监听原生设置弹窗打开（过滤自身 UI 变动防自触发，并借 requestIdleCallback 避开流式打字/动画帧）
  let obsTimer = 0;
  let obsIdleId = 0;
  let lastDomWsPresent = null;
  const runDomObsWork = () => {
    obsIdleId = 0;
    if (disposed || document.hidden) return;
    const st = readState();
    const cfg = readSettings();
    const theme = findThemeById(st.themeId);
    const nativeForced = !theme && (st.mode === 'light' || st.mode === 'dark');
    const pol = !theme ? (nativeForced ? st.mode : null) : (st.mode === 'auto' ? resolveSystemMode() : st.mode);
    const effPol = pol || resolveNativePolarity();
    const slots = getResolvedSlotIds(st, cfg);
    const iconMeta = getThemeMetaById(slots.iconId);
    const paletteDepth = clampStep(cfg.paletteDepth, 0.2, 1.5, 0.1, 1.0);
    const strongContrast = cfg.contrast === 'strong';
    if (document.querySelector('[data-slot="toggle-group"]')) {
      ensureSettingsButtons(theme, pol);
      ensureSettingsPanel(false);
    }
    syncSidecarTheme(theme, effPol, false, iconMeta, strongContrast, paletteDepth);
    syncPluginLogo(theme || iconMeta, effPol);
    syncSidebarIcons(iconMeta, effPol, cfg);
    syncModalOpenState();
    tagOfficialContextRing();
    const wsNow = Boolean(document.querySelector('#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer, [data-testid="conversation-view"]'));
    if (wsNow !== lastDomWsPresent) {
      lastDomWsPresent = wsNow;
      if (typeof window.__ATK_EXTRAS_REFRESH__ === 'function') {
        try { window.__ATK_EXTRAS_REFRESH__({ workspaceVisibleChanged: true, __fromApplyAll: true }); } catch {}
      }
    }
    if (document.querySelector('[data-radix-popper-content-wrapper], [data-slot="popover-content"]')) {
      scanVisibleOfficialPopovers();
    }
  };
  let clickSyncTimer1 = 0;
  let clickSyncTimer2 = 0;
  const scheduleSettingsSync = () => {
    if (disposed || document.hidden) return;
    const st = readState();
    const theme = findThemeById(st.themeId);
    const nativeForced = !theme && (st.mode === 'light' || st.mode === 'dark');
    const pol = !theme ? (nativeForced ? st.mode : null) : (st.mode === 'auto' ? resolveSystemMode() : st.mode);
    if (document.querySelector('[data-slot="toggle-group"]')) {
      ensureSettingsButtons(theme, pol);
      ensureSettingsPanel(false);
    }
  };

  // 流式回复会持续修改气泡/代码块内部的文本与节点；这些变化不影响设置面板、侧栏图标、额度环等
  // DOM 观察任务，直接跳过可避免生成期间反复排队 runDomObsWork。
  const DOM_OBS_CHAT_SEL = '[data-testid="agent-message-bubble"], [data-testid="user-message-bubble"], .agy-user-bubble, [data-markdown-root], .prose, .markdown, pre, code, .shimmer-text-track';
  const domObs = new MutationObserver((mutations) => {
    if (disposed || document.hidden || obsTimer || obsIdleId) return;
    let hasExternal = false;
    const checkN = Math.min(mutations.length, 10);
    for (let i = 0; i < checkN; i += 1) {
      const m = mutations[i];
      if (!m) continue;
      if (m.type === 'attributes') {
        const attr = String(m.attributeName || '');
        if (!attr || attr.startsWith('data-atk-')) continue;
      }
      const t = m.target;
      if (t && t.nodeType === 1 && (t.hasAttribute?.('data-atk-owned') || t.closest?.('[data-atk-owned="1"]'))) continue;
      const targetEl = t && t.nodeType === 1 ? t : t?.parentElement;
      if (targetEl && targetEl.closest?.(DOM_OBS_CHAT_SEL)) continue;
      hasExternal = true;
      break;
    }
    if (!hasExternal) return;
    const isStreaming = document.documentElement?.getAttribute('data-atk-streaming') === '1';
    const hasToggleMissing = Boolean(
      document.querySelector('[data-slot="toggle-group"]') &&
      (!document.querySelector('[data-atk-theme-toggle-group="1"]') || !document.getElementById('atk-settings-panel'))
    );
    const delay = hasToggleMissing ? 120 : (isStreaming ? 1800 : 520);
    obsTimer = setTimeout(() => {
      obsTimer = 0;
      if (disposed || document.hidden) return;
      if (hasToggleMissing) {
        runDomObsWork();
      } else if (typeof window.requestIdleCallback === 'function') {
        obsIdleId = window.requestIdleCallback(runDomObsWork, { timeout: 900 });
      } else {
        runDomObsWork();
      }
    }, delay);
  });
  const obsOpts = {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['style', 'class', 'hidden', 'aria-hidden', 'data-state', 'aria-expanded'],
  };
  if (document.body) {
    domObs.observe(document.body, obsOpts);
  } else {
    addListener(document, 'DOMContentLoaded', () => {
      if (!disposed && document.body) {
        domObs.observe(document.body, obsOpts);
      }
    });
  }

  // 点击文件夹时下一帧立即同步开合图标（零迟滞）；点击其它区域时按需补检设置面板
  addListener(document, 'click', (ev) => {
    if (disposed) return;
    const target = ev.target;
    if (!target || target.closest?.('[data-atk-owned="1"]')) return;
    const folderHdr = target.closest?.('button[data-testid="project-header"]');
    if (folderHdr) {
      requestAnimationFrame(() => { if (!disposed) syncSingleFolderIcon(folderHdr); });
      setTimeout(() => { if (!disposed) syncSingleFolderIcon(folderHdr); }, 70);
      return;
    }
    if (document.getElementById('atk-settings-panel') && document.querySelector('[data-atk-theme-toggle-group="1"]')) return;
    if (clickSyncTimer1) clearTimeout(clickSyncTimer1);
    if (clickSyncTimer2) clearTimeout(clickSyncTimer2);
    clickSyncTimer1 = setTimeout(() => { clickSyncTimer1 = 0; scheduleSettingsSync(); }, 100);
    clickSyncTimer2 = setTimeout(() => { clickSyncTimer2 = 0; scheduleSettingsSync(); }, 420);
  }, true);
  addListener(document, 'visibilitychange', () => {
    if (!disposed && !document.hidden) {
      setTimeout(() => { if (!disposed && !document.hidden) runDomObsWork(); }, 120);
    }
  });

  try {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    addListener(mq, 'change', () => { if (!disposed && readState().mode === 'auto') applyAll(); });
  } catch {}

  // 响应 Sidecar iframe 加载完成握手，彻底消除首次打开统计面板漏收主题配色与主图标的竞态
  if (IS_TOP_WINDOW) {
    addListener(window, 'message', (ev) => {
      if (disposed || !ev || !ev.data || ev.data.type !== 'atk-sidecar-ready') return;
      const st = readState();
      const cfg = readSettings();
      const theme = findThemeById(st.themeId);
      const nativeForced = !theme && (st.mode === 'light' || st.mode === 'dark');
      const effPol = !theme ? (nativeForced ? st.mode : resolveNativePolarity()) : (st.mode === 'auto' ? resolveSystemMode() : st.mode);
      const slots = getResolvedSlotIds(st, cfg);
      const iconMeta = getThemeMetaById(slots.iconId);
      const paletteDepth = clampStep(cfg.paletteDepth, 0.2, 1.5, 0.1, 1.0);
      const strongContrast = cfg.contrast === 'strong';
      syncSidecarTheme(theme, effPol, true, iconMeta, strongContrast, paletteDepth);
    });
  }

  // 监听 html 内联 style / class / data-theme 变化，仅在原生「对比度」或「浅色/暗色」真实切换时同步
  let lastNativePolaritySeen = resolveNativePolarity();
  let lastNativeStrongSeen = detectNativeStrongContrast();
  const htmlStyleObs = new MutationObserver((mutations) => {
    if (disposed) return;
    let checkStyle = false;
    let checkHoliday = false;
    let checkNativePol = false;
    for (let i = 0; i < mutations.length; i += 1) {
      const name = String(mutations[i]?.attributeName || '');
      if (!name || name.startsWith('data-atk-')) continue;
      if (name === 'style') checkStyle = true;
      else if (name === 'class' || name === 'data-theme') { checkHoliday = true; checkNativePol = true; }
      else if (HOLIDAY_ATTR_RE.test(name)) checkHoliday = true;
    }
    let needApply = false;
    if (checkStyle) {
      const nowStrong = detectNativeStrongContrast();
      if (nowStrong !== lastNativeStrongSeen) {
        lastNativeStrongSeen = nowStrong;
        const nextC = nowStrong ? 'strong' : 'default';
        if (readSettings().contrast !== nextC) {
          writeSettings({ ...readSettings(), contrast: nextC });
        }
        needApply = true;
      }
    }
    if (checkNativePol) {
      const nowPol = resolveNativePolarity();
      if (nowPol !== lastNativePolaritySeen) {
        lastNativePolaritySeen = nowPol;
        const stNow = readState();
        if (!findThemeById(stNow.themeId) && stNow.mode === 'auto') needApply = true;
      }
    }
    if (needApply) applyAll();
    if (checkHoliday) syncOfficialHolidayState();
  });
  if (document.documentElement) {
    htmlStyleObs.observe(document.documentElement, { attributes: true });
  }

  window.__ATK_DISPOSE__ = () => {
    if (disposed) return;
    disposed = true;
    themeVarsCssCache.clear();
    if (obsTimer) { clearTimeout(obsTimer); obsTimer = 0; }
    if (clickSyncTimer1) { clearTimeout(clickSyncTimer1); clickSyncTimer1 = 0; }
    if (clickSyncTimer2) { clearTimeout(clickSyncTimer2); clickSyncTimer2 = 0; }
    if (obsIdleId && typeof window.cancelIdleCallback === 'function') { window.cancelIdleCallback(obsIdleId); obsIdleId = 0; }
    if (prefsPushTimer || prefsDirty) flushPrefsToDaemonNow(true);
    if (autoQuotaTimer) { clearTimeout(autoQuotaTimer); autoQuotaTimer = 0; }
    if (liveCardHideTimer) { clearTimeout(liveCardHideTimer); liveCardHideTimer = 0; }
    if (dockRemoveTimer) { clearTimeout(dockRemoveTimer); dockRemoveTimer = 0; }
    if (modalClearTimer) { clearTimeout(modalClearTimer); modalClearTimer = 0; }
    if (focusSyncTimer) { clearTimeout(focusSyncTimer); focusSyncTimer = 0; }
    if (dockResizeRaf) { cancelAnimationFrame(dockResizeRaf); dockResizeRaf = 0; }
    if (dockFollowRaf) { cancelAnimationFrame(dockFollowRaf); dockFollowRaf = 0; }
    for (const t of dockFollowTimers) clearTimeout(t);
    dockFollowTimers = [];
    if (pendingPillTimer) { clearTimeout(pendingPillTimer); pendingPillTimer = 0; }
    if (routeCheckRaf) { cancelAnimationFrame(routeCheckRaf); routeCheckRaf = 0; }
    if (liveAbortController) {
      try { liveAbortController.abort(); } catch {}
      liveAbortController = null;
    }
    if (dockResizeObs) {
      try { dockResizeObs.disconnect(); } catch {}
      dockResizeObs = null;
      dockObservedComposer = null;
    }
    if (liveTimerId) clearInterval(liveTimerId);
    if (dockAlignTimer) clearInterval(dockAlignTimer);
    if (switchClearRaf) { cancelAnimationFrame(switchClearRaf); switchClearRaf = 0; }
    if (switchClearTimer) { clearTimeout(switchClearTimer); switchClearTimer = 0; }
    domObs.disconnect();
    htmlStyleObs.disconnect();
    stopLiveI18n(true);
    if (typeof activeExtrasDispose === 'function') {
      try { activeExtrasDispose(); } catch {}
    }
    removeLiveCard();
    closeStatsModal();
    syncPluginLogo(null, null);
    syncSidebarIcons(null, null, null);
    for (const item of boundListeners) {
      try { item.el.removeEventListener(item.type, item.fn, item.opts); } catch {}
    }
    if (historyRoutePatched) {
      try { window.history.pushState = origPushState; window.history.replaceState = origReplaceState; } catch {}
      historyRoutePatched = false;
    }
    document.querySelectorAll('[data-atk-owned="1"]').forEach((el) => el.remove());
    document.querySelectorAll('[data-atk-official-ctx-ring="1"]').forEach((el) => el.removeAttribute('data-atk-official-ctx-ring'));
    document.querySelectorAll('[data-atk-official-composer-fx="1"]').forEach((el) => el.removeAttribute('data-atk-official-composer-fx'));
    document.querySelectorAll('[data-atk-theme-toggle-group="1"]').forEach((el) => el.removeAttribute('data-atk-theme-toggle-group'));
    clearComposerDecor();
    const html = document.documentElement;
    if (html) {
      const subAttrs = Object.values(SUB_FEATURE_MAP).flat().map((s) => s.attr).filter(Boolean);
      for (const a of ['data-atk-mode', 'data-atk-theme-id', 'data-atk-contrast', 'data-atk-ambient-theme', 'data-atk-stage-theme', 'data-atk-icon-theme', 'data-atk-has-icon-theme', 'data-atk-modal-open', 'data-atk-official-holiday', 'data-atk-switching', 'data-atk-window-hidden', 'data-atk-has-dock', 'data-atk-live-card-open', 'data-atk-composer-focused', 'data-atk-quota-probing', 'data-atk-streaming', 'data-atk-play-btn-style', ...FEATURE_META.map((f) => f.attr), ...subAttrs]) {
        html.removeAttribute(a);
      }
    }
  };

  const bootRuntime = () => {
    if (disposed) return;
    // 初始会话不算一次“切换”，避免首次 2s 轮询误触发 conversationChanged 而重置动效
    lastLiveCid = getCurrentConversationId();
    applyAll();
    // 新会话页的推荐卡片等内容可能在首次 paint 后才挂载，导致输入框位置继续移动；启动后跟随一小段时间
    scheduleDockFollow();

    // 从固定端口 daemon 恢复持久化的主题与开关偏好（解决 Antigravity 每次重启随机端口导致 localStorage 丢失）
    if (BUNDLE.prefsUrl) {
      fetch(BUNDLE.prefsUrl, { cache: 'no-store', headers: atkApiHeaders() })
        .then((r) => (r.ok ? r.json() : null))
        .then((saved) => {
          if (disposed || !saved || typeof saved !== 'object') return;
          const localMeta = readPrefsMeta();
          const hasLocalState = Boolean(lsGet(LS_STATE_KEY));
          const hasLocalSettings = Boolean(lsGet(LS_SETTINGS_KEY));
          const srvStTs = Number(saved.stateUpdatedAt) || 0;
          const srvCfgTs = Number(saved.settingsUpdatedAt) || 0;
          let changed = false;
          let needPushBack = false;
          if (!userMutatedState && saved.state && typeof saved.state === 'object' && saved.state.themeId) {
            if (!hasLocalState || srvStTs > localMeta.stateUpdatedAt) {
              writeState(normalizeState(saved.state), true, srvStTs || Date.now());
              changed = true;
            } else if (localMeta.stateUpdatedAt > srvStTs) {
              needPushBack = true;
            }
          }
          if (!userMutatedSettings && saved.settings && typeof saved.settings === 'object' && Object.keys(saved.settings).length > 0) {
            if (!hasLocalSettings || srvCfgTs > localMeta.settingsUpdatedAt) {
              writeSettings({ ...DEFAULT_SETTINGS, ...saved.settings }, true, srvCfgTs || Date.now());
              changed = true;
            } else if (localMeta.settingsUpdatedAt > srvCfgTs) {
              needPushBack = true;
            }
          }
          if (changed) applyAll();
          if (needPushBack || (!saved.state && !saved.settings)) pushPrefsToDaemon();
        })
        .catch(() => {});
    }
  };
  // 允许 daemon 在文档刚建立、body 还没就绪时提前注入：等 DOMContentLoaded 再做首次 applyAll，
  // 避免早期注入时主题 extras 因 !document.body 被永久跳过。
  if (document.body) bootRuntime();
  else addListener(document, 'DOMContentLoaded', () => { if (!disposed) bootRuntime(); });
})();
