#!/usr/bin/env node
/**
 * ui-mode.js 路由判定单元测试（纯 Node，无需浏览器）
 *
 * 通过注入假的 window / navigator / localStorage / matchMedia 来覆盖判定矩阵，
 * 保证「桌面端永远不会被误判成移动端」这条硬约束可回归。
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SOURCE = readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'js', 'ui', 'ui-mode.js'), 'utf8');

let passed = 0;
const failures = [];
const check = (name, ok, detail) => {
  if (ok) { passed++; console.log('✓ ' + name); }
  else { failures.push(name + (detail ? ' — ' + detail : '')); console.log('✗ ' + name + (detail ? ' — ' + detail : '')); }
};

/**
 * 在受控环境里执行 ui-mode.js
 * @param {object} env
 *   search          location.search
 *   coarse / noHover  matchMedia 结果
 *   maxTouchPoints
 *   ua              navigator.userAgent
 *   uaMobile        navigator.userAgentData.mobile（undefined = 不支持 UA-CH）
 *   storage         预置的 localStorage 内容
 */
function runUiMode(env) {
  const dataset = {};
  const store = new Map(Object.entries(env.storage || {}));
  const events = [];

  const windowStub = {
    matchMedia(query) {
      return { matches: query.includes('pointer: coarse') ? !!env.coarse : query.includes('hover: none') ? !!env.noHover : false };
    },
    localStorage: {
      getItem: key => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: key => store.delete(key)
    },
    dispatchEvent(event) { events.push(event); return true; },
    addEventListener() {},
    removeEventListener() {}
  };

  const documentStub = { documentElement: { dataset } };
  const navigatorStub = {
    maxTouchPoints: env.maxTouchPoints || 0,
    userAgent: env.ua || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) HeadlessChrome/158',
    userAgentData: env.uaMobile === undefined ? undefined : { mobile: env.uaMobile }
  };
  const locationStub = { search: env.search || '' };

  const factory = new Function('window', 'document', 'navigator', 'location', 'URLSearchParams', 'CustomEvent', SOURCE);
  factory(windowStub, documentStub, navigatorStub, locationStub, URLSearchParams, class CustomEvent {
    constructor(type, options) { this.type = type; this.detail = options && options.detail; }
  });

  // 返回 dataset 的活引用：set()/clear() 会改写它，测试需要观察到最新值
  return {
    get mode() { return dataset.ui; },
    get source() { return dataset.uiSource; },
    dataset,
    api: windowStub.ColorPhotoUI,
    store,
    events
  };
}

console.log('UI 模式路由单元测试\n');

// ---- 判定矩阵 ----
const MATRIX = [
  ['桌面默认（无触摸 / 桌面 UA）', { }, 'desktop', 'default'],
  ['触摸设备（pointer:coarse + 触摸点）', { coarse: true, maxTouchPoints: 5 }, 'mobile', 'capability'],
  ['粗指针但无触摸点（异常组合）', { coarse: true, maxTouchPoints: 0 }, 'desktop', 'default'],
  ['无悬停 + 触摸（hover:none 分支）', { noHover: true, maxTouchPoints: 5 }, 'mobile', 'capability'],
  ['iPhone UA 但无触摸（兜底）', { ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148 Safari/604.1' }, 'mobile', 'ua'],
  ['iPadOS 伪装桌面 UA + 触摸点（关键回归）', { ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', coarse: true, maxTouchPoints: 5 }, 'mobile', 'capability'],
  ['UA-CH mobile=true（无触摸）', { uaMobile: true }, 'mobile', 'ua'],
  ['URL 强制移动', { search: '?ui=mobile' }, 'mobile', 'url'],
  ['URL 强制桌面（触摸设备）', { search: '?ui=desktop', coarse: true, maxTouchPoints: 5 }, 'desktop', 'url'],
  ['URL 参数非法则忽略', { search: '?ui=tablet' }, 'desktop', 'default'],
  ['本地记忆 mobile 优先于能力检测', { storage: { 'colorphoto.ui': 'mobile' } }, 'mobile', 'saved'],
  ['本地记忆 desktop 覆盖触摸设备', { storage: { 'colorphoto.ui': 'desktop' }, coarse: true, maxTouchPoints: 5 }, 'desktop', 'saved'],
  ['URL 优先于本地记忆', { search: '?ui=desktop', storage: { 'colorphoto.ui': 'mobile' } }, 'desktop', 'url']
];

for (const [name, env, expectMode, expectSource] of MATRIX) {
  const result = runUiMode(env);
  check('  ' + name, result.mode === expectMode && result.source === expectSource,
    '期望 ' + expectMode + '/' + expectSource + '，实际 ' + result.mode + '/' + result.source);
}

// ---- 运行时 API ----
const manual = runUiMode({});
check('  set("mobile") 切换到移动并记忆', (() => {
  const ok = manual.api.set('mobile');
  return ok === true && manual.mode === 'mobile' && manual.source === 'manual' && manual.store.get('colorphoto.ui') === 'mobile';
})(), JSON.stringify({ mode: manual.mode, source: manual.source }));

check('  set() 会派发 colorphoto:ui-change 事件',
  manual.events.some(e => e.type === 'colorphoto:ui-change' && e.detail && e.detail.mode === 'mobile'),
  JSON.stringify(manual.events.map(e => e.type)));

check('  set("tablet") 非法值被拒绝',
  manual.api.set('tablet') === false && manual.mode === 'mobile',
  'mode=' + manual.mode);

const cleared = runUiMode({ coarse: true, maxTouchPoints: 5, storage: { 'colorphoto.ui': 'desktop' } });
check('  clear() 清除记忆并回到自动判定',
  cleared.api.clear() === 'mobile' && cleared.mode === 'mobile' && cleared.source === 'capability',
  'mode=' + cleared.mode + ' source=' + cleared.source);

// ---- 默认值兜底 ----
const weirds = [
  ['matchMedia 不存在', { }],
  ['空 UA', { ua: '' }]
];
check('  异常环境默认桌面（matchMedia 缺失）', runUiMode({ ...weirds[0][1], maxTouchPoints: 0 }).mode === 'desktop', '');
check('  空 UA 默认桌面', runUiMode({ ...weirds[1][1], maxTouchPoints: 0 }).mode === 'desktop', '');

console.log('');
if (failures.length) {
  console.log('失败详情：');
  failures.forEach(f => console.log(' - ' + f));
}
console.log(passed + ' passed / ' + failures.length + ' failed');
process.exit(failures.length === 0 ? 0 : 1);