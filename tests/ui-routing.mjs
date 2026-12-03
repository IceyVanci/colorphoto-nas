#!/usr/bin/env node
/**
 * UI 模式路由 + 桌面像素基线测试
 *
 * 两件事：
 *   A. 路由矩阵：验证桌面/移动判定在各种环境下都正确（能力检测、UA 兜底、URL 强制、本地记忆）
 *   B. 桌面像素基线：对指定渲染目录截图，与基线逐字节比对 —— 用于证明"新增移动端代码不影响桌面"
 *
 * 用法：
 *   node ui-routing.mjs --root ../src/renderer --baseline art/desktop-baseline.json
 *   node ui-routing.mjs --root ../src/renderer --compare  art/desktop-baseline.json
 *
 * 说明：
 *   - 截图前注入确定性 PRNG（k-means 初始化用 Math.random），保证同一份代码截图可复现
 *   - Chromium 的 PNG 编码是确定性的，所以"字节相同"等价于"像素相同"
 */

import { createServer } from 'node:http';
import { existsSync, promises as fsp } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

let chromium;
try {
  ({ chromium } = await import('playwright-core'));
} catch (error) {
  console.error('[ui-routing] 无法加载 playwright-core，请先在 tests/ 下 npm install');
  process.exit(1);
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const getArg = (name, fallback) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const RENDERER_ROOT = path.resolve(__dirname, getArg('root', '../src/renderer'));
const BASELINE_FILE = getArg('baseline', null);
const MOBILE_CHECK = args.includes('--mobile');
const COMPARE_FILE = getArg('compare', null);

// ---------------------------------------------------------------------------
// 静态服务器
// ---------------------------------------------------------------------------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.ttf': 'font/ttf',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml'
};

function startServer(rootDir) {
  const server = createServer(async (req, res) => {
    try {
      const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const rel = urlPath === '/' ? '/index.html' : urlPath;
      const file = path.join(rootDir, rel);
      if (!file.startsWith(rootDir)) { res.writeHead(403).end(); return; }
      const data = await fsp.readFile(file);
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    } catch (error) {
      res.writeHead(404).end('not found');
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, origin: 'http://127.0.0.1:' + server.address().port })));
}

// ---------------------------------------------------------------------------
// 浏览器
// ---------------------------------------------------------------------------
function resolveChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium'
  ].filter(Boolean);
  return candidates.find(p => existsSync(p)) || null;
}

// 固定 Math.random，让 k-means 提取结果可复现
const SEED_SCRIPT = `(() => {
  let s = 0x9e3779b9;
  Math.random = function () {
    s |= 0; s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
})();`;

const VIEWPORTS = [
  { name: 'desktop-1440x900', width: 1440, height: 900 },
  { name: 'desktop-1920x1080', width: 1920, height: 1080 },
  { name: 'desktop-1280x800', width: 1280, height: 800 }
];

let passed = 0;
const failures = [];
const check = (name, ok, detail) => {
  if (ok) { passed++; console.log('✓ ' + name); }
  else { failures.push(name + (detail ? ' — ' + detail : '')); console.log('✗ ' + name + (detail ? ' — ' + detail : '')); }
};

