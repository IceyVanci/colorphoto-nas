# ColorPhoto 冒烟测试（tests/）

纯前端零构建项目的**端到端冒烟测试**：用 `node:http` 起一个静态服务器托管 `src/renderer/`，
再用 `playwright-core` 驱动**本机已安装的 Chrome / Edge**（不下载 Playwright 自带的浏览器），
按固定顺序跑 16 组检查并输出 `N passed / M failed`。
另有纯 Node 的颜色表单测 `color-table.mjs`（见 2.1、不依赖浏览器）。

> **这是仓库里唯一需要 `node_modules` 的目录。**
> 它不参与 Docker 构建，也不参与线上部署：`.dockerignore` 已忽略 `tests` 与 `.npm-cache`，
> 部署产物仍然只有 `src/renderer/`（由 nginx 直接托管）。

---

## 1. 安装依赖

依赖只有一个 devDependency：`playwright-core`（约 3 MB，安装时**不会**下载浏览器）。

如果 npm 默认缓存目录不可写（常见于受限沙箱 / 受管环境），把缓存放到仓库内：

```powershell
# Windows PowerShell
cd F:\colorphoto-nas\tests
$env:npm_config_cache='F:\colorphoto-nas\.npm-cache'
npm install --no-audit --no-fund
```

```bash
# macOS / Linux
cd colorphoto-nas/tests
npm_config_cache=../.npm-cache npm install --no-audit --no-fund
```

`.npm-cache/` 与 `tests/.artifacts/` 已在 `.gitignore` 中忽略，`tests` 与 `.npm-cache` 在
`.dockerignore` 中忽略，不会被提交或打进镜像。

## 2. 运行

```bash
cd tests
npm run smoke        # 等价于 node smoke.mjs
```

- 通过时退出码为 `0`，任意一项失败退出码为 `1`，并在末尾打印失败详情。
- 失败时会自动把当前页面截图写到 `tests/.artifacts/failure.png`（目录自动创建）。
- 静态服务器监听 `127.0.0.1` 的随机端口（`listen(0)`），不会占用固定端口。

## 2.1 颜色表与命名逻辑单测（不用浏览器）

`color-table.mjs` 是纯 Node 单测，秒级完成，不依赖浏览器：

```bash
cd tests
npm run test:colors      # 等价于 node color-table.mjs
```

它覆盖 10 组断言：

| # | 断言 | 说明 |
|---|------|------|
| 1 | 条目数与唯一性 | 342 条、hex 无重复（历史上 Aqua/Cyan、Fuchsia/Magenta、SalmonPink×2 三组重复导致条目不可达） |
| 2 | hex ↔ r/g/b 自洽 | 防止人工编辑数据时字段与 hex 不同步 |
| 3 | 每条自匹配可达 | `findClosestColor(条目自己的 hex)` 必须返回它自己 |
| 4 | 命名快照 | 18 个代表色的中/英名固定，改动度量或数据时会立刻发现漂移 |
| 5 | ΔE76 回归 | 17 级全域采样，平均 ΔE ≤ 12、单点最大 ≤ 33（Lab 度量基线 10.2 / 29.0；此前 RGB 度量为 13.5 / 52.2） |
| 6 | 驼峰拆词 | `LightGoldenrodYellow` → `Light\|Goldenrod\|Yellow` |
| 7 | 英文色名排版 | 330 个唯一英文名在 300px 色块预算下全部不超宽、行数 ≤ 3 |
| 8 | 中文色名排版 | 同上，中文名同样不超宽 |
| 9 | 省略号兜底 | 极窄容器下降级为单行 + `…` 且仍不超宽 |
| 10 | 名称缓存 | 重复查询结果一致；非法输入返回空串 |

> 修改 `x11Colors.js` 的条目数或预期命名时，需要同步更新 `EXPECTED_ENTRY_COUNT` 与 `NAME_SNAPSHOT`。

## 2.2 双 UI（桌面 / 移动）测试

项目现在有**两套 UI**：桌面端保持原有布局，移动端是独立的一套（顶栏 + 预览 + 排序条 + 底部抽屉）。
判定结果写在 `<html data-ui="desktop|mobile">`，`mobile.css` 的全部规则都以 `html[data-ui="mobile"]` 为前缀，
**桌面端在 CSS 层物理上不可能被影响**。

三个脚本：

