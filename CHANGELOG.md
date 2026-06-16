# ColorPhoto NAS Edition 更新日志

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