// ---------------------------------------------------------------------------
// A. 路由矩阵
// ---------------------------------------------------------------------------
const ROUTING_CASES = [
  { name: '桌面默认（无触摸/桌面UA）', expect: 'desktop', expectSource: 'default', query: '' },
  { name: '触摸设备（hasTouch）', expect: 'mobile', expectSource: 'capability', touch: true },
  { name: 'URL 强制移动', expect: 'mobile', expectSource: 'url', query: '?ui=mobile' },
  { name: 'URL 强制桌面（触摸设备）', expect: 'desktop', expectSource: 'url', query: '?ui=desktop', touch: true },
  { name: 'UA 兜底（iPhone UA，无触摸）', expect: 'mobile', expectSource: 'ua', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' },
  { name: '本地记忆（localStorage=mobile）', expect: 'mobile', expectSource: 'saved', saved: 'mobile' }
];

async function runRoutingMatrix(browser, origin) {
  console.log('\n[ A ] UI 路由矩阵');
  for (const testCase of ROUTING_CASES) {
    const context = await browser.newContext({
      hasTouch: !!testCase.touch,
      userAgent: testCase.ua,
      viewport: { width: 1280, height: 800 }
    });
    await context.addInitScript(SEED_SCRIPT);
    if (testCase.saved) {
      await context.addInitScript((value) => {
        try { window.localStorage.setItem('colorphoto.ui', value); } catch (e) {}
      }, testCase.saved);
    }
    const page = await context.newPage();
    await page.goto(origin + '/' + (testCase.query || ''));
    await page.waitForFunction(() => {
      try { return !!(window.ColorPhotoUI && document.documentElement.dataset.ui); } catch (e) { return false; }
    }, null, { timeout: 10000 }).catch(() => {});

    const actual = await page.evaluate(() => ({
      mode: document.documentElement.dataset.ui,
      source: document.documentElement.dataset.uiSource
    }));

    check(
      '  ' + testCase.name,
      actual.mode === testCase.expect && actual.source === testCase.expectSource,
      '期望 ' + testCase.expect + '/' + testCase.expectSource + '，实际 ' + actual.mode + '/' + actual.source
    );
    await context.close();
  }
}


// ---------------------------------------------------------------------------
// C. 移动端布局断言（--mobile）
// 断言值来自真实浏览器实测基线，改动布局后若回归会立刻失败
// ---------------------------------------------------------------------------
const MOBILE_VIEWPORTS = [
  { name: '390x844', width: 390, height: 844 },
  { name: '360x640', width: 360, height: 640 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '812x375', width: 812, height: 375 }
];

async function dropTestImage(page, width, height) {
  await page.evaluate(async ([w, h]) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const bands = ['#C0392B', '#2980B9', '#27AE60', '#F1C40F', '#8E44AD'];
    const bandHeight = canvas.height / bands.length;
    bands.forEach((color, index) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, Math.round(index * bandHeight), canvas.width, Math.ceil(bandHeight));
    });
    const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
    const bytes = Uint8Array.from(atob(dataUrl.split(',')[1]), c => c.charCodeAt(0));
    const file = new File([bytes], 'mobile.jpg', { type: 'image/jpeg' });
    const dt = new DataTransfer();
    dt.items.add(file);
    document.getElementById('dropZone').dispatchEvent(
      new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })
    );
  }, [width, height]);

  await page.waitForFunction(() => {
    try { return !!(window.imageProcessor && window.imageProcessor.originalImage && window.imageProcessor.colors.length > 0); } catch (e) { return false; }
  }, null, { timeout: 15000 });
  await page.waitForTimeout(300);
}

async function measureMobileLayout(page) {
  return page.evaluate(() => {
    const box = (selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), pos: cs.position, display: cs.display };
    };
    const scroll = document.scrollingElement;
    const buttons = [...document.querySelectorAll('.action-buttons .btn')].map(b => {
      const r = b.getBoundingClientRect();
      return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), bottom: +r.bottom.toFixed(1), font: getComputedStyle(b).fontSize };
    });
    return {
      dataUi: document.documentElement.dataset.ui,
      sheet: document.documentElement.dataset.sheet,
      innerW: innerWidth, innerH: innerHeight,
      scrollW: scroll.scrollWidth, scrollH: scroll.scrollHeight,
      topbar: box('.action-buttons'),
      preview: box('.preview-area'),
      canvas: box('#previewCanvas'),
      panel: box('.control-panel'),
      sortbar: box('#colorBlocks'),
      buttons,
      blockSize: window.imageProcessor.blockSize,
      canvasInternal: { w: imageProcessor.canvas.width, h: imageProcessor.canvas.height },
      hitToleranceCss: imageProcessor.hitToleranceCss,
      sizeMode: imageProcessor.sizeMode,
      sheetApi: !!(window.ColorPhotoUI && window.ColorPhotoUI.sheet)
    };
  });
}

