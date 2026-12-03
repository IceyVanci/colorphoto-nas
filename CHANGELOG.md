# ColorPhoto NAS Edition 更新日志

## v1.1.0 (2026-12-04)

### 🎉 移动端双 UI（本次重点）

- 新增**独立的移动端界面**：顶栏操作条（导入/导出/关闭/关于）+ 全宽预览区 + 底部色块排序条 + 三档吸附抽屉（88px / 42dvh / 78dvh）
- 新增 **UI 模式路由**：结果写入 `<html data-ui="desktop|mobile">`
  - 判定顺序：URL 参数 `?ui=` → 本地记忆 → 能力检测（`pointer: coarse` + `maxTouchPoints`）→ UA/UA-CH 兜底 → **默认桌面**
  - 不用 UA 作主判据：iPadOS 默认发送桌面 UA、安卓「请求桌面版网站」、Surface 纯触控都会被误判
- **桌面端零变化**：`index.css` 一字未改，移动端样式全部隔离在 `mobile.css`（每条规则以 `html[data-ui="mobile"]` 为前缀），桌面像素级回归通过（截图 SHA256 相同）
- 鼠标用户即使把窗口缩到 800px，看到的仍是原有桌面布局

### 🎯 移动端交互

- **色块尺寸改为「图片短边占比」**（默认 15%，滑块 8%–40%），解决同一 `150px` 色块在 1200 宽图上是 46px、在 4000 宽手机照片上只有 14px 的问题
- **命中容差 22px**：此前手指必须精确落在色块矩形内才能拖动，手机上色块仅 11–14px 时完全不可用
- 拖动高亮反馈（描边变蓝加粗）、边缘模式触摸提示（此前静默无反应）
- 拖动使用 `requestAnimationFrame` 合并绘制
- 抽屉三档吸附 + 把手拖拽 + 遮罩收起；任何档位都保证预览区 ≥150px

### 🎨 颜色表修复

- 匹配度量从 RGB 欧氏距离改为 **CIE Lab ΔE76**：平均误差 13.7 → 10.2，p95 29.4 → 18.4，最差 52.2 → 29.0
  - 典型修正：`#3333FF` RoyalBlue → 中蓝、`#00BB66` DarkCyan → 纯绿、`#2222AA` UltramarineBlue → 深蓝
- 删除 3 条重复 hex（Aqua / Magenta / 重复的 SalmonPink），342 条全部可达
- 新增条目级 Lab 惰性缓存与名称缓存

### 📝 长颜色名排版

- 新增统一排版逻辑：驼峰拆词 → 贪心换行 → 缩字号 → 省略号，**三种显示模式共用**
- 此前仅方格模式有换行逻辑且 11% 的名字仍会超宽；纵向/边缘模式完全没有处理
- 修复「按实测墨迹收紧字号」，解决 `middle` 基线与字体下降部不对称导致的溢出

### 🐛 其他修复

- 色块数量 3↔5 可逆（此前切到 3 个后无法回到 5 个）
- 「按提取顺序」排序可恢复（此前一经排序就永久丢失原始顺序）
- 单张导入不再清空已有的多图队列
- 相邻图片预加载真实生效（此前只置标记，Image 对象被 GC）
- 快速切换队列图片的竞态保护
- 色块可被拖出画布且无法找回 → 加入边界钳制
- 竖拍 JPG 导出后被二次旋转 → 嵌入 EXIF 时把 Orientation 归零
- 超大图 canvas 面积超限（iOS 导出空白）→ 限制 1600 万像素并等比缩放
- **颜色名称与色号显示解耦**（此前关闭「色号显示」会连带隐藏「颜色名称」）
- 提取数量固定为 5，避免「先切 3 色再导入新图」导致母集合缩水

### 🧪 测试

- 新增 `tests/`（不参与构建与部署）：
  - 纯 Node 单测 41 项：颜色表 10 项、UI 路由 19 项、移动端交互 12 项
  - 浏览器冒烟 16 项（导入/提取/模式/队列/导出/EXIF/名称渲染）
  - 桌面像素基线工具（HEAD vs 工作树逐字节比对）
  - 移动端布局断言（4 视口 × 抽屉三档）

### 📦 镜像

- 镜像名规范化：`colorphoto-nas-colorphoto` → **`colorphoto-nas`**（修复历史拼写）
- `docker-compose.yml` 显式声明 `image: colorphoto-nas:1.1.0`

---

## v1.09-nas (2026-06-17)

### 🎉 NAS/Docker 移植版本首次发布

