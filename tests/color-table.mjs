#!/usr/bin/env node
/**
 * 颜色表与命名逻辑单元测试（纯 Node，无需浏览器，秒级完成）
 *
 * 覆盖：
 *   1) 颜色表结构：条目数、hex 唯一、hex ↔ rgb 自洽、每条自匹配可达
 *   2) 命名快照：固定代表色 → 期望名称（锁住度量/数据变更时的意外漂移）
 *   3) 感知质量回归：全域采样的 ΔE76 上界
 *   4) 文本排版 fitText：所有英文/中文色名在方格预算下不超宽、行数受控、极窄容器走省略号
 *
 * 用法：node color-table.mjs        （或 npm run test:colors）
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const JS_DIR = path.join(__dirname, '..', 'src', 'renderer', 'js');

// 这两个文件是浏览器全局脚本（无 import/export），拼在一起求值后取出需要的符号
function loadColorModules() {
  const colorsSrc = readFileSync(path.join(JS_DIR, 'x11Colors.js'), 'utf8');
  const processorSrc = readFileSync(path.join(JS_DIR, 'imageProcessor.js'), 'utf8');

  return new Function(`${colorsSrc}
${processorSrc}
return {
  X11_COLORS, hexToRgb, rgbToLab, findClosestColor, getColorName,
  splitCamelCase, wrapCamelText, fitText, fitCanvasSize
};`)();
}

const api = loadColorModules();
const { X11_COLORS, hexToRgb, rgbToLab, findClosestColor, getColorName, splitCamelCase, fitText } = api;

const EXPECTED_ENTRY_COUNT = 342;

// ---------------------------------------------------------------------------
// 迷你测试框架
// ---------------------------------------------------------------------------
let passed = 0;
const failures = [];

function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('✓ ' + name);
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    failures.push({ name, message });
    console.log('✗ ' + name + ' — ' + message);
  }
}

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};
const assertEq = (actual, expected, label) => {
  if (actual !== expected) throw new Error(`${label}: 期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}`);
};

// ---------------------------------------------------------------------------
// 1. 颜色表结构
// ---------------------------------------------------------------------------
console.log('颜色表与命名逻辑测试\n');

check('1. 条目数与唯一性', () => {
  assertEq(X11_COLORS.length, EXPECTED_ENTRY_COUNT, '条目数');

  const seen = new Map();
  for (const color of X11_COLORS) {
    const key = color.hex.toUpperCase();
    assert(!seen.has(key), `hex 重复：${color.hex}（${seen.get(key)} / ${color.en}）`);
    seen.set(key, color.en);
  }
});

check('2. hex 与 r/g/b 字段自洽', () => {
  for (const color of X11_COLORS) {
    const rgb = hexToRgb(color.hex);
    assert(rgb, `非法 hex：${color.hex}（${color.en}）`);
    assert(rgb.r === color.r && rgb.g === color.g && rgb.b === color.b,
      `${color.en} ${color.hex} 字段为 (${color.r},${color.g},${color.b})，解出 (${rgb.r},${rgb.g},${rgb.b})`);
  }
});

check('3. 每条都是可达的（无被前序同值条目遮蔽）', () => {
  const shadowed = X11_COLORS.filter(color => findClosestColor(color.hex) !== color);
  assert(shadowed.length === 0, `不可达：${shadowed.map(c => c.en + ' ' + c.hex).join(', ')}`);
});

// ---------------------------------------------------------------------------
// 2. 命名快照
// ---------------------------------------------------------------------------
const NAME_SNAPSHOT = {
  '#FF0000': { cn: '红色', en: 'Red' },
  '#00FF00': { cn: '酸橙色', en: 'Lime' },
  '#0000FF': { cn: '蓝色', en: 'Blue' },
  '#FFFF00': { cn: '黄色', en: 'Yellow' },
  '#00FFFF': { cn: '青色', en: 'Cyan' },
  '#FF00FF': { cn: '品红色', en: 'Fuchsia' },
  '#FFFFFF': { cn: '白色', en: 'White' },
  '#000000': { cn: '黑色', en: 'Black' },
  '#808080': { cn: '灰色', en: 'Gray' },
  '#C0C0C0': { cn: '银色', en: 'Silver' },
  '#D3D3D3': { cn: '浅灰色', en: 'LightGray' },
  '#8B0000': { cn: '深红色', en: 'DarkRed' },
  // 以下 5 条是 RGB 欧氏距离下的历史误判点，改用 Lab 后应得到正确结果
  '#3333FF': { cn: '中蓝色', en: 'MediumBlue' },
  '#2222AA': { cn: '深蓝色', en: 'DarkBlue' },
  '#00BB66': { cn: '纯绿色', en: 'PureGreen' },
  '#78AADC': { cn: '浅蓝色', en: 'LightBlue' },
  '#F0C8AA': { cn: '桃子色', en: 'PeachPuff' }
};

check('4. 命名快照（18 个代表色）', () => {
  const drift = [];
  for (const [hex, expected] of Object.entries(NAME_SNAPSHOT)) {
    const cn = getColorName(hex, 'cn');
    const en = getColorName(hex, 'en');
    if (cn !== expected.cn || en !== expected.en) {
      drift.push(`${hex} → 期望 ${expected.cn}/${expected.en}，实际 ${cn}/${en}`);
    }
  }
  assert(drift.length === 0, drift.join('; '));
});

// ---------------------------------------------------------------------------
// 3. 感知质量回归
// ---------------------------------------------------------------------------
const deltaE76 = (a, b) => {
  const dl = a[0] - b[0];
  const da = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dl * dl + da * da + db * db);
};

check('5. 全域 ΔE76 回归（17 级采样）', () => {
  const errors = [];
  for (let r = 0; r <= 255; r += 17) {
    for (let g = 0; g <= 255; g += 17) {
      for (let b = 0; b <= 255; b += 17) {
        const hex = '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
        const picked = findClosestColor(hex);
        errors.push(deltaE76(rgbToLab(r, g, b), rgbToLab(picked.r, picked.g, picked.b)));
      }
    }
  }

  const mean = errors.reduce((sum, v) => sum + v, 0) / errors.length;
  const max = Math.max(...errors);

  // 实测基线：mean 10.0 / max 29.0（RGB 度量时分别为 13.5 / 52.2）
  assert(max <= 33, `单点最大 ΔE 应 ≤ 33，实际 ${max.toFixed(1)}`);
  assert(mean <= 12, `平均 ΔE 应 ≤ 12，实际 ${mean.toFixed(1)}`);
  console.log(`   ↳ 平均 ΔE ${mean.toFixed(1)}，最大 ${max.toFixed(1)}（含中文名采样 ${errors.length} 点）`);
});

// ---------------------------------------------------------------------------
// 4. 文本排版 fitText
// ---------------------------------------------------------------------------
function createFakeCtx() {
  // 粗体无衬线近似；CJK 按 1em
  const advance = ch => {
    const code = ch.charCodeAt(0);
    if (code > 0x2e80) return 1.0;
    if (ch >= 'A' && ch <= 'Z') return 0.62;
    if (ch >= '0' && ch <= '9') return 0.56;
    return 0.52;
  };

  return {
    font: '',
    measureText(text) {
      const match = /(\d+(?:\.\d+)?)px/.exec(this.font);
      const size = match ? Number(match[1]) : 10;
      return { width: [...text].reduce((sum, ch) => sum + advance(ch), 0) * size };
    }
  };
}

check('6. 驼峰拆词', () => {
  assertEq(splitCamelCase('LightGoldenrodYellow').join('|'), 'Light|Goldenrod|Yellow', '三段');
  assertEq(splitCamelCase('Turquoise').join('|'), 'Turquoise', '单词');
  assertEq(splitCamelCase('Aqua').join('|'), 'Aqua', '短词');
});

check('7. 所有英文色名在方格预算内不超宽', () => {
  const ctx = createFakeCtx();
  const BLOCK = 300;                       // 300px 色块
  const maxWidth = BLOCK * 0.9;            // 左右各留 5% 边距
  const maxHeight = BLOCK * 0.55;          // 底部留给色号
  const baseFontSize = BLOCK / 5;

  const bad = [];
  for (const name of new Set(X11_COLORS.map(c => c.en))) {
    const fitted = fitText(ctx, name, { maxWidth, maxHeight, baseFontSize, maxLines: 3, minFontSize: 10 });
    const widest = Math.max(...fitted.lines.map(line => ctx.measureText(line).width));
    const totalHeight = fitted.lines.length * fitted.size;

    if (!fitted.ok) { bad.push(`${name} 未能在最小字号内放下`); continue; }
    if (widest > maxWidth + 0.5) bad.push(`${name} 最宽行 ${widest.toFixed(1)} > ${maxWidth}`);
    if (totalHeight > maxHeight + 0.5) bad.push(`${name} 总高 ${totalHeight.toFixed(1)} > ${maxHeight}`);
    if (fitted.lines.length > 3) bad.push(`${name} 行数 ${fitted.lines.length} > 3`);
  }

  assert(bad.length === 0, bad.slice(0, 5).join('; ') + (bad.length > 5 ? ` …共 ${bad.length} 条` : ''));
});

check('8. 所有中文色名在方格预算内不超宽', () => {
  const ctx = createFakeCtx();
  const BLOCK = 300;
  const maxWidth = BLOCK * 0.9;
  const maxHeight = BLOCK * 0.55;

  const bad = [];
  for (const name of new Set(X11_COLORS.map(c => c.cn))) {
    const fitted = fitText(ctx, name, { maxWidth, maxHeight, baseFontSize: BLOCK / 5, maxLines: 3, minFontSize: 10 });
    const widest = Math.max(...fitted.lines.map(line => ctx.measureText(line).width));
    if (!fitted.ok || widest > maxWidth + 0.5) bad.push(name);
  }

  assert(bad.length === 0, bad.slice(0, 8).join(', '));
});

check('9. 极窄容器走省略号兜底', () => {
  const ctx = createFakeCtx();
  const fitted = fitText(ctx, 'LightGoldenrodYellow', {
    maxWidth: 25,
    maxHeight: 20,
    baseFontSize: 60,
    maxLines: 1,
    minFontSize: 10
  });

  assert(fitted.ok === false, '应标记为未完全放下（ok === false）');
  assert(fitted.lines.length === 1, '应回落到单行');
  assert(fitted.lines[0].endsWith('…'), `应以省略号结尾，实际 ${fitted.lines[0]}`);
  assert(ctx.measureText(fitted.lines[0]).width <= 25, '省略号后的结果仍应不超过容器宽度');
});

check('10. 名称缓存返回一致结果', () => {
  const first = getColorName('#3333FF', 'en');
  const second = getColorName('#3333FF', 'en');
  assertEq(second, first, '重复查询结果');
  assertEq(getColorName('不是颜色', 'cn'), '', '非法输入应返回空串');
});

// ---------------------------------------------------------------------------
// 汇总
// ---------------------------------------------------------------------------
if (failures.length > 0) {
  console.log('');
  console.log('失败详情：');
  for (const failure of failures) console.log(' - ' + failure.name + ': ' + failure.message);
}

console.log('');
console.log(`${passed} passed / ${failures.length} failed`);
process.exit(failures.length === 0 ? 0 : 1);