async function runMobileLayoutChecks(browser, origin) {
  console.log('\n[ C ] 移动端布局断言');

  for (const viewport of MOBILE_VIEWPORTS) {
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
    await context.addInitScript(SEED_SCRIPT);
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', e => pageErrors.push(e.message));

    await page.goto(origin + '/?ui=mobile');
    await page.waitForFunction(() => {
      try { return !!(window.appState && window.ColorPhotoUI); } catch (e) { return false; }
    }, null, { timeout: 15000 });
    await dropTestImage(page, 1200, 900);

    const collapsed = await measureMobileLayout(page);
    check(`  ${viewport.name} 路由为 mobile`, collapsed.dataUi === 'mobile', 'data-ui=' + collapsed.dataUi);
    check(`  ${viewport.name} 无页面溢出`,
      collapsed.scrollW === collapsed.innerW && collapsed.scrollH === collapsed.innerH,
      `scroll ${collapsed.scrollW}x${collapsed.scrollH} vs ${collapsed.innerW}x${collapsed.innerH}`);
    check(`  ${viewport.name} 顶栏固定在顶部且高 52`,
      collapsed.topbar && collapsed.topbar.pos === 'fixed' && Math.abs(collapsed.topbar.y) < 1 && Math.abs(collapsed.topbar.h - 52) < 1,
      JSON.stringify(collapsed.topbar));
    check(`  ${viewport.name} 顶栏 4 个按钮同一行且不溢出`,
      collapsed.buttons.length === 4 && collapsed.buttons.every(b => b.bottom <= 52.5) &&
      Math.max(...collapsed.buttons.map(b => b.y)) - Math.min(...collapsed.buttons.map(b => b.y)) < 1,
      JSON.stringify(collapsed.buttons.map(b => ({ y: b.y, bottom: b.bottom }))));
    check(`  ${viewport.name} 排序条与抽屉贴合（空隙 <1px）`,
      collapsed.sortbar && collapsed.panel &&
      Math.abs((collapsed.sortbar.y + collapsed.sortbar.h) - collapsed.panel.y) < 1,
      `sortbar.bottom=${(collapsed.sortbar.y + collapsed.sortbar.h).toFixed(1)} panel.top=${collapsed.panel.y}`);
    check(`  ${viewport.name} collapsed 时不遮挡画布`,
      collapsed.sortbar && Math.abs((collapsed.sortbar.y + collapsed.sortbar.h) - collapsed.panel.y) < 1 &&
      Math.abs(collapsed.preview.y + collapsed.preview.h - collapsed.sortbar.y) < 1,
      '布局存在空隙或重叠');
    check(`  ${viewport.name} 色块尺寸按短边 15% 换算`,
      collapsed.blockSize === Math.round(Math.min(collapsed.canvasInternal.w, collapsed.canvasInternal.h) * 0.15),
      `blockSize=${collapsed.blockSize} canvas=${JSON.stringify(collapsed.canvasInternal)}`);

    // full 档：预览区必须 ≥150、画布不能为 0
    await page.evaluate(() => window.ColorPhotoUI.sheet.set('full'));
    await page.waitForTimeout(350);
    const full = await measureMobileLayout(page);
    check(`  ${viewport.name} full 档预览区 ≥150 且画布可见`,
      full.preview.h >= 149.5 && full.canvas && full.canvas.h > 1,
      `preview=${full.preview.h} canvas=${full.canvas ? full.canvas.h : 'null'}`);
    check(`  ${viewport.name} full 档无空隙`,
      Math.abs((full.sortbar.y + full.sortbar.h) - full.panel.y) < 1,
      `sortbar.bottom=${(full.sortbar.y + full.sortbar.h).toFixed(1)} panel.top=${full.panel.y}`);

    check(`  ${viewport.name} 无 JS 错误`, pageErrors.length === 0, pageErrors.join(' | '));

    await context.close();
  }
}

