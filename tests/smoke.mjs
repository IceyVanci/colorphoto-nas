#!/usr/bin/env node
/**
 * ColorPhoto NAS Edition — 冒烟测试
 *
 * 单文件、零额外运行时依赖（只需要 playwright-core + 本机已安装的 Chrome/Edge）：
 *   1) 用 node:http 起一个静态服务器，根目录 = 仓库里的 src/renderer，端口由系统分配（listen 0）
 *   2) 用 playwright-core 的 chromium.launch({ executablePath }) 启动系统浏览器（不下载 Playwright 自带浏览器）
 *   3) 按 README 中列出的断言逐步验证，最后汇总 N passed / M failed
 *
 * 用法（在 tests/ 目录）：
 *   npm install --no-audit --no-fund      # 首次，注意 npm cache 需可写，见 README
 *   node smoke.mjs
 *   CHROME_PATH=/path/to/chrome node smoke.mjs
 */

import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const RENDERER_ROOT = path.join(REPO_ROOT, 'src', 'renderer');
const ARTIFACTS_DIR = path.join(__dirname, '.artifacts');
const FAILURE_SHOT = path.join(ARTIFACTS_DIR, 'failure.png');

let chromium;
try {
  ({ chromium } = await import('playwright-core'));
} catch (error) {
  console.error('[smoke] 无法加载 playwright-core，请先在 tests/ 目录安装依赖，例如：');
  console.error('  $env:npm_config_cache="<repo>/.npm-cache"; npm install --no-audit --no-fund');
  console.error('原始错误：' + (error && error.message ? error.message : error));
  process.exit(1);
}

// ---------------------------------------------------------------------------
// 静态服务器
// ---------------------------------------------------------------------------

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp'
};

async function startStaticServer(rootDir) {
  const server = createServer(async (req, res) => {
    try {
      let urlPath = decodeURIComponent((req.url || '/').split('?')[0].split('#')[0]);
      if (urlPath === '/' || urlPath === '') urlPath = '/index.html';
      const relative = path.normalize(urlPath).replace(/^([/\\])+/, '');
      const filePath = path.join(rootDir, relative);
      if (filePath !== rootDir && !filePath.startsWith(rootDir + path.sep)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }
      const data = await fsp.readFile(filePath);
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Content-Length': data.length,
        'Cache-Control': 'no-store'
      });
      res.end(data);
    } catch (error) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  return { server, origin: 'http://127.0.0.1:' + port };
}

// ---------------------------------------------------------------------------
// 浏览器路径解析
// ---------------------------------------------------------------------------

function resolveExecutablePath() {
  const candidates = [];
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);

  if (process.platform === 'win32') {
    candidates.push(
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
    );
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
  } else {
    candidates.push('/usr/bin/google-chrome', '/usr/bin/chromium');
  }

  for (const candidate of candidates) {
    try {
      if (candidate && existsSync(candidate)) return candidate;
    } catch (error) {
      /* 忽略不可访问的候选路径 */
    }
  }
  return null;
}