从 [ColorPhoto](https://github.com/IceyVanci/colorphoto) v1.09 Electron 桌面应用移植为纯前端 Web 应用，通过 Docker 容器化部署在 NAS 上。

### ✨ 架构变更

#### Electron → Docker/Nginx
- 移除 Electron 28.0 桌面框架依赖
- 采用零构建方案：原生 HTML/CSS/JS + Nginx 静态服务器
- Docker 使用 `nginx:alpine` 镜像，构建产物仅含前端静态文件
- `docker-compose.yml` 定义服务、端口映射（80:80）、自动重启策略

#### 浏览器 API 替代 Electron API
- 文件选择：`<input type="file">` 替代 `electronAPI.openFileDialog()`
- 文件保存：`<a download>` 替代 `electronAPI.saveFile()`
- EXIF 读取：`exifHandler.extractFromDataUrl()` 替代 `electronAPI.getExif()`（Node.js fs）
- 外部链接：`window.open(url, '_blank')` 替代 `electronAPI.openExternal()`
- 图片加载：`URL.createObjectURL()` / DataURL 替代 `file://` 协议

#### 资源本地化
- piexif.js 已为本地文件，无需 CDN
- MiSans-Medium.ttf 已为本地文件
- 所有资源均本地加载，无需外网访问

### 📱 移动端支持（新增）

#### 响应式布局
- 添加 `@media (max-width: 768px)` 查询：控制面板改为下方布局
- 添加 `@media (max-width: 480px)` 查询：小屏手机适配
- 使用 `100dvh` 替代 `100vh` 解决移动端视口高度问题

#### 触摸事件
- `imageProcessor.js`：Canvas 色块触摸拖拽（touchstart/touchmove/touchend/touchcancel）
- `DropZone.js`：触摸点击触发文件选择
- `ImagePreview.js`：侧边栏色块触摸拖拽交换顺序
- 使用 `{ passive: false }` + `e.preventDefault()` 防止触摸时页面滚动

### 🐛 Bug 修复

#### P0 功能阻断
- **`file.path` 不可用**：浏览器 File 对象无 `path` 属性，统一改为 `file.name`
- **`appState.originalFilePath`**：改为 `appState.originalFileName`，更新所有引用
- **EXIF 缓存键**：从文件路径改为文件名

#### P1 兼容性
- **关于弹窗描述**：移除"基于 Electron"表述，更新为 Web 版本描述
- **资源路径**：`../assets/piexif.js` → `assets/piexif.js`，`../assets/MiSans-Medium.ttf` → `assets/MiSans-Medium.ttf`

### 📁 新增文件

| 文件 | 说明 |
|------|------|
| `docker/Dockerfile` | 基于 nginx:alpine 的 Docker 镜像定义 |
| `docker/nginx.conf` | Nginx 配置（gzip、CORS、SPA fallback、字体缓存） |
| `docker-compose.yml` | Docker Compose 服务定义 |
| `.dockerignore` | Docker 构建排除规则 |
| `README.md` | 项目说明文档 |
| `CHANGELOG.md` | 更新日志（本文档） |
| `docs/function_analysis.md` | 函数分析文档 |
| `docs/migration-guide.md` | Electron → Docker 移植指南 |
| `docs/release-guide.md` | GitHub Release 发布说明 |
| `colorphoto-web-nas.tar` | 预编译 Docker 镜像（~30MB） |

### 📁 修改文件

| 文件 | 变更说明 |
|------|---------|
| `src/renderer/js/renderer.js` | 移除 5 处 Electron API 调用，替换为浏览器原生 API，`appState.originalFilePath` → `appState.originalFileName` |
| `src/renderer/js/imageProcessor.js` | `setupDragEvents()` 添加触摸事件支持（4 个事件） |
| `src/renderer/js/components/DropZone.js` | `init()` 添加 `touchend` 事件 |
| `src/renderer/js/components/ImagePreview.js` | `renderColorBlocks()` 添加触摸拖拽支持（3 个事件） |
| `src/renderer/index.css` | 添加 `@media` 响应式布局（768px/480px） |
| `src/renderer/index.html` | 修复资源路径，更新关于弹窗描述 |

### 📁 移除文件

| 文件 | 原因 |
|------|------|
| `src/main/main.js` | Electron 主进程，不需要 |
| `src/preload/preload.js` | Electron 预加载脚本，不需要 |
| `package.json` | Electron 包配置，不需要 |
| `electron-builder.json` | Electron 打包配置，不需要 |

### 🔧 依赖变更

| 依赖 | 变更 | 说明 |
|------|------|------|
| Electron 28.0 | 移除 | 桌面框架不再需要 |
| electron-builder | 移除 | 打包工具不再需要 |
| piexifjs | 保留 | EXIF 处理，本地加载（assets/piexif.js） |
| MiSans-Medium.ttf | 保留 | 字体，本地加载（assets/） |

### 📦 Docker 镜像

- **基础镜像**：`nginx:alpine`（约 40MB）
- **镜像大小**：~30MB
- **镜像内容**：仅包含 `src/renderer/` 前端静态文件 + Nginx 配置
- **排除内容**：`node_modules`、`docs`、`*.md`、`.git`
- **服务端口**：80（容器内部）
- **重启策略**：`unless-stopped`

---

## 原始项目版本历史

### v1.09 (2026-06-15) - 原始 Electron 版本

- 支持 3 种显示模式：纵向色块、边缘色块、方格色块
- K-means 聚类算法提取主要颜色（3/5 个）
- X11 颜色名称显示（中文/英文，350+ 种）
- EXIF 信息保留（仅 JPG）
- 多文件队列支持
- MiSans 字体支持
- piexifjs EXIF 处理