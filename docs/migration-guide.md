# ColorPhoto — Electron → Docker 移植指南

> 本文档详细说明 ColorPhoto 项目从 Electron 桌面应用移植为纯前端 Web 应用的完整过程。
> 原始项目：[ColorPhoto](https://github.com/IceyVanci/colorphoto)（Electron 28 桌面应用）
> 移植后项目：ColorPhoto-nas（Nginx + Docker）

---

## 📋 概述

### 移植目标

将 ColorPhoto 从 Electron 桌面应用迁移为：
- **纯前端 Web 应用**：移除 Electron 框架依赖，使用浏览器原生 API 替代
- **Docker 容器化**：使用 Nginx 静态服务器托管前端文件
- **NAS 部署**：局域网内设备（PC、手机、平板）通过浏览器访问

### 移植难度评估

- **低难度**：ColorPhoto 的核心功能（K-means 颜色提取、Canvas 色块渲染、EXIF 处理）完全运行在浏览器端
- Electron 主进程仅提供 4 个辅助功能：文件选择、文件保存、EXIF 读取、外部链接打开
- EXIF 处理已有浏览器端实现（piexif.js），无需 Node.js 后端

---

## 🔄 移植流程

### 第一阶段：分析与规划

#### 1.1 分析原始项目结构

```
colorphoto/
├── src/
│   ├── main/main.js          # Electron 主进程 → 不移植
│   ├── preload/preload.js    # Electron 预加载脚本 → 不移植
│   ├── renderer/             # 前端代码 → 直接复用
│   │   ├── index.html
│   │   ├── index.css
│   │   ├── js/
│   │   │   ├── renderer.js       # 需修改（5 处 Electron API）
│   │   │   ├── colorExtractor.js  # 直接复用
│   │   │   ├── imageProcessor.js  # 需修改（添加触摸事件）
│   │   │   ├── exifHandler.js     # 直接复用
│   │   │   ├── x11Colors.js       # 直接复用
│   │   │   └── components/        # 需修改（触摸事件）
│   │   └── assets/               # 直接复用
├── node_modules/             # 不移植
├── package.json              # 不移植
└── electron-builder.json     # 不移植
```

#### 1.2 识别 Electron API 使用点

| Electron API | 文件 | 用途 | 浏览器替代方案 |
|-------------|------|------|---------------|
| `window.electronAPI.openFileDialog()` | renderer.js | 文件选择对话框 | `<input type="file">` |
| `window.electronAPI.getExif(path)` | renderer.js | Node.js fs 读取 EXIF | `exifHandler.extractFromDataUrl(dataUrl)` |
| `window.electronAPI.saveFile(data, defaultPath)` | renderer.js | 文件保存对话框 | `<a download>` |
| `window.electronAPI.openExternal(url)` | renderer.js | 打开外部链接 | `window.open(url, '_blank')` |
| `file.path`（Electron File 对象特有） | renderer.js | 文件路径 | `file.name`（浏览器标准） |

---

### 第二阶段：代码移植

#### 2.1 复制前端文件

```powershell
# 创建工作目录
mkdir colorphoto-nas
cd colorphoto-nas

# 复制前端静态文件（排除 Electron 主进程）
xcopy /E /I ..\colorphoto\src\renderer src\renderer

# 复制资源文件
Copy-Item ..\colorphoto\src\assets\piexif.js src\renderer\assets\
Copy-Item ..\colorphoto\src\assets\MiSans-Medium.ttf src\renderer\assets\
```

**注意**：只复制 `src/renderer/` 目录，不复制 `src/main/`（Electron 主进程）和 `src/preload/`。

#### 2.2 替换文件选择功能

**原始代码（Electron）：**
```javascript
// renderer.js - handleImport()
const result = await window.electronAPI.openFileDialog();
if (result && Array.isArray(result) && result.length > 0) {
  const files = result.map(item => ({
    path: item.path,
    dataUrl: item.data
  }));
  addFilesToQueue(files);
}
```

**移植后（浏览器）：**
```javascript
// renderer.js - handleImport()
const input = document.createElement('input');
input.type = 'file';
input.accept = 'image/jpeg,image/png';
input.multiple = true;

input.onchange = (e) => {
  const files = Array.from(e.target.files).filter(f => 
    f.type === 'image/jpeg' || f.type === 'image/jpg' || f.type === 'image/png'
  );
  
  // 使用 FileReader 读取为 dataUrl
  files.forEach((file, index) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      loadedFiles[index] = { name: file.name, dataUrl: event.target.result };
      // ...
    };
    reader.readAsDataURL(file);
  });
};

input.click();
```

#### 2.3 替换 EXIF 读取功能

**原始代码（Electron）：**
```javascript
// 通过 Node.js fs 读取文件，然后用 piexif 解析
const exifData = await window.electronAPI.getExif(path);
```

**移植后（浏览器）：**
```javascript
// 直接使用已有的 ExifHandler 浏览器端方法
const exifData = await exifHandler.extractFromDataUrl(dataUrl);
```

**关键点**：`exifHandler.extractFromDataUrl()` 方法已是纯浏览器端实现，使用 `piexif.load(dataUrl)` 直接从 DataUrl 提取 EXIF，无需 Node.js 文件系统。

#### 2.4 替换文件保存功能

**原始代码（Electron）：**
```javascript
const result = await window.electronAPI.saveFile(exportData, defaultName);
if (result.success) {
  alert('图片导出成功！\n保存位置: ' + result.path);
}
```

**移植后（浏览器）：**
```javascript
function saveFileBrowser(dataUrl, filename) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

saveFileBrowser(exportData, defaultName);
```

#### 2.5 替换外部链接功能

**原始代码（Electron）：**
```javascript
await window.electronAPI.openExternal(href);
```

**移植后（浏览器）：**
```javascript
window.open(href, '_blank');
```

#### 2.6 修复文件路径引用

**原始代码（Electron）：**
```javascript
// Electron 的 File 对象有 path 属性
appState.originalFilePath = file.path;
// 缓存键使用文件路径
exifCache.get(item.path);
```

**移植后（浏览器）：**
```javascript
// 浏览器的 File 对象没有 path 属性，使用 name
appState.originalFileName = file.name;
// 缓存键使用文件名
exifCache.get(item.name);
```

**影响范围**：
- `appState.originalFilePath` → `appState.originalFileName`（多处引用）
- `file.path || file.name` → `file.name`（DropZone、addFilesToQueue）
- `exifCache` 缓存键从路径改为文件名
- 文件名提取逻辑简化（无需 `split(/[/\\]/)` 分割路径）

---

### 第三阶段：移动端兼容性

#### 3.1 Canvas 触摸事件（imageProcessor.js）

**问题**：`setupDragEvents()` 仅监听 `mousedown`/`mousemove`/`mouseup`，移动端无法拖拽色块。

**解决方案**：添加 `touchstart`/`touchmove`/`touchend`/`touchcancel` 事件监听。

```javascript
// 使用 e.touches[0] 获取触摸坐标
const getTouchCanvasCoords = (e) => {
  const touch = e.touches[0] || e.changedTouches[0];
  const rect = this.canvas.getBoundingClientRect();
  const scaleX = this.canvas.width / rect.width;
  const scaleY = this.canvas.height / rect.height;
  return {
    x: (touch.clientX - rect.left) * scaleX,
    y: (touch.clientY - rect.top) * scaleY
  };
};

// 需要 { passive: false } 并调用 e.preventDefault() 防止页面滚动
this.canvas.addEventListener('touchstart', (e) => {
  // ...
  e.preventDefault();
}, { passive: false });
```

#### 3.2 DropZone 触摸事件（DropZone.js）

**问题**：移动端 `click` 事件可能不稳定。

**解决方案**：添加 `touchend` 事件触发文件选择。

```javascript
this.element.addEventListener('touchend', (e) => {
  e.preventDefault();
  if (this.fileInput) {
    this.fileInput.click();
  }
});
```

#### 3.3 侧边栏色块触摸拖拽（ImagePreview.js）

**问题**：HTML5 Drag and Drop API 在移动端不可靠。

**解决方案**：使用 `touchstart`/`touchend` + `document.elementFromPoint()` 实现触摸拖拽。

```javascript
block.addEventListener('touchstart', (e) => {
  this.draggedIndex = parseInt(block.dataset.index);
});

block.addEventListener('touchend', (e) => {
  const touch = e.changedTouches[0];
  const targetEl = document.elementFromPoint(touch.clientX, touch.clientY);
  const targetBlock = targetEl.closest('.color-block');
  if (targetBlock) {
    const targetIndex = parseInt(targetBlock.dataset.index);
    if (this.draggedIndex !== targetIndex) {
      this.swapColors(this.draggedIndex, targetIndex);
    }
  }
  this.draggedIndex = null;
});
```

#### 3.4 CSS 响应式布局（index.css）

添加 `@media` 查询，移动端控制面板改为下方布局：

```css
@media (max-width: 768px) {
  .app-container {
    flex-direction: column;  /* 垂直布局 */
  }
  .control-panel {
    width: 100%;
    max-height: 45vh;  /* 控制面板占下方 45% */
  }
}

@media (max-width: 480px) {
  .edge-buttons {
    grid-template-columns: repeat(2, 1fr);  /* 小屏改为 2 列 */
  }
}
```

---

### 第四阶段：Docker 部署

#### 4.1 创建 Dockerfile

```dockerfile
FROM nginx:alpine
COPY src/renderer/ /usr/share/nginx/html/
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
```

#### 4.2 创建 Nginx 配置

```nginx
server {
    listen 80;
    server_name _;
    root /usr/share/nginx/html;
    index index.html;

    # gzip 压缩
    gzip on;
    gzip_types text/css application/javascript image/svg+xml application/json;

    # 字体文件 CORS 头
    location ~* \.(ttf|woff2?|eot|otf)$ {
        add_header Access-Control-Allow-Origin "*";
        add_header Cache-Control "public, max-age=31536000, immutable";
    }

    # SPA fallback
    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

#### 4.3 创建 docker-compose.yml

```yaml
services:
  colorphoto:
    build:
      context: .
      dockerfile: docker/Dockerfile
    container_name: colorphoto-web
    ports:
      - "80:80"  # 左侧可自定义
    restart: unless-stopped
```

#### 4.4 打包镜像

```bash
# 构建并启动
docker compose up --build -d

# 导出镜像为 .tar 文件（方便复制到 NAS）
docker save -o colorphoto-web-nas.tar colorphoto-nas-colorphoto:latest

# 在 NAS 上导入
docker load -i colorphoto-web-nas.tar
docker run -d -p 80:80 --name colorphoto-web --restart unless-stopped colorphoto-nas-colorphoto:latest
```

---

## 📁 文件变更清单

### 新增文件

| 文件 | 说明 |
|------|------|
| `docker/Dockerfile` | 基于 nginx:alpine 的镜像定义 |
| `docker/nginx.conf` | Nginx 配置（gzip、CORS、SPA fallback） |
| `docker-compose.yml` | Docker Compose 服务定义 |
| `.dockerignore` | Docker 构建排除规则 |
| `README.md` | 项目说明文档 |
| `docs/function_analysis.md` | 函数分析文档 |
| `docs/migration-guide.md` | 本文档 |
| `colorphoto-web-nas.tar` | 预编译 Docker 镜像（~30MB） |

### 修改文件

| 文件 | 变更说明 |
|------|---------|
| `src/renderer/js/renderer.js` | 移除 5 处 Electron API 调用，替换为浏览器原生 API |
| `src/renderer/js/imageProcessor.js` | `setupDragEvents()` 添加触摸事件支持 |
| `src/renderer/js/components/DropZone.js` | `init()` 添加触摸事件支持 |
| `src/renderer/js/components/ImagePreview.js` | `renderColorBlocks()` 添加触摸拖拽支持 |
| `src/renderer/index.css` | 添加 `@media` 响应式布局（768px/480px） |
| `src/renderer/index.html` | 修复资源路径，更新关于弹窗描述 |

### 未修改文件

| 文件 | 原因 |
|------|------|
| `src/renderer/js/colorExtractor.js` | 纯前端 K-means 算法，无需修改 |
| `src/renderer/js/exifHandler.js` | 已是浏览器端实现（piexifjs），无需修改 |
| `src/renderer/js/x11Colors.js` | 纯数据文件，无需修改 |
| `src/renderer/js/components/ControlPanel.js` | UI 交互逻辑，无需修改 |

### 移除文件

| 文件 | 原因 |
|------|------|
| `src/main/main.js` | Electron 主进程，不需要 |
| `src/preload/preload.js` | Electron 预加载脚本，不需要 |
| `package.json` | Electron 包配置，不需要 |
| `electron-builder.json` | Electron 打包配置，不需要 |

---

## 🔧 关键技术决策

### 1. EXIF 读取方式

- **方案 A**：通过 Node.js fs 读取文件二进制 → 需要后端服务 ❌
- **方案 B**：使用 `exifHandler.extractFromDataUrl()` 从 DataUrl 直接提取 → 纯前端 ✅

选择方案 B，因为 `ExifHandler.extractFromDataUrl()` 已使用 `piexif.load(dataUrl)` 在浏览器端直接处理。

### 2. 文件路径处理

- Electron 的 `File` 对象有 `path` 属性（完整文件路径）
- 浏览器的 `File` 对象只有 `name` 属性（文件名）
- 所有使用 `file.path` 的地方改为 `file.name`
- `appState.originalFilePath` 改为 `appState.originalFileName`

### 3. 移动端兼容性

- CSS `@media` 查询控制布局（不影响 PC 端）
- 触摸事件是增量式添加，不替换鼠标事件
- 使用 `{ passive: false }` + `e.preventDefault()` 防止触摸时页面滚动

### 4. 端口配置

- 默认端口 80（HTTP 标准端口）
- 容器内端口固定 80，宿主机端口可自定义
- `docker-compose.yml` 中有注释说明

---

## 📊 移植统计

| 项目 | 数量 |
|------|------|
| 修改的 JS 文件 | 4 个 |
| 修改的 CSS 文件 | 1 个 |
| 修改的 HTML 文件 | 1 个 |
| 新增的配置文件 | 4 个 |
| 新增的文档文件 | 3 个 |
| 移除的 Electron API 调用 | 5 处 |
| 新增的触摸事件 | 8 个 |
| Docker 镜像大小 | ~30MB |

---

## ✅ 移植检查清单

### 代码层面

- [x] 搜索并移除所有 `window.electronAPI` 引用
- [x] 搜索并移除所有 `file://` 协议使用
- [x] 替换文件选择功能为 `<input type="file">`
- [x] 替换文件保存功能为 `<a download>`
- [x] 替换 EXIF 读取为 `exifHandler.extractFromDataUrl()`
- [x] 替换外部链接为 `window.open(url, '_blank')`
- [x] 将 `file.path` 改为 `file.name`
- [x] 将 `appState.originalFilePath` 改为 `appState.originalFileName`
- [x] 更新 EXIF 缓存键为文件名
- [x] 验证所有功能在浏览器中正常工作

### 移动端层面

- [x] Canvas 触摸拖拽（imageProcessor.js）
- [x] DropZone 触摸点击（DropZone.js）
- [x] 侧边栏色块触摸拖拽（ImagePreview.js）
- [x] CSS 响应式布局（index.css）
- [x] 关于弹窗描述更新（index.html）

### Docker 层面

- [x] 创建 `Dockerfile`（基于 nginx:alpine）
- [x] 创建 `nginx.conf`（gzip、CORS、缓存、SPA fallback）
- [x] 创建 `docker-compose.yml`（端口映射、重启策略）
- [x] 创建 `.dockerignore`（排除不必要的文件）
- [x] 构建并测试镜像
- [x] 打包为 `.tar` 文件
- [x] 验证局域网访问

### 文档层面

- [x] 更新 README.md（部署方式、使用说明）
- [x] 创建函数分析文档
- [x] 创建移植指南文档