function printMissingBrowserHint() {
  console.error('[smoke] 没有找到可用的 Chrome / Edge 可执行文件。');
  console.error('');
  console.error('  任意选一种方式解决：');
  console.error('   1) 用环境变量指定浏览器（推荐，Windows PowerShell）：');
  console.error('        $env:CHROME_PATH="C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"');
  console.error('        node smoke.mjs');
  console.error('   2) 用 Playwright 自带的 Chromium：');
  console.error('        npx playwright install chromium');
  console.error('      然后在启动前设置 CHROME_PATH 指向它，或直接安装 playwright 包。');
  console.error('');
  console.error('  已尝试的候选路径：');
  if (process.env.CHROME_PATH) console.error('   - ' + process.env.CHROME_PATH + ' (CHROME_PATH)');
  if (process.platform === 'win32') {
    console.error('   - C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
    console.error('   - C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe');
  } else if (process.platform === 'darwin') {
    console.error('   - /Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
  } else {
    console.error('   - /usr/bin/google-chrome');
    console.error('   - /usr/bin/chromium');
  }
}

// ---------------------------------------------------------------------------
// 断言工具
// ---------------------------------------------------------------------------

function format(value) {
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return JSON.stringify(value);
  try {
    return JSON.stringify(value);
  } catch (error) {
    return String(value);
  }
}

function sameValue(a, b) {
  return format(a) === format(b);
}

function expectEq(problems, label, actual, expected) {
  if (!sameValue(actual, expected)) {
    problems.push(label + ': 期望 ' + format(expected) + '，实际 ' + format(actual));
  }
}

function expectTrue(problems, label, actual) {
  if (actual !== true) {
    problems.push(label + ': 实际 ' + format(actual));
  }
}

function throwIfProblems(problems) {
  if (problems.length > 0) throw new Error(problems.join('；'));
}

// ---------------------------------------------------------------------------
// 页面操作助手
// ---------------------------------------------------------------------------

async function sleep(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/** 等若干帧 + 一小段静默，避免读到动画/异步回调的中间态 */
async function settle(page, frames = 2) {
  await page.evaluate((count) => new Promise((resolve) => {
    let remaining = Math.max(1, count);
    const step = () => {
      remaining -= 1;
      if (remaining <= 0) resolve();
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }), frames);
  await sleep(80);
}

/** 安装 imagePreview.loadImage 计数钩子，用来可靠判断「新图片已加载完成」 */
async function installLoadHook(page) {
  await page.evaluate(() => {
    window.__coLoadCount = 0;
    const original = imagePreview.loadImage;
    imagePreview.loadImage = function patchedLoadImage(...args) {
      window.__coLoadCount = (window.__coLoadCount || 0) + 1;
      return original.apply(this, args);
    };
  });
}

/** 在页面内构造 File + DataTransfer 并往 #dropZone 派发 drop 事件 */
async function dropImage(page, name, base64, mime = 'image/jpeg') {
  await page.evaluate(({ fileName, data, dataType }) => {
    const binary = atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);

    const file = new File([bytes], fileName, { type: dataType });
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(file);

    const dropZone = document.getElementById('dropZone');
    if (!dropZone) throw new Error('找不到 #dropZone 元素');

    dropZone.dispatchEvent(new DragEvent('drop', {
      dataTransfer,
      bubbles: true,
      cancelable: true
    }));
  }, { fileName: name, data: base64, dataType: mime });
}

/** drop 一张图并等待它真正加载、提取、渲染完成 */
async function dropAndWaitForImage(page, name, base64) {
  const before = await page.evaluate(() => window.__coLoadCount || 0);
  await dropImage(page, name, base64);
  await page.waitForFunction(({ imageName, loadCountBefore }) => {
    try {
      if ((window.__coLoadCount || 0) <= loadCountBefore) return false;
      if (appState.originalFileName !== imageName) return false;
      const image = imagePreview.image;
      if (!image || !image.complete || !image.naturalWidth) return false;
      if (imageProcessor.originalImage !== image) return false;
      if (!imageProcessor.colors || imageProcessor.colors.length === 0) return false;
      return true;
    } catch (error) {
      return false;
    }
  }, { imageName: name, loadCountBefore: before }, { timeout: 20000 });
  await settle(page, 2);
}

/** 软等待：超时不抛错，由后续断言报告真实值 */
async function softWait(page, predicate, timeout = 3000) {
  try {
    await page.waitForFunction(predicate, null, { timeout });
    return true;
  } catch (error) {
    return false;
  }
}

/** 设置色块大小滑块并派发一次 input 事件 */
async function setBlockSizeSlider(page, value) {
  await page.evaluate((nextValue) => {
    const slider = document.getElementById('blockSizeSlider');
    if (!slider) throw new Error('找不到 #blockSizeSlider');
    slider.value = String(nextValue);
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

/** 读取色块位置 / 画布尺寸快照 */
async function readBlockSnapshot(page) {
  return page.evaluate(() => {
    try {
      const canvas = imageProcessor.canvas;
      return {
        blockSize: imageProcessor.blockSize,
        displayMode: imageProcessor.displayMode,
        canvasWidth: canvas ? canvas.width : 0,
        canvasHeight: canvas ? canvas.height : 0,
        blocks: imageProcessor.blockPositions.map((p) => ({
          x: p.x, y: p.y, width: p.width, height: p.height
        }))
      };
    } catch (error) {
      return { error: String(error) };
    }
  });
}

/** 整组色块的中心点（各色块中心坐标的平均值） */
function groupCenter(snapshot) {
  const blocks = snapshot.blocks || [];
  if (blocks.length === 0) return null;
  const sum = blocks.reduce((acc, b) => ({
    x: acc.x + b.x + b.width / 2,
    y: acc.y + b.y + b.height / 2
  }), { x: 0, y: 0 });
  return { x: sum.x / blocks.length, y: sum.y / blocks.length };
}

// ---------------------------------------------------------------------------
// JPEG / EXIF 解析
// ---------------------------------------------------------------------------

/**
 * 从 JPEG 字节里读出 IFD0 的 Orientation（tag 274）。
 * 返回 { isJpeg, hasExif, orientation, byteOrder, entries }
 */
function parseJpegOrientation(buffer) {
  const result = { isJpeg: false, hasExif: false, orientation: null, byteOrder: null, entries: null };
  if (!buffer || buffer.length < 4) return result;
  if (buffer[0] !== 0xFF || buffer[1] !== 0xD8) return result;
  result.isJpeg = true;

  let offset = 2;
  while (offset + 4 <= buffer.length) {
    if (buffer[offset] !== 0xFF) {
      offset += 1;
      continue;
    }
    const marker = buffer[offset + 1];

    // 无长度字段的独立标记
    if (marker === 0xD8 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) {
      offset += 2;
      continue;
    }
    // 进入扫描数据后不再有元数据
    if (marker === 0xDA) break;
    // 填充字节
    if (marker === 0xFF) {
      offset += 1;
      continue;
    }

    const segmentLength = buffer.readUInt16BE(offset + 2);
    if (segmentLength < 2) break;
    const segmentStart = offset + 4;
    const segmentEnd = offset + 2 + segmentLength;

    if (marker === 0xE1 && segmentEnd <= buffer.length) {
      const signature = buffer.subarray(segmentStart, segmentStart + 6).toString('latin1');
      if (signature === 'Exif\0\0') {
        const tiff = buffer.subarray(segmentStart + 6, segmentEnd);
        if (tiff.length >= 8) {
          const byteOrder = tiff.subarray(0, 2).toString('latin1');
          const littleEndian = byteOrder === 'II';
          const readU16 = (at) => (littleEndian ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
          const readU32 = (at) => (littleEndian ? tiff.readUInt32LE(at) : tiff.readUInt32BE(at));
          result.hasExif = true;
          result.byteOrder = byteOrder;
          if (readU16(2) === 42) {
            const ifd0Offset = readU32(4);
            if (ifd0Offset + 2 <= tiff.length) {
              const entryCount = readU16(ifd0Offset);
              result.entries = entryCount;
              for (let i = 0; i < entryCount; i += 1) {
                const entryOffset = ifd0Offset + 2 + i * 12;
                if (entryOffset + 12 > tiff.length) break;
                const tag = readU16(entryOffset);
                if (tag === 274) {
                  const type = readU16(entryOffset + 2);
                  result.orientation = type === 3 ? readU16(entryOffset + 8) : readU32(entryOffset + 8);
                }
              }
            }
          }
        }
        break;
      }
    }

    offset = segmentEnd;
  }

  return result;
}

/**
 * 断言 14/15/16 的页面内工装（在浏览器里跑，经 page.evaluate 注入）：
 * 拦截 CanvasRenderingContext2D 的 fillText/strokeText，记录每次绘制的字体、对齐、变换矩阵；
 * 再用同一 font/textAlign/textBaseline 调 measureText 还原「墨迹包围盒」，并按变换矩阵映射回画布坐标。
 *
 * 必须自包含：不能引用本文件其它变量（Playwright 会把函数源码序列化后注入页面）。
 */
async function runTextLayoutChecks() {
  'use strict';

  // ------------------------------------------------------------------ 基础工具
  function frames(count) {
    return new Promise(function (resolve) {
      var remaining = Math.max(1, count);
      var step = function () { remaining -= 1; if (remaining <= 0) resolve(); else requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
  }
  function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }
  async function settle(count) { await frames(count || 2); await sleep(80); }

  function waitFor(predicate, timeout) {
    var limit = timeout || 10000;
    return new Promise(function (resolve, reject) {
      var started = performance.now();
      var tick = function () {
        var ok = false;
        try { ok = predicate(); } catch (error) { ok = false; }
        if (ok) return resolve(true);
        if (performance.now() - started > limit) return reject(new Error('等待超时 ' + limit + 'ms'));
        setTimeout(tick, 50);
      };
      tick();
    });
  }

  function base64ToBytes(base64) {
    var binary = atob(base64);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function clickSelector(selector) {
    var element = document.querySelector(selector);
    if (!element) throw new Error('找不到元素 ' + selector);
    element.click();
  }

  function setSlider(value) {
    var slider = document.getElementById('blockSizeSlider');
    if (!slider) throw new Error('找不到 #blockSizeSlider');
    slider.value = String(value);
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function setToggle(selector, checked) {
    var element = document.querySelector(selector);
    if (!element) throw new Error('找不到元素 ' + selector);
    if (element.checked !== checked) element.click();
    return element.checked;
  }

  function applyMode(modeKey) {
    if (modeKey === 'vertical') clickSelector('input[name="displayMode"][value="vertical"]');
    else if (modeKey === 'grid') clickSelector('input[name="displayMode"][value="grid"]');
    else {
      clickSelector('input[name="displayMode"][value="edge"]');
      clickSelector('.edge-btn[data-position="' + modeKey.split('-')[1] + '"]');
    }
  }

  function makeJpegBase64(width, height, bands) {
    var canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    var ctx = canvas.getContext('2d');
    var bandHeight = height / bands.length;
    bands.forEach(function (color, index) {
      ctx.fillStyle = color;
      ctx.fillRect(0, Math.round(index * bandHeight), width, Math.ceil(bandHeight));
    });
    return canvas.toDataURL('image/jpeg', 0.95).replace(/^data:image\/jpeg;base64,/, '');
  }

  // 拖入图片并等它真正加载完成（用 loadImage 计数 + originalImage 同一性判断，避免读到上一张的残留状态）
  async function dropAndWait(name, base64) {
    var before = window.__coTextLoadCount || 0;
    var dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([base64ToBytes(base64)], name, { type: 'image/jpeg' }));
    var dropZone = document.getElementById('dropZone');
    if (!dropZone) throw new Error('找不到 #dropZone');
    dropZone.dispatchEvent(new DragEvent('drop', { dataTransfer: dataTransfer, bubbles: true, cancelable: true }));
    await waitFor(function () {
      if ((window.__coTextLoadCount || 0) <= before) return false;
      if (appState.originalFileName !== name) return false;
      var image = imagePreview.image;
      if (!image || !image.complete || !image.naturalWidth) return false;
      if (imageProcessor.originalImage !== image) return false;
      return !!(imageProcessor.colors && imageProcessor.colors.length);
    }, 20000);
    await settle(2);
  }

  // ------------------------------------------------------------------ 文本绘制记录
  var Recorder = {
    records: [],
    origFill: null,
    origStroke: null,
    install: function () {
      var self = this;
      var proto = CanvasRenderingContext2D.prototype;
      this.origFill = proto.fillText;
      this.origStroke = proto.strokeText;
      proto.fillText = function (text, x, y) {
        self.records.push(self.snapshot(this, 'fill', text, x, y));
        return self.origFill.apply(this, arguments);
      };
      proto.strokeText = function (text, x, y) {
        self.records.push(self.snapshot(this, 'stroke', text, x, y));
        return self.origStroke.apply(this, arguments);
      };
    },
    restore: function () {
      var proto = CanvasRenderingContext2D.prototype;
      if (this.origFill) proto.fillText = this.origFill;
      if (this.origStroke) proto.strokeText = this.origStroke;
    },
    snapshot: function (ctx, kind, text, x, y) {
      var t = ctx.getTransform();
      var label = window.__coLabelCtx || null;
      return {
        kind: kind,
        text: String(text),
        x: x,
        y: y,
        font: ctx.font,
        textAlign: ctx.textAlign,
        textBaseline: ctx.textBaseline,
        matrix: [t.a, t.b, t.c, t.d, t.e, t.f],
        labelIndex: label ? label.index : null,
        labelPos: label ? { x: label.x, y: label.y, width: label.width, height: label.height } : null
      };
    }
  };

  // 记录「当前正在绘制哪个色块的标签」，把每次文本绘制精确归属到色块
  var LabelHook = {
    storage: {},
    install: function () {
      var self = this;
      var proto = ImageProcessor.prototype;
      ['renderVerticalLabels', 'renderGridLabels', 'renderEdgeLabels'].forEach(function (method) {
        self.storage[method] = proto[method];
        proto[method] = function (color, pos, colorName) {
          var index = this.blockPositions.indexOf(pos);
          window.__coLabelCtx = { index: index < 0 ? null : index, hex: color ? color.hex : null, x: pos.x, y: pos.y, width: pos.width, height: pos.height };
          try { return self.storage[method].call(this, color, pos, colorName); }
          finally { window.__coLabelCtx = null; }
        };
      });
    },
    restore: function () {
      var self = this;
      var proto = ImageProcessor.prototype;
      Object.keys(this.storage).forEach(function (method) { proto[method] = self.storage[method]; });
    }
  };

  var scratchCtx = null;
  function getScratchCtx() {
    if (!scratchCtx) {
      var canvas = document.createElement('canvas');
      canvas.width = 16;
      canvas.height = 16;
      scratchCtx = canvas.getContext('2d');
    }
    return scratchCtx;
  }

  // 用记录下来的 font/textAlign/textBaseline 求墨迹包围盒，再按变换矩阵映射回画布坐标
  function measureBBox(record) {
    var ctx = getScratchCtx();
    ctx.font = record.font;
    ctx.textAlign = record.textAlign;
    ctx.textBaseline = record.textBaseline;
    var m = ctx.measureText(record.text);
    var left = record.x - m.actualBoundingBoxLeft;
    var right = record.x + m.actualBoundingBoxRight;
    var top = record.y - m.actualBoundingBoxAscent;
    var bottom = record.y + m.actualBoundingBoxDescent;
    var t = record.matrix;
    var corners = [[left, top], [right, top], [right, bottom], [left, bottom]];
    var xs = [];
    var ys = [];
    corners.forEach(function (p) {
      xs.push(t[0] * p[0] + t[2] * p[1] + t[4]);
      ys.push(t[1] * p[0] + t[3] * p[1] + t[5]);
    });
    return {
      left: Math.min.apply(null, xs), right: Math.max.apply(null, xs),
      top: Math.min.apply(null, ys), bottom: Math.max.apply(null, ys)
    };
  }

  function isHexText(text) { return /^#[0-9A-Fa-f]{6}$/.test(text); }

  function captureFrame() {
    Recorder.records = [];
    imageProcessor.render();
    return Recorder.records.slice();
  }

  // 同一段文字会被 strokeText + fillText 画两遍，按 色块索引+文字+包围盒 去重
  function dedupeNameDraws(records) {
    var seen = {};
    var out = [];
    records.forEach(function (record) {
      if (!record.text || isHexText(record.text) || record.labelIndex === null) return;
      var bbox = measureBBox(record);
      var key = record.labelIndex + '|' + record.text + '|' + Math.round(bbox.left) + ',' + Math.round(bbox.top) + ',' + Math.round(bbox.right) + ',' + Math.round(bbox.bottom);
      if (seen[key]) return;
      seen[key] = true;
      out.push({ record: record, bbox: bbox });
    });
    return out;
  }

  function roundRect(rect) { return { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) }; }
  function roundBBox(box) { return { l: Math.round(box.left), t: Math.round(box.top), r: Math.round(box.right), b: Math.round(box.bottom) }; }

  // 断言 15/16 共用的越界规则（因果：色块矩形来自绘制时捕获的 pos，旋转已通过 transform 映射）
  function evaluateDraws(modeKey, draws, canvasW, canvasH) {
    var violations = [];
    draws.forEach(function (entry) {
      var pos = entry.record.labelPos;
      var bbox = entry.bbox;
      if (modeKey === 'vertical') {
        // ① 名称不得画出画布左右边界
        if (bbox.right > canvasW + 1 || bbox.left < -1) {
          violations.push({ index: entry.record.labelIndex, text: entry.record.text, reason: 'name-outside-canvas-x', bbox: roundBBox(bbox), block: roundRect(pos) });
        }
        // ② 名称要么在色块右侧（默认位置），要么退回到色块内部（右侧空间不足时的兜底）
        var insideBlock = bbox.left >= pos.x - 1 && bbox.right <= pos.x + pos.width + 1;
        var rightOfBlock = bbox.left >= pos.x + pos.width - 1;
        if (!insideBlock && !rightOfBlock) {
          violations.push({ index: entry.record.labelIndex, text: entry.record.text, reason: 'name-not-in-block-nor-right', bbox: roundBBox(bbox), block: roundRect(pos) });
        }
        // ③ 色块本身完整落在画布内时，名称必须完整落在画布内
        var blockInsideCanvas = pos.x >= -1 && pos.y >= -1 && pos.x + pos.width <= canvasW + 1 && pos.y + pos.height <= canvasH + 1;
        if (blockInsideCanvas && (bbox.top < -1 || bbox.bottom > canvasH + 1)) {
          violations.push({ index: entry.record.labelIndex, text: entry.record.text, reason: 'name-outside-canvas-y', bbox: roundBBox(bbox), block: roundRect(pos) });
        }
      } else {
        // 方格 / 边缘：名称必须完整落在所属色块矩形内
        if (bbox.left < pos.x - 1 || bbox.right > pos.x + pos.width + 1 ||
            bbox.top < pos.y - 1 || bbox.bottom > pos.y + pos.height + 1) {
          violations.push({ index: entry.record.labelIndex, text: entry.record.text, reason: 'outside-block', bbox: roundBBox(bbox), block: roundRect(pos) });
        }
      }
    });

    // 纵向模式：相邻色块的名称包围盒不得互相重叠
    if (modeKey === 'vertical') {
      var byIndex = {};
      draws.forEach(function (entry) {
        var index = entry.record.labelIndex;
        var box = entry.bbox;
        if (!byIndex[index]) byIndex[index] = { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
        else {
          byIndex[index].left = Math.min(byIndex[index].left, box.left);
          byIndex[index].right = Math.max(byIndex[index].right, box.right);
          byIndex[index].top = Math.min(byIndex[index].top, box.top);
          byIndex[index].bottom = Math.max(byIndex[index].bottom, box.bottom);
        }
      });
      var indexes = Object.keys(byIndex).map(Number).sort(function (a, b) { return a - b; });
      for (var i = 0; i + 1 < indexes.length; i += 1) {
        var a = byIndex[indexes[i]];
        var b = byIndex[indexes[i + 1]];
        if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) {
          violations.push({
            index: indexes[i], text: '相邻名称重叠', reason: 'adjacent-name-overlap',
            bbox: { l: Math.round(a.left), t: Math.round(a.top), r: Math.round(a.right), b: Math.round(a.bottom) },
            block: { x: 0, y: 0, w: 0, h: 0 },
            next: { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) }
          });
        }
      }
    }
    return { violations: violations, violationCount: violations.length };
  }

  // ------------------------------------------------------------------ 组合执行
  async function runCombo(imageLabel, modeKey, size) {
    applyMode(modeKey);
    await settle(2);
    setSlider(size);
    await settle(2);
    var records = captureFrame();
    var draws = dedupeNameDraws(records);
    var canvasW = imageProcessor.canvas.width;
    var canvasH = imageProcessor.canvas.height;
    var evaluated = evaluateDraws(modeKey, draws, canvasW, canvasH);
    var result = {
      image: imageLabel,
      mode: modeKey,
      size: size,
      canvas: { w: canvasW, h: canvasH },
      blockCount: imageProcessor.blockPositions.length,
      nameDrawCount: draws.length,
      violationCount: evaluated.violationCount,
      violations: evaluated.violations.slice(0, 4)
    };
    return result;
  }

  async function runMatrix(imageLabel) {
    var modes = ['vertical', 'edge-top', 'edge-right', 'grid'];
    var sizes = [150, 300, 600];
    var combos = [];
    for (var mi = 0; mi < modes.length; mi += 1) {
      for (var si = 0; si < sizes.length; si += 1) {
        combos.push(await runCombo(imageLabel, modes[mi], sizes[si]));
      }
    }
    return combos;
  }

  async function runLongNameMatrix(imageLabel, names) {
    var originalGetColorName = getColorName;
    var combos = [];
    try {
      for (var ni = 0; ni < names.length; ni += 1) {
        (function (value) { getColorName = function () { return value; }; })(names[ni]);
        var matrix = await runMatrix(imageLabel);
        matrix.forEach(function (combo) { combo.longName = names[ni]; combos.push(combo); });
      }
    } finally {
      getColorName = originalGetColorName;
    }
    return combos;
  }

  function ensureNamesOn() {
    setToggle('#showColorNameToggle', true);
    setToggle('#showLabelToggle', true);
  }

  // ------------------------------------------------------------------ 主体
  await waitFor(function () {
    try { return !!(appState && imageProcessor && imagePreview && imageProcessor.canvas); } catch (error) { return false; }
  }, 15000);

  window.__coTextLoadCount = 0;
  var previousLoadImage = imagePreview.loadImage;
  imagePreview.loadImage = function patchedLoadImage() {
    window.__coTextLoadCount = (window.__coTextLoadCount || 0) + 1;
    return previousLoadImage.apply(this, arguments);
  };

  var bands = ['#C0392B', '#2980B9', '#27AE60', '#F1C40F', '#8E44AD'];
  var bigBase64 = makeJpegBase64(1200, 900, bands);
  var smallBase64 = makeJpegBase64(400, 300, bands);

  var report = {
    check14: { problems: [], phaseA: null, phaseB: null },
    check15: { problems: [], combos: [] },
    check16: { problems: [], combos: [] }
  };

  await dropAndWait('textprobe-1200x900.jpg', bigBase64);

  Recorder.install();
  LabelHook.install();
  try {
    ensureNamesOn();
    await settle(2);

    // ===== 14. 名称与色号是独立开关 =====
    applyMode('vertical');
    await settle(2);
    setToggle('#showLabelToggle', true);
    setToggle('#showColorNameToggle', true);
    await settle(2);

    var recordsA = captureFrame();
    var hexA = recordsA.filter(function (r) { return isHexText(r.text); });
    var nameA = recordsA.filter(function (r) { return !isHexText(r.text) && r.text; });

    setToggle('#showLabelToggle', false);
    await settle(2);
    var recordsB = captureFrame();
    var hexB = recordsB.filter(function (r) { return isHexText(r.text); });
    var nameB = recordsB.filter(function (r) { return !isHexText(r.text) && r.text; });

    report.check14.phaseA = { hex: hexA.length, name: nameA.length, nameTexts: Array.from(new Set(nameA.map(function (r) { return r.text; }))) };
    report.check14.phaseB = { hex: hexB.length, name: nameB.length, nameTexts: Array.from(new Set(nameB.map(function (r) { return r.text; }))) };
    if (!(report.check14.phaseA.hex > 0 && report.check14.phaseA.name > 0)) report.check14.problems.push('色号+名称同时开启时未同时绘制（hex=' + report.check14.phaseA.hex + '，name=' + report.check14.phaseA.name + '）');
    if (!(report.check14.phaseB.name > 0)) report.check14.problems.push('关闭色号后名称消失（name=' + report.check14.phaseB.name + '）');
    if (report.check14.phaseB.hex > 0) report.check14.problems.push('关闭色号后仍绘制了 ' + report.check14.phaseB.hex + ' 条 hex 文本');

    // ===== 15. 三种模式 × 三种尺寸 × 两张图 的名称包围盒 =====
    ensureNamesOn();
    await settle(2);
    report.check15.combos = report.check15.combos.concat(await runMatrix('1200x900'));

    await dropAndWait('textprobe-400x300.jpg', smallBase64);
    ensureNamesOn();
    await settle(2);
    report.check15.combos = report.check15.combos.concat(await runMatrix('400x300'));

    report.check15.combos.forEach(function (combo) {
      if (combo.violationCount > 0) {
        report.check15.problems.push(combo.image + ' / ' + combo.mode + ' / ' + combo.size + 'px：' + combo.violationCount + ' 处越界 ' + JSON.stringify(combo.violations));
      }
    });

    // ===== 16. 超长英文名 =====
    var longNames = ['LightGoldenrodYellow', 'LuminousBrightOrange'];
    // 当前是 400x300；先在它上面跑，再换回 1200x900 跑一遍
    var smallCombos = await runLongNameMatrix('400x300', longNames);
    await dropAndWait('textprobe-1200x900-long.jpg', bigBase64);
    ensureNamesOn();
    await settle(2);
    var bigCombos = await runLongNameMatrix('1200x900', longNames);
    report.check16.combos = smallCombos.concat(bigCombos);
    report.check16.combos.forEach(function (combo) {
      if (combo.violationCount > 0) {
        report.check16.problems.push(combo.image + ' / ' + combo.mode + ' / ' + combo.size + 'px / ' + combo.longName + '：' + combo.violationCount + ' 处越界 ' + JSON.stringify(combo.violations));
      }
    });
  } finally {
    Recorder.restore();
    LabelHook.restore();
  }

  return report;
}
// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

const IGNORED_CONSOLE_ERRORS = [/favicon/i, /Failed to load resource/i];

async function main() {
  if (!existsSync(RENDERER_ROOT)) {
    console.error('[smoke] 找不到部署目录：' + RENDERER_ROOT);
    return 1;
  }

  const executablePath = resolveExecutablePath();
  if (!executablePath) {
    printMissingBrowserHint();
    return 1;
  }

  const { server, origin } = await startStaticServer(RENDERER_ROOT);
  const consoleErrors = [];
  const pageErrors = [];
  let passed = 0;
  const failures = [];
  let page = null;
  let context = null;
  let browser = null;

  const captureFailureScreenshot = async () => {
    if (!page || page.isClosed()) return;
    try {
      await fsp.mkdir(ARTIFACTS_DIR, { recursive: true });
      await page.screenshot({ path: FAILURE_SHOT });
      console.log('   ↳ 失败截图：' + path.relative(REPO_ROOT, FAILURE_SHOT));
    } catch (error) {
      console.log('   ↳ 失败截图写入失败：' + (error && error.message ? error.message : error));
    }
  };

  const check = async (name, fn) => {
    try {
      await fn();
      passed += 1;
      console.log('✓ ' + name);
    } catch (error) {
      const message = error && error.message ? error.message : String(error);
      failures.push({ name, message });
      console.log('✗ ' + name + ' — ' + message);
      await captureFailureScreenshot();
    }
  };

  try {
    console.log('ColorPhoto 冒烟测试');
    console.log('  仓库目录：' + REPO_ROOT);
    console.log('  静态根目录：' + path.relative(REPO_ROOT, RENDERER_ROOT));
    console.log('  浏览器：' + executablePath);
    console.log('');

    try {
      browser = await chromium.launch({ executablePath, headless: true });
    } catch (error) {
      const message = error && error.message ? error.message : String(error);
      console.error('[smoke] 启动浏览器失败：' + message.split('\n')[0]);
      if (/EPERM|EACCES|access is denied|拒绝访问/i.test(message)) {
        console.error('');
        console.error('  提示：当前 shell 很可能运行在受限沙箱中（禁止创建命名管道 / 子进程管道）。');
        console.error('  Chromium 的 Mojo IPC 依赖命名管道，因此浏览器无法在沙箱内启动。');
        console.error('  请在普通终端（非沙箱）中运行 node smoke.mjs。');
        console.error('');
        console.error('[smoke] 冒烟测试中止：无法启动浏览器');
        return 1;
      }
      throw error;
    }
    context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true
    });
    page = await context.newPage();
    page.setDefaultTimeout(20000);

    page.on('pageerror', (error) => {
      pageErrors.push(error && error.message ? error.message : String(error));
    });
    page.on('console', (message) => {
      if (message.type() !== 'error') return;
      const text = message.text();
      if (IGNORED_CONSOLE_ERRORS.some((pattern) => pattern.test(text))) return;
      consoleErrors.push(text);
    });

    console.log('  静态服务器：' + origin);
    console.log('');

    await page.goto(origin + '/', { waitUntil: 'load' });

    // 页面里的 appState / imageProcessor 是顶级 const / let，属于全局词法作用域，
    // 不是 window 的属性，所以 waitForFunction 里必须用裸标识符。
    await page.waitForFunction(() => {
      try {
        return !!(appState && imageProcessor && imagePreview);
      } catch (error) {
        return false;
      }
    }, null, { timeout: 20000 });

    // ---------- 准备：生成一张 1200x900、5 条等宽横向色带的测试 JPEG ----------
    const prep = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 900;
      const ctx = canvas.getContext('2d');
      const bands = ['#C0392B', '#2980B9', '#27AE60', '#F1C40F', '#8E44AD'];
      const bandHeight = canvas.height / bands.length;
      bands.forEach((color, index) => {
        ctx.fillStyle = color;
        ctx.fillRect(0, Math.round(index * bandHeight), canvas.width, Math.ceil(bandHeight));
      });
      return {
        dataUrl: canvas.toDataURL('image/jpeg', 0.95),
        width: canvas.width,
        height: canvas.height
      };
    });

    const testImageDataUrl = prep.dataUrl;
    const testImageBase64 = testImageDataUrl.replace(/^data:image\/jpeg;base64,/, '');
    if (!testImageDataUrl.startsWith('data:image/jpeg;base64,')) {
      console.error('[smoke] 测试图生成失败：' + String(testImageDataUrl).slice(0, 80));
      return 1;
    }
    const testImageBytes = Buffer.from(testImageBase64, 'base64');
    console.log('  测试图：' + prep.width + 'x' + prep.height + '，' + testImageBytes.length + ' 字节 JPEG');
    console.log('');

    await installLoadHook(page);

    // ---------- 1. 导入与提取 ----------
    await dropAndWaitForImage(page, 'band-1.jpg', testImageBase64);

    await check('1. 导入与提取', async () => {
      const state = await page.evaluate(() => ({
        queueLength: appState.imageQueue.length,
        allExtractedLength: appState.allExtractedColors.length,
        extractedLength: appState.extractedColors.length,
        colorItemCount: document.querySelectorAll('#colorList .color-item').length,
        exportDisabled: document.getElementById('exportBtn').disabled
      }));
      const problems = [];
      expectEq(problems, 'appState.imageQueue.length', state.queueLength, 1);
      expectEq(problems, 'appState.allExtractedColors.length', state.allExtractedLength, 5);
      expectEq(problems, 'appState.extractedColors.length', state.extractedLength, 5);
      expectEq(problems, '#colorList .color-item 数量', state.colorItemCount, 5);
      expectEq(problems, '#exportBtn.disabled', state.exportDisabled, false);
      throwIfProblems(problems);
    });

    // ---------- 2. P0-3 色块数量可逆 ----------
    await check('2. P0-3 色块数量可逆', async () => {
      await page.click('input[name="colorCount"][value="3"]');
      await settle(page, 2);
      const afterThree = await page.evaluate(() => imageProcessor.colors.length);

      await page.click('input[name="colorCount"][value="5"]');
      await settle(page, 2);
      const afterFive = await page.evaluate(() => imageProcessor.colors.length);

      const problems = [];
      expectEq(problems, '点击「3个」后 imageProcessor.colors.length', afterThree, 3);
      expectEq(problems, '点击「5个」后 imageProcessor.colors.length', afterFive, 5);
      throwIfProblems(problems);
    });

    // ---------- 3. P1-4 排序可逆 ----------
    await check('3. P1-4 排序可逆', async () => {
      const originalHex = await page.evaluate(() => appState.allExtractedColors.map((c) => c.hex).slice(0, 5));

      await page.selectOption('#colorSortSelect', 'hue');
      await settle(page, 2);
      const hues = await page.evaluate(() => imageProcessor.colors.map((c) => c.hue));

      await page.selectOption('#colorSortSelect', 'original');
      await settle(page, 2);
      const hexNow = await page.evaluate(() => imageProcessor.colors.map((c) => c.hex));

      const problems = [];
      for (let i = 1; i < hues.length; i += 1) {
        if (!(hues[i] >= hues[i - 1] - 1e-9)) {
          problems.push('按色相排序后 hue 非递减被破坏：第 ' + i + ' 项 ' + hues[i - 1] + ' → ' + hues[i]);
          break;
        }
      }
      expectEq(problems, '排序切回 original 后 imageProcessor.colors 的 hex 序列', hexNow, originalHex);
      throwIfProblems(problems);
    });

    // ---------- 4. P0-1 边缘方向 ----------
    await check('4. P0-1 边缘方向', async () => {
      await page.click('input[name="displayMode"][value="edge"]');
      await settle(page, 2);
      const snapshot0 = await readBlockSnapshot(page);

      const problems = [];
      expectEq(problems, '切换后 imageProcessor.displayMode', snapshot0.displayMode, 'edge');
      if (!snapshot0.blocks || snapshot0.blocks.length === 0) {
        problems.push('边缘模式没有生成任何色块');
        throwIfProblems(problems);
      }

      const initialRight = snapshot0.blocks[0];
      const captured = { right: initialRight };

      for (const position of ['top', 'left', 'bottom', 'right']) {
        await page.click('.edge-btn[data-position="' + position + '"]');
        await settle(page, 1);
        const snapshot = await readBlockSnapshot(page);
        captured[position] = snapshot.blocks && snapshot.blocks[0] ? snapshot.blocks[0] : null;
      }

      const top = captured.top;
      const left = captured.left;
      const right = captured.right;
      const blockSize = snapshot0.blockSize;
      const canvasWidth = snapshot0.canvasWidth;

      if (!top) problems.push('点「上」后拿不到 block0');
      else {
        expectEq(problems, '点「上」后 block0.y', top.y, 0);
        expectEq(problems, '点「上」后 block0.x', top.x, 0);
      }
      if (!left) problems.push('点「左」后拿不到 block0');
      else {
        expectEq(problems, '点「左」后 block0.x', left.x, 0);
        expectEq(problems, '点「左」后 block0.width（当前 blockSize=' + blockSize + '）', left.width, blockSize);
      }
      if (!right) problems.push('点回「右」后拿不到 block0');
      else {
        expectEq(problems, '点回「右」后 block0.x（canvas.width - blockSize）', right.x, canvasWidth - blockSize);
      }

      const distinct = new Set(
        [captured.right, captured.top, captured.left, captured.bottom]
          .filter(Boolean)
          .map((p) => [Math.round(p.x), Math.round(p.y), Math.round(p.width), Math.round(p.height)].join(':'))
      );
      expectTrue(problems, '四个方向至少产生 3 组不同坐标（实际 ' + distinct.size + ' 组）', distinct.size >= 3);

      throwIfProblems(problems);
    });

    // ---------- 5. P0-2 边缘尺寸 ----------
    await check('5. P0-2 边缘尺寸', async () => {
      // 上一步结束时处于 edge + right
      await setBlockSizeSlider(page, 400);
      await settle(page, 2);
      const rightSnapshot = await readBlockSnapshot(page);
      const rightBlock = rightSnapshot.blocks && rightSnapshot.blocks[0];

      await page.click('.edge-btn[data-position="top"]');
      await settle(page, 2);
      const topSnapshot = await readBlockSnapshot(page);
      const topBlock = topSnapshot.blocks && topSnapshot.blocks[0];

      const problems = [];
      expectEq(problems, 'imageProcessor.blockSize', rightSnapshot.blockSize, 400);
      if (!rightBlock) problems.push('edge+right 拿不到 block0');
      else expectEq(problems, 'edge+right 时 block0.width', rightBlock.width, 400);
      if (!topBlock) problems.push('edge+top 拿不到 block0');
      else expectEq(problems, 'edge+top 时 block0.height', topBlock.height, 400);
      throwIfProblems(problems);
    });

    // ---------- 6. P1-6 方格位置保持 ----------
    await check('6. P1-6 方格位置保持', async () => {
      await page.click('input[name="displayMode"][value="grid"]');
      await settle(page, 2);
      await setBlockSizeSlider(page, 300);
      await settle(page, 2);

      const beforeSnapshot = await readBlockSnapshot(page);
      const beforeCenter = groupCenter(beforeSnapshot);
      const colorsBeforeSort = await page.evaluate(() => imageProcessor.colors.length);

      await page.selectOption('#colorSortSelect', 'brightness');
      await settle(page, 2);

      const afterSnapshot = await readBlockSnapshot(page);
      const afterCenter = groupCenter(afterSnapshot);
      const block0 = afterSnapshot.blocks && afterSnapshot.blocks[0];
      const colorsAfterSort = await page.evaluate(() => imageProcessor.colors.length);

      const problems = [];
      // 方格模式固定渲染前 4 个颜色：颜色数量必须恒为 4，否则 setColors 会误判「数量变化」而重置位置
      expectEq(problems, '方格模式（调大小后）imageProcessor.colors.length', colorsBeforeSort, 4);
      expectEq(problems, '方格模式（切换排序后）imageProcessor.colors.length', colorsAfterSort, 4);
      if (!beforeCenter || !afterCenter) {
        problems.push('方格模式拿不到色块中心点（before=' + format(beforeCenter) + ', after=' + format(afterCenter) + '）');
      } else {
        const dx = Math.abs(afterCenter.x - beforeCenter.x);
        const dy = Math.abs(afterCenter.y - beforeCenter.y);
        if (dx > 1 || dy > 1) {
          problems.push('切换排序后中心点漂移：Δx=' + dx.toFixed(2) + '，Δy=' + dy.toFixed(2) +
            '（before=' + format(beforeCenter) + '，after=' + format(afterCenter) + '）');
        }
      }
      if (!block0) problems.push('方格模式拿不到 block0');
      else if (block0.x === 10) problems.push('切换排序后 block0.x 被打回左上角默认值 10');
      throwIfProblems(problems);
    });

    // ---------- 7. P2-9 单次重绘 ----------
    await check('7. P2-9 单次交互只重绘一次', async () => {
      await page.evaluate(() => {
        window.__coOriginalRender = imageProcessor.render;
        window.__coRenderCount = 0;
        imageProcessor.render = function patchedRender(...args) {
          window.__coRenderCount = (window.__coRenderCount || 0) + 1;
          return window.__coOriginalRender.apply(this, args);
        };
      });
      try {
        await page.evaluate(() => {
          window.__coRenderCount = 0;
          const slider = document.getElementById('blockSizeSlider');
          slider.value = '350';
          slider.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await settle(page, 2);
        const renderCount = await page.evaluate(() => window.__coRenderCount);
        const blockSize = await page.evaluate(() => imageProcessor.blockSize);
        const problems = [];
        expectEq(problems, 'imageProcessor.blockSize（确认回调已执行）', blockSize, 350);
        expectEq(problems, '一次滑块 input 触发的 imageProcessor.render 次数', renderCount, 1);
        throwIfProblems(problems);
      } finally {
        await page.evaluate(() => {
          try {
            if (window.__coOriginalRender) imageProcessor.render = window.__coOriginalRender;
          } catch (error) {
            /* 还原失败会影响后续重绘，但不应掩盖断言结果 */
          }
        });
      }
    });

    // ---------- 8. P1-7 拖拽钳制 ----------
    await check('8. P1-7 拖拽钳制', async () => {
      await page.click('input[name="displayMode"][value="vertical"]');
      await settle(page, 2);
      await setBlockSizeSlider(page, 150);
      await settle(page, 2);

      const startPoint = await page.evaluate(() => {
        const canvas = imageProcessor.canvas;
        const rect = canvas.getBoundingClientRect();
        const block = imageProcessor.blockPositions[0];
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        return {
          x: rect.left + (block.x + block.width / 2) / scaleX,
          y: rect.top + (block.y + block.height / 2) / scaleY,
          blockCount: imageProcessor.blockPositions.length
        };
      });

      await page.mouse.move(startPoint.x, startPoint.y);
      await page.mouse.down();
      await page.mouse.move(2, 2, { steps: 12 });
      await page.mouse.up();
      await settle(page, 2);

      const snapshot = await readBlockSnapshot(page);
      const problems = [];
      if (!snapshot.blocks || snapshot.blocks.length === 0) {
        problems.push('拖拽后没有色块');
        throwIfProblems(problems);
      }
      for (let i = 0; i < snapshot.blocks.length; i += 1) {
        const block = snapshot.blocks[i];
        if (block.x < -1 || block.y < -1) {
          problems.push('block' + i + ' 左上角越界：(' + block.x + ', ' + block.y + ')');
        }
        if (block.x + block.width > snapshot.canvasWidth + 1 || block.y + block.height > snapshot.canvasHeight + 1) {
          problems.push('block' + i + ' 右下角越界：x+width=' + (block.x + block.width) +
            '，y+height=' + (block.y + block.height) +
            '（画布 ' + snapshot.canvasWidth + 'x' + snapshot.canvasHeight + '）');
        }
      }
      throwIfProblems(problems);
    });

    // ---------- 9. P1-5 队列不清空 ----------
    await check('9. P1-5 队列不清空', async () => {
      const problems = [];

      await dropImage(page, 'band-2.jpg', testImageBase64);
      await softWait(page, () => {
        try { return appState.imageQueue.length >= 2; } catch (error) { return false; }
      }, 4000);
      await settle(page, 4);

      const afterSecondDrop = await page.evaluate(() => ({
        queueLength: appState.imageQueue.length,
        queuePanelDisplay: getComputedStyle(document.getElementById('queuePanel')).display
      }));
      expectEq(problems, 'drop 第二张后 appState.imageQueue.length', afterSecondDrop.queueLength, 2);
      expectEq(problems, 'drop 第二张后 #queuePanel 的 display', afterSecondDrop.queuePanelDisplay, 'flex');

      const fileChooserPromise = page.waitForEvent('filechooser', { timeout: 15000 });
      await page.click('#importBtn');
      const fileChooser = await fileChooserPromise;
      await fileChooser.setFiles([{
        name: 'third.jpg',
        mimeType: 'image/jpeg',
        buffer: testImageBytes
      }]);
      await softWait(page, () => {
        try { return appState.imageQueue.length >= 3; } catch (error) { return false; }
      }, 6000);
      await settle(page, 4);

      const afterImport = await page.evaluate(() => ({
        queueLength: appState.imageQueue.length,
        names: appState.imageQueue.map((item) => item.name)
      }));
      expectEq(problems, '点击导入按钮后 appState.imageQueue.length', afterImport.queueLength, 3);

      throwIfProblems(problems);
    });

    // ---------- 10. P2-10 相邻预加载 ----------
    await check('10. P2-10 相邻图片预加载', async () => {
      const info = await page.evaluate(() => {
        try {
          const queue = appState.imageQueue;
          const item = queue[1];
          return {
            queueLength: queue.length,
            currentIndex: appState.currentQueueIndex,
            hasPreloadedImage: !!(item && item.preloadedImage instanceof HTMLImageElement),
            preloadedImageType: item ? Object.prototype.toString.call(item.preloadedImage) : '无第 2 项',
            preloadedFlag: item ? item.preloaded : undefined,
            itemKeys: item ? Object.keys(item) : []
          };
        } catch (error) {
          return { error: String(error) };
        }
      });
      const problems = [];
      expectTrue(problems, '队列长度 >= 2（实际 ' + info.queueLength + '）', info.queueLength >= 2);
      expectTrue(problems,
        'appState.imageQueue[1].preloadedImage instanceof HTMLImageElement' +
        '（实际 currentIndex=' + format(info.currentIndex) +
        '，preloadedImage=' + format(info.preloadedImageType) +
        '，preloaded=' + format(info.preloadedFlag) +
        '，keys=' + format(info.itemKeys) + '）',
        info.hasPreloadedImage);
      throwIfProblems(problems);
    });

    // ---------- 11. 母集合恒为 5（先切 3 色 → 导入新图 → 切回 5 个） ----------
    await check('11. 母集合恒为 5（先切 3 色再导入再切回 5）', async () => {
      // 先回到纵向模式（色块数量控件只在纵向模式可见）并切到 3 色
      await page.click('input[name="displayMode"][value="vertical"]');
      await settle(page, 2);
      await page.click('input[name="colorCount"][value="3"]');
      await settle(page, 2);
      const afterThree = await page.evaluate(() => ({
        colors: imageProcessor.colors.length,
        allExtracted: appState.allExtractedColors.length
      }));

      // 3 色状态下导入一张新图：母集合必须仍然提取 5 个颜色
      await dropAndWaitForImage(page, 'band-3.jpg', testImageBase64);
      const afterImport = await page.evaluate(() => ({
        colors: imageProcessor.colors.length,
        allExtracted: appState.allExtractedColors.length,
        colorCount: appState.colorCount,
        extractorCount: colorExtractor.colorCount
      }));

      // 再切回 5 个：必须能从母集合恢复出 5 个颜色
      await page.click('input[name="colorCount"][value="5"]');
      await settle(page, 2);
      const afterFive = await page.evaluate(() => ({
        colors: imageProcessor.colors.length,
        allExtracted: appState.allExtractedColors.length
      }));

      const problems = [];
      expectEq(problems, '切到 3 色后 imageProcessor.colors.length', afterThree.colors, 3);
      expectEq(problems, '切到 3 色后 appState.allExtractedColors.length（母集合）', afterThree.allExtracted, 5);
      expectEq(problems, 'colorExtractor.colorCount（提取数量恒为 5）', afterImport.extractorCount, 5);
      expectEq(problems, '导入新图后 appState.allExtractedColors.length（母集合仍为 5）', afterImport.allExtracted, 5);
      expectEq(problems, '导入新图后（当前选 3 色）imageProcessor.colors.length', afterImport.colors, 3);
      expectEq(problems, '切回 5 个后 imageProcessor.colors.length', afterFive.colors, 5);
      throwIfProblems(problems);
    });

    // ---------- 12. 导出 + P1-8 EXIF 方向 ----------
    await check('12. 导出与 EXIF 方向', async () => {
      // 在页面内用 piexif 造一张 Orientation=6 的 JPEG
      const exifDataUrl = await page.evaluate((source) => {
        const exifObj = piexif.load(source);
        exifObj['0th'][piexif.ImageIFD.Orientation] = 6;
        return piexif.insert(piexif.dump(exifObj), source);
      }, testImageDataUrl);

      if (!exifDataUrl.startsWith('data:image/jpeg;base64,')) {
        throw new Error('页面内构造带 EXIF 的 JPEG 失败：' + String(exifDataUrl).slice(0, 80));
      }
      const exifBase64 = exifDataUrl.replace(/^data:image\/jpeg;base64,/, '');

      await dropAndWaitForImage(page, 'exif-orient6.jpg', exifBase64);

      const problems = [];

      const downloadPromise = page.waitForEvent('download', { timeout: 20000 });
      await page.click('#exportBtn');
      const download = await downloadPromise;
      const suggestedFilename = download.suggestedFilename();
      expectTrue(problems, '导出文件名以 _colored.jpg 结尾（实际 ' + suggestedFilename + '）',
        typeof suggestedFilename === 'string' && suggestedFilename.endsWith('_colored.jpg'));

      const downloadPath = await download.path();
      if (!downloadPath) {
        problems.push('下载文件没有落到磁盘（download.path() 为 null）');
        throwIfProblems(problems);
      }
      const bytes = await fsp.readFile(downloadPath);

      expectTrue(problems,
        '导出文件字节以 FF D8 开头（实际 ' + bytes.subarray(0, 2).toString('hex').toUpperCase() + '）',
        bytes.length > 2 && bytes[0] === 0xFF && bytes[1] === 0xD8);

      const exifInfo = parseJpegOrientation(bytes);
      if (!exifInfo.isJpeg) problems.push('导出文件不是 JPEG（缺少 FFD8 头）');
      if (!exifInfo.hasExif) problems.push('导出文件中没有 APP1/Exif 段');
      expectEq(problems, '导出 JPEG IFD0 中 tag 274 (Orientation)', exifInfo.orientation, 1);
      expectTrue(problems, '导出 JPEG 的 EXIF 字节序为 II 或 MM（实际 ' + format(exifInfo.byteOrder) + '）',
        exifInfo.byteOrder === 'II' || exifInfo.byteOrder === 'MM');

      throwIfProblems(problems);
    });

    // ---------- 13. 无 JS 错误 ----------
    await check('13. 无 JS 错误', async () => {
      const problems = [];
      if (pageErrors.length > 0) problems.push('pageerror（' + pageErrors.length + ' 条）：' + pageErrors.join(' | '));
      if (consoleErrors.length > 0) problems.push('console.error（' + consoleErrors.length + ' 条）：' + consoleErrors.join(' | '));
      throwIfProblems(problems);
    });
    // ---------- 14~16 共用一次页面内测量（文本排版：记录 fillText/strokeText 后算墨迹包围盒） ----------
    let layoutReport = null;
    let layoutError = null;
    const layoutErrorsBefore = pageErrors.length + consoleErrors.length;
    try {
      layoutReport = await page.evaluate(runTextLayoutChecks);
    } catch (error) {
      layoutError = error && error.message ? error.message : String(error);
    }
    const layoutErrorsAfter = pageErrors.length + consoleErrors.length;

    const layoutProblems = (sectionName) => {
      const problems = [];
      if (layoutError) {
        problems.push('页面内文本排版测量失败：' + layoutError);
        return problems;
      }
      if (layoutErrorsAfter > layoutErrorsBefore) {
        problems.push('文本排版检查期间新增 ' + (layoutErrorsAfter - layoutErrorsBefore) + ' 条 JS 错误');
      }
      const section = layoutReport && layoutReport[sectionName];
      if (!section) problems.push('页面没有返回 ' + sectionName + ' 报告');
      return problems;
    };

    // ---------- 14. 名称与色号是独立开关 ----------
    await check('14. 名称与色号是独立开关', async () => {
      const problems = layoutProblems('check14');
      if (!layoutError && layoutReport && layoutReport.check14) {
        const section = layoutReport.check14;
        section.problems.forEach((item) => problems.push(item));
        const phaseA = section.phaseA || {};
        const phaseB = section.phaseB || {};
        if (!(phaseA.hex > 0 && phaseA.name > 0)) {
          problems.push('「色号+名称」同时开启时应同时绘制（hex=' + format(phaseA.hex) + '，name=' + format(phaseA.name) + '）');
        }
        if (!(phaseB.name > 0)) problems.push('关闭「色号显示」后名称消失了（name=' + format(phaseB.name) + '）');
        if (phaseB.hex > 0) problems.push('关闭「色号显示」后仍绘制了 ' + phaseB.hex + ' 条 hex 文本');
        if (format(phaseB.nameTexts) === format([])) problems.push('关闭色号后没有捕获到任何名称文本');
      }
      throwIfProblems(problems);
    });

    // ---------- 15. 三种模式 × 三种尺寸 × 两张图：名称不越出所属色块 ----------
    await check('15. 名称不越出所属色块（3 模式 × 3 尺寸 × 2 图片）', async () => {
      const problems = layoutProblems('check15');
      if (!layoutError && layoutReport && layoutReport.check15) {
        const section = layoutReport.check15;
        section.problems.forEach((item) => problems.push(item));
        const combos = section.combos || [];
        if (combos.length !== 24) problems.push('组合数异常：期望 24（4 种模式变体 × 3 档尺寸 × 2 张图），实际 ' + combos.length);
        // 明确覆盖「400x300 + blockSize 600 + vertical」：允许不绘制名称，但不允许名称包围盒超出 canvas
        const target = combos.filter((c) => c.image === '400x300' && c.mode === 'vertical' && c.size === 600);
        if (target.length !== 1) {
          problems.push('缺少「400x300 + vertical + 600px」目标组合');
        } else if (target[0].violationCount > 0) {
          problems.push('「400x300 + vertical + 600px」越界：' + JSON.stringify(target[0].violations));
        }
      }
      throwIfProblems(problems);
    });

    // ---------- 16. 超长英文名不溢出 ----------
    await check('16. 超长英文名不溢出', async () => {
      const problems = layoutProblems('check16');
      if (!layoutError && layoutReport && layoutReport.check16) {
        const section = layoutReport.check16;
        section.problems.forEach((item) => problems.push(item));
        const combos = section.combos || [];
        if (combos.length !== 48) problems.push('组合数异常：期望 48（2 个超长名 × 4 种模式变体 × 3 档尺寸 × 2 张图），实际 ' + combos.length);
      }
      throwIfProblems(problems);
    });

  } finally {
    if (context) await context.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
    await new Promise((resolve) => server.close(resolve));
  }

  if (failures.length > 0) {
    console.log('');
    console.log('失败详情：');
    for (const failure of failures) {
      console.log(' - ' + failure.name + ': ' + failure.message);
    }
  }
  console.log('');
  console.log(passed + ' passed / ' + failures.length + ' failed');
  return failures.length === 0 ? 0 : 1;
}

let exitCode = 1;
try {
  exitCode = await main();
} catch (error) {
  console.error('[smoke] 未捕获异常：' + (error && error.stack ? error.stack : error));
  exitCode = 1;
}
process.exit(exitCode);