| 脚本 | 类型 | 覆盖 |
|---|---|---|
| `ui-mode.unit.mjs` | 纯 Node，无需浏览器 | 19 项路由判定矩阵：桌面默认、触摸设备、iPadOS 伪装桌面 UA、UA-CH、URL 强制、本地记忆、运行时 `set()/clear()`、异常环境兜底 |
| `mobile-interaction.unit.mjs` | 纯 Node，无需浏览器 | 12 项：色块比例换算（跨分辨率屏幕观感一致）、命中容差（桌面 0 / 移动 22px 及其边界与显示比例换算） |
| `ui-routing.mjs --mobile` | 需浏览器 | 4 个移动视口（390×844 / 360×640 / 768×1024 / 812×375）的布局断言：无溢出、顶栏固定且按钮同一行、排序条与抽屉贴合、`full` 档预览区 ≥150px、色块按短边 15% 换算、无 JS 错误 |

```bash
npm run test:ui          # 路由判定单测
npm run test:mobile      # 交互逻辑单测
npm run test:mobile-ui   # 移动端布局断言（需要浏览器）
```

**桌面端回归**：`npm run baseline:desktop` 生成基线，`npm run baseline:check` 与基线逐字节比对。
基线取自 `git HEAD` 版本，用于证明"新增移动端代码不改变桌面渲染"。

> 移动端的关键设计：色块尺寸用**图片短边占比**（默认 15%）而非绝对像素，
> 因此 1200×900 与 4000×3000 的图片在同一屏幕上色块大小一致；
> 命中判定在移动端外扩 22 CSS 像素，桌面端保持精确命中。

## 3. 指定浏览器（CHROME_PATH）

脚本按下面的顺序寻找可执行文件，找到第一个存在的就用：

1. 环境变量 `CHROME_PATH`
2. Windows：`C:\Program Files\Google\Chrome\Application\chrome.exe`、`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`
3. macOS：`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`
4. Linux：`/usr/bin/google-chrome`、`/usr/bin/chromium`
5. 都没有 → 打印提示后以退出码 `1` 结束

指定自定义路径：

```powershell
$env:CHROME_PATH='D:\Chrome\chrome.exe'; node smoke.mjs
```

```bash
CHROME_PATH=/opt/google/chrome/chrome node smoke.mjs
```

如果本机没有 Chrome/Edge，也可以 `npx playwright install chromium`，再让 `CHROME_PATH` 指向它。

## 4. 覆盖的检查项

| # | 检查项 | 断言要点 |
|---|--------|----------|
| 1 | 导入与提取 | 拖入 1 张图后 `imageQueue.length === 1`、`allExtractedColors.length === 5`、`extractedColors.length === 5`、`#colorList .color-item` 数量为 5、`#exportBtn` 变为可用 |
| 2 | P0-3 色块数量可逆 | 点「3个」→ `imageProcessor.colors.length === 3`；点回「5个」→ `=== 5`（修复前会停在 3） |
| 3 | P1-4 排序可逆 | 选「按色相」→ hue 非递减；选回「按提取顺序」→ hex 序列等于 `allExtractedColors.slice(0,5)`（修复前无法还原） |
| 4 | P0-1 边缘方向 | 边缘模式下点「上/左/右」，block0 的 `y/x`、`width` 随方向变化；四个方向至少 3 组不同坐标（修复前按钮无效） |
| 5 | P0-2 边缘尺寸 | 保持 edge+right 把滑块设为 400 → block0.width === 400；切到 top → block0.height === 400（修复前尺寸不生效） |
| 6 | P1-6 方格位置保持 | 方格模式滑块 300 后切排序：整组中心点漂移 ≤1px，block0.x 不被打回默认值 10，且 `imageProcessor.colors.length === 4`（方格固定渲染 4 色，数量对不上会把位置重置；修复前会弹回左上角） |
| 7 | P2-9 单次重绘 | 包一层 `imageProcessor.render` 计数；改一次滑块只允许触发 1 次 render（修复前 2 次） |
| 8 | P1-7 拖拽钳制 | 用真实鼠标把色块拖向 (2,2)，所有色块仍满足 `x/y ≥ -1` 且不超出画布（修复前可把色块拖出画布） |
| 9 | P1-5 队列不清空 | 再拖入第二张 → `imageQueue.length === 2` 且 `#queuePanel` 显示为 flex；再点导入按钮选 1 张 → `=== 3`（修复前会被重置为 1） |
| 10 | P2-10 相邻预加载 | `imageQueue[1].preloadedImage instanceof HTMLImageElement`（修复前只置布尔标记，Image 会被回收） |
| 11 | 母集合恒为 5 | 先切 3 色再导入新图：`allExtractedColors.length === 5`、`colorExtractor.colorCount === 5`、画布仍是 3 色；再切回 5 个必须恢复 5 色（修复前母集合会缩成 3 个，切回 5 个永久缺色） |
| 12 | 导出 + P1-8 EXIF 方向 | 页面内用 piexif 造 Orientation=6 的图并导入，导出下载的文件名以 `_colored.jpg` 结尾、字节以 `FF D8` 开头、APP1/IFD0 的 tag 274 必须等于 **1**（修复前是 6） |
| 13 | 无 JS 错误 | 全程 `pageerror` 与 `console.error` 为空（忽略 favicon 与 `Failed to load resource` 噪音） |
| 14 | 名称与色号是独立开关 | 开启「名称显示」并保持「色号显示」→ 画布上同时绘制 hex 与名称；只关「色号显示」→ 名称仍然全部绘制（5 个），且不再出现 `#RRGGBB` 文本（修复前名称会跟着色号一起消失） |
| 15 | 名称不越出所属色块 | 4 种模式变体（vertical / edge-top / edge-right / grid）× 3 档色块（150 / 300 / 600px）× 2 张图（1200×900、400×300）共 24 组：方格与边缘模式的名称包围盒必须落在所属色块内；纵向模式名称不得超出画布左右、相邻色块的名称不得互相重叠；色块完整在画布内时名称必须完整在画布内（色块本身出画布时允许不绘制名称，例如 400×300 配 600px 色块） |
| 16 | 超长英文名不溢出 | 把 `getColorName` 覆盖成 `LightGoldenrodYellow` / `LuminousBrightOrange` 后，在 2 张图 × 4 种模式变体 × 3 档尺寸 = 48 组下复用第 15 项的包围盒规则：放不下时允许不绘制（如小图边缘模式），一旦绘制就必须落在所属色块内 |

