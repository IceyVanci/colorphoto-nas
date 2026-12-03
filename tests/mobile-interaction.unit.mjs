#!/usr/bin/env node
/**
 * P2 移动端交互逻辑单测（纯 Node，无需浏览器）
 *
 * 覆盖：
 *   1) setBlockRatio：色块尺寸按图片短边占比换算，任何分辨率下屏幕观感一致
 *   2) findBlockAt 命中容差：移动端外扩、桌面端保持精确命中（零回归）
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const JS_DIR = path.join(__dirname, '..', 'src', 'renderer', 'js');

const api = new Function(
  readFileSync(path.join(JS_DIR, 'x11Colors.js'), 'utf8') + '\n' +
  readFileSync(path.join(JS_DIR, 'imageProcessor.js'), 'utf8') +
  '\nreturn { ImageProcessor };'
)();
const { ImageProcessor } = api;

let passed = 0;
const failures = [];
const check = (name, ok, detail) => {
  if (ok) { passed++; console.log('✓ ' + name); }
  else { failures.push(name + (detail ? ' — ' + detail : '')); console.log('✗ ' + name + (detail ? ' — ' + detail : '')); }
};

// 构造一个最小处理器：给定画布像素尺寸与 CSS 显示宽度
function makeProcessor(canvasWidth, canvasHeight, displayWidth) {
  const proc = new ImageProcessor();
  const canvas = {
    width: canvasWidth,
    height: canvasHeight,
    style: {},
    getContext: () => ({}),
    addEventListener() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: displayWidth, height: displayWidth * canvasHeight / canvasWidth }; }
  };
  proc.canvas = canvas;
  proc.initBlockPositions = () => {};   // 尺寸换算测试不需要真正布局
  proc.modePositions = { vertical: { positions: [], userHasCustom: false } };
  return proc;
}

console.log('移动端交互逻辑单元测试\n');

// ---------------------------------------------------------------------------
// 1. setBlockRatio：短边占比 → 画布像素
// ---------------------------------------------------------------------------
check('1. setBlockRatio 按短边换算（1200×900 / 15% → 135px）', (() => {
  const proc = makeProcessor(1200, 900, 371);
  proc.setBlockRatio(0.15);
  return proc.blockSize === 135;
})(), 'blockSize=' + (() => { const p = makeProcessor(1200, 900, 371); p.setBlockRatio(0.15); return p.blockSize; })());

check('2. 4000×3000 手机原图（短边 3000 / 15% → 450px）', (() => {
  const proc = makeProcessor(4000, 3000, 371);
  proc.setBlockRatio(0.15);
  return proc.blockSize === 450;
})());

check('3. 竖图取短边（3000×4000 → 450px）', (() => {
  const proc = makeProcessor(3000, 4000, 371);
  proc.setBlockRatio(0.15);
  return proc.blockSize === 450;
})());

check('4. 小数向下取整且不小于 8px', (() => {
  const proc = makeProcessor(400, 300, 360);
  proc.setBlockRatio(0.01);      // 300*0.01 = 3 → 保底 8
  const hinted = proc.blockSize;
  const exact = makeProcessor(400, 300, 360);
  exact.setBlockRatio(0.15);     // 300*0.15 = 45
  return hinted === 8 && exact.blockSize === 45;
})());

check('5. 画布尺寸未知时不抛错（提前返回）', (() => {
  const proc = new ImageProcessor();
  proc.setBlockRatio(0.2);
  return proc.blockSize === 150;   // 保持构造器默认值
})());

// 关键性质：不同分辨率图片在**同一屏幕**上，色块屏幕边长一致
check('6. 跨分辨率屏幕观感一致（核心性质）', (() => {
  const cases = [
    [1200, 900, 371],   // 普通图
    [4000, 3000, 371],  // 手机原图
  ];
  const screenSizes = cases.map(([w, h, displayWidth]) => {
    const proc = makeProcessor(w, h, displayWidth);
    proc.setBlockRatio(0.15);
    const displayScale = displayWidth / w;
    return proc.blockSize * displayScale;
  });
  const delta = Math.abs(screenSizes[0] - screenSizes[1]);
  if (delta > 0.5) console.log('   实际屏幕边长：' + screenSizes.map(v => v.toFixed(2)).join(' / '));
  return delta <= 0.5;
})(), '两种分辨率下的屏幕边长差应 < 0.5px');

// ---------------------------------------------------------------------------
// 2. findBlockAt 命中容差
// ---------------------------------------------------------------------------
const BLOCK = { x: 100, y: 100, width: 50, height: 50 };
// 画布 1000 宽、CSS 显示 500 → displayScale 0.5 → 22 CSS px ≈ 44 画布 px
const makeHit = (hitToleranceCss) => {
  const proc = makeProcessor(1000, 1000, 500);
  proc.blockPositions = [{ ...BLOCK }];
  proc.hitToleranceCss = hitToleranceCss;
  return proc;
};

check('7. 桌面端（容差 0）：块内命中、块外 1px 不命中', (() => {
  const proc = makeHit(0);
  return proc.findBlockAt(125, 125) === 0 &&
         proc.findBlockAt(99, 125) === -1 &&
         proc.findBlockAt(151, 125) === -1 &&
         proc.findBlockAt(150, 150) === 0;   // 边界包含
})());

check('8. 移动端（容差 22 CSS px）：块外 20px 仍能命中', (() => {
  const proc = makeHit(22);
  // 22 CSS px / displayScale 0.5 = 44 画布 px
  return proc.findBlockAt(100 - 40, 125) === 0 &&
         proc.findBlockAt(100 + 50 + 40, 125) === 0 &&
         proc.findBlockAt(125, 100 - 40) === 0;
})());

check('9. 移动端容差有边界：超出 44 画布 px 不再命中', (() => {
  const proc = makeHit(22);
  return proc.findBlockAt(100 - 45, 125) === -1 &&
         proc.findBlockAt(100 + 50 + 45, 125) === -1;
})());

check('10. 容差随显示比例换算（显示 250 宽 → 容差 88 画布 px）', (() => {
  const proc = makeProcessor(1000, 1000, 250);   // displayScale 0.25
  proc.blockPositions = [{ ...BLOCK }];
  proc.hitToleranceCss = 22;                      // 22 / 0.25 = 88
  return proc.findBlockAt(100 - 80, 125) === 0 &&
         proc.findBlockAt(100 - 90, 125) === -1;
})());

check('11. 无 canvas 时不抛错', (() => {
  const proc = new ImageProcessor();
  proc.blockPositions = [{ ...BLOCK }];
  proc.hitToleranceCss = 22;
  return proc.findBlockAt(125, 125) === 0;
})());

check('12. 多个色块时返回第一个命中的索引', (() => {
  const proc = makeProcessor(1000, 1000, 500);
  proc.blockPositions = [{ x: 0, y: 0, width: 100, height: 100 }, { x: 200, y: 0, width: 100, height: 100 }];
  proc.hitToleranceCss = 0;
  return proc.findBlockAt(50, 50) === 0 && proc.findBlockAt(250, 50) === 1 && proc.findBlockAt(500, 500) === -1;
})());

console.log('');
if (failures.length) {
  console.log('失败详情：');
  failures.forEach(f => console.log(' - ' + f));
}
console.log(passed + ' passed / ' + failures.length + ' failed');
process.exit(failures.length === 0 ? 0 : 1);