// ---------------------------------------------------------------------------
// B. 桌面截图（基线 / 比对）
// ---------------------------------------------------------------------------
async function captureDesktop(browser, origin) {
  const shots = {};

  for (const viewport of VIEWPORTS) {
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
    await context.addInitScript(SEED_SCRIPT);
    const page = await context.newPage();
    await page.goto(origin + '/');
    await page.waitForFunction(() => {
      try { return !!(window.appState && window.ColorPhotoUI); } catch (e) { return false; }
    }, null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(300);

    // 空态
    shots[viewport.name + '-empty'] = await page.screenshot({ animations: 'disabled' });

    // 导入测试图（5 条色带），走与真实用户相同的 drop 路径
    await page.evaluate(async () => {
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
      const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
      const bytes = Uint8Array.from(atob(dataUrl.split(',')[1]), c => c.charCodeAt(0));
      const file = new File([bytes], 'baseline.jpg', { type: 'image/jpeg' });
      const dt = new DataTransfer();
      dt.items.add(file);
      document.getElementById('dropZone').dispatchEvent(
        new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })
      );
    });

    await page.waitForFunction(() => {
      try { return !!(window.imageProcessor && window.imageProcessor.originalImage && window.imageProcessor.colors.length > 0); } catch (e) { return false; }
    }, null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(500);

    // 已导入图片态
    shots[viewport.name + '-image'] = await page.screenshot({ animations: 'disabled' });

    await context.close();
  }

  return shots;
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------
async function main() {
  if (!existsSync(RENDERER_ROOT)) {
    console.error('[ui-routing] 找不到渲染目录：' + RENDERER_ROOT);
    return 1;
  }
  const executablePath = resolveChrome();
  if (!executablePath) {
    console.error('[ui-routing] 未找到 Chrome/Edge，请设置 CHROME_PATH');
    return 1;
  }

  const { server, origin } = await startServer(RENDERER_ROOT);
  const browser = await chromium.launch({ executablePath, headless: true });

  try {
    console.log('渲染目录：' + RENDERER_ROOT);
    await runRoutingMatrix(browser, origin);

    if (MOBILE_CHECK) await runMobileLayoutChecks(browser, origin);

    if (BASELINE_FILE) {
      console.log('\n[ B ] 生成桌面像素基线');
      const shots = await captureDesktop(browser, origin);
      const outPath = path.resolve(__dirname, BASELINE_FILE);
      await fsp.mkdir(path.dirname(outPath), { recursive: true });
      const payload = {};
      for (const [key, buffer] of Object.entries(shots)) payload[key] = buffer.toString('base64');
      await fsp.writeFile(outPath, JSON.stringify(payload, null, 0));
      console.log('  ✓ 已写入 ' + Object.keys(shots).length + ' 张截图 → ' + path.relative(REPO_ROOT, outPath));
      passed += Object.keys(shots).length;
    }

    if (COMPARE_FILE) {
      console.log('\n[ B ] 桌面像素比对');
      const basePath = path.resolve(__dirname, COMPARE_FILE);
      if (!existsSync(basePath)) {
        console.error('  ✗ 基线文件不存在：' + basePath);
        failures.push('基线文件不存在');
      } else {
        const baseline = JSON.parse(await fsp.readFile(basePath, 'utf8'));
        const shots = await captureDesktop(browser, origin);
        for (const key of Object.keys(baseline)) {
          const expected = Buffer.from(baseline[key], 'base64');
          const actual = shots[key];
          if (!actual) { check('  ' + key, false, '缺少截图'); continue; }
          check('  ' + key, Buffer.compare(expected, actual) === 0,
            '像素不一致（基线 ' + expected.length + 'B / 实际 ' + actual.length + 'B）');
        }
      }
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }

  console.log('');
  if (failures.length) {
    console.log('失败详情：');
    failures.forEach(f => console.log(' - ' + f));
  }
  console.log(passed + ' passed / ' + failures.length + ' failed');
  return failures.length === 0 ? 0 : 1;
}

process.exit(await main());