其中第 2–12 项覆盖回归清单里的 10 组缺陷（P0-1、P0-2、P0-3、P1-4、P1-5、P1-6、P1-7、P1-8、P2-9、P2-10），
另含 2 条耦合回归：方格模式固定 4 色（第 6 项内的断言）与母集合恒为 5（第 11 项）。

第 14–16 项是颜色名称的排版断言：第 14 项锁定「色号开关」与「名称开关」互相独立；第 15/16 项在页面内拦截
`CanvasRenderingContext2D` 的 `fillText` / `strokeText`，用 `measureText` 的 `actualBoundingBox*` 配合
`textAlign` / `textBaseline` / `getTransform()` 还原真实墨迹包围盒（含边缘模式 -90° 旋转），
再校验名称不越出所属色块 / 画布、相邻名称不重叠、超长英文名不溢出。

## 5. 实现细节与注意事项

- 页面里的全局状态是顶级 `const appState` / `let imageProcessor` 这类**词法全局**，不是 `window` 属性；
  所以在 `page.evaluate` / `waitForFunction` 里必须直接用裸标识符（`appState.colorCount`），
  写成 `window.appState` 会拿到 `undefined`。
- 测试图在页面内用 canvas 现场生成（1200×900、5 条等宽横向色带），不依赖仓库里的二进制素材。
- 新图片加载完成的判定用 `imagePreview.loadImage` 计数钩子 + `imageProcessor.originalImage === imagePreview.image`，
  避免读到上一张图的残留状态。
- 端到端全部在真实浏览器里跑，不 mock DOM / canvas / EXIF。
- 名称排版断言（14–16）用「墨迹包围盒」而不是「行框」判定：`measureText` 的 `actualBoundingBox*` 相对对齐点，
  必须先把记录到的 `textAlign` / `textBaseline` 还原到测量上下文，再按 `getTransform()` 映射回画布坐标；
  与像素级扫描对照误差 ≤2px。
- 若在受限沙箱中运行，Chromium 可能因无法创建命名管道（Mojo IPC）而启动失败并报 `EPERM`，
  脚本会打印提示；请在本机普通终端里运行。

## 6. 常见问题

| 现象 | 处理 |
|------|------|
| `spawn EPERM` / `启动浏览器失败` | 当前终端是受限沙箱，改到普通终端运行 |
| `无法加载 playwright-core` | 在 `tests/` 下先 `npm install --no-audit --no-fund` |
| `没有找到可用的 Chrome / Edge` | 安装 Chrome，或设置 `CHROME_PATH` |
| 某项失败 | 看末尾「失败详情」；页面截图在 `tests/.artifacts/failure.png` |
