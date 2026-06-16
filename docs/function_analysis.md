# ColorPhoto NAS Edition 函数分析文档

> 本文档基于 ColorPhoto NAS 版本（Docker/Web），反映从 Electron 移植后的实际代码状态。
> 原始项目：[ColorPhoto](https://github.com/IceyVanci/colorphoto)（Electron 桌面应用）

---

## 📊 快速总览

| 状态 | 数量 | 说明 |
|------|------|------|
| ✅ 设计/使用中 | 40+ | 按设计预期运行 |
| ⚠️ 未使用/预留 | 3 | 功能已废弃或预留，未被调用 |

---

## 📁 项目文件结构

```
src/renderer/
├── index.html           # 主页面
├── index.css            # 全局样式（含移动端响应式 @media）
├── js/
│   ├── renderer.js      # 主逻辑入口（浏览器模式）
│   ├── colorExtractor.js # K-means 颜色提取算法
│   ├── imageProcessor.js # Canvas 图片处理和色块渲染
│   ├── exifHandler.js    # EXIF 读取和嵌入（piexifjs）
│   ├── x11Colors.js      # X11 颜色数据库（350+ 种）
│   └── components/
│       ├── ControlPanel.js  # 控制面板组件
│       ├── DropZone.js      # 拖拽/点击导入区域
│       └── ImagePreview.js  # 图片预览和色块拖拽
└── assets/
    ├── piexif.js        # EXIF 处理库（浏览器端）
    └── MiSans-Medium.ttf # 小米 MiSans 字体
```

---

## 📋 模块职责表

### 核心模块

| 模块 | 文件 | 职责 | 说明 |
|------|------|------|------|
| **主入口** | `renderer.js` | 主逻辑入口、全局状态管理 | 纯浏览器模式，无 Electron 分支 |
| **颜色提取** | `colorExtractor.js` | K-means 聚类算法提取主要颜色 | 纯前端 Canvas ImageData |
| **图片处理** | `imageProcessor.js` | Canvas 色块渲染、拖拽交互 | 支持三种显示模式 |
| **EXIF 处理** | `exifHandler.js` | 读取和嵌入 EXIF 信息 | 使用 piexifjs 浏览器端 |
| **颜色数据库** | `x11Colors.js` | X11 颜色名称匹配 | 350+ 种颜色，中英文 |

### 组件模块

| 模块 | 文件 | 职责 | 说明 |
|------|------|------|------|
| **控制面板** | `ControlPanel.js` | UI 控件交互 | 模式切换、滑块、开关 |
| **拖拽区域** | `DropZone.js` | 文件导入 | 支持点击和拖拽，移动端触摸 |
| **图片预览** | `ImagePreview.js` | 图片显示和色块预览 | 侧边栏色块拖拽交换 |

---

## 📋 函数分析

### renderer.js — 主逻辑入口

| 函数名 | 状态 | 触发时机 | 说明 |
|--------|------|----------|------|
| `initComponents()` | ✅ | 页面加载 | 初始化所有组件实例 |
| `handleDropZoneFileSelect(fileOrFiles)` | ✅ | 拖拽/点击导入 | 处理文件选择，支持单文件和多文件 |
| `setupCallbacks()` | ✅ | 页面加载 | 设置控制面板回调函数 |
| `reExtractColors()` | ✅ | 手动触发 | 重新提取颜色 |
| `handleImport()` | ✅ | 点击导入按钮 | 创建 `<input type="file">` 触发文件选择 |
| `loadImage(result)` | ✅ | 导入图片后 | 加载图片、提取 EXIF、提取颜色 |
| `renderImage()` | ✅ | 设置变更时 | 重新渲染 Canvas |
| `saveFileBrowser(dataUrl, filename)` | ✅ | 导出时 | `<a download>` 触发浏览器下载 |
| `handleExport()` | ✅ | 点击导出按钮 | 导出图片（JPG/PNG），嵌入 EXIF |
| `addFilesToQueue(files)` | ✅ | 多文件导入 | 添加文件到队列 |
| `loadQueueImageFromQueue(index)` | ✅ | 切换队列图片 | 从队列加载图片 |
| `updateQueuePanel()` | ✅ | 队列变更 | 更新队列面板 UI |
| `resetToInitialState()` | ✅ | 关闭所有图片 | 重置到初始状态 |
| `handleClose()` | ✅ | 点击关闭按钮 | 从队列移除当前图片 |
| `preloadAdjacentImages(currentIndex)` | ✅ | 切换图片时 | 预加载相邻图片 |

### colorExtractor.js — K-means 颜色提取

| 函数名 | 状态 | 说明 |
|--------|------|------|
| `constructor(colorCount)` | ✅ | 初始化颜色数量（3 或 5） |
| `extract(imageData)` | ✅ | 从 ImageData 提取主要颜色 |
| `getPixelArray(imageData)` | ✅ | 将 ImageData 转换为像素数组，动态采样 |
| `kMeansClustering(pixels, k, maxIterations)` | ✅ | K-means 聚类算法（最大 20 次迭代） |
| `initializeCentroids(pixels, k)` | ✅ | K-means++ 初始化聚类中心 |
| `colorDistance(c1, c2)` | ✅ | 计算颜色欧氏距离 |
| `calculateCentroid(pixels)` | ✅ | 计算聚类中心 |
| `formatColors(centroids)` | ✅ | 格式化颜色输出（hex/rgb/brightness/hue/saturation） |
| `rgbToHex(r, g, b)` | ✅ | RGB 转 HEX |
| `getBrightness(rgb)` | ✅ | 计算亮度（加权平均） |
| `getHue(rgb)` | ✅ | 计算色相 |
| `getSaturation(rgb)` | ✅ | 计算饱和度 |
| `sortColors(colors, sortType)` | ✅ | 颜色排序（亮度/色相/饱和度/原始） |

### imageProcessor.js — 图片处理和色块渲染

| 函数名 | 状态 | 说明 |
|--------|------|------|
| `constructor()` | ✅ | 初始化状态（显示模式、色块位置等） |
| `initCanvas(canvas)` | ✅ | 初始化 Canvas 和拖拽事件 |
| `setImage(img)` | ✅ | 设置图片，重置色块位置 |
| `setColors(colors)` | ✅ | 设置颜色，保持用户自定义位置 |
| `setDisplayMode(mode)` | ✅ | 切换显示模式（vertical/edge/grid） |
| `setEdgePosition(position)` | ✅ | 设置边缘位置（top/bottom/left/right） |
| `setBlockSize(newSize)` | ✅ | 调整色块大小，保持中心不变 |
| `setShowLabel(show)` | ✅ | 色号显示开关 |
| `setShowColorName(show)` | ✅ | 颜色名称显示开关 |
| `setColorNameLanguage(lang)` | ✅ | 设置颜色名称语言（cn/en） |
| `fillRoundedRect(ctx, x, y, width, height, radius, options)` | ✅ | 绘制圆角矩形（可指定哪些角） |
| `initBlockPositions()` | ✅ | 初始化色块位置（按模式） |
| `updateEdgePositions()` | ✅ | 更新边缘模式色块位置 |
| `setupDragEvents()` | ✅ | 设置拖拽事件（鼠标 + 触摸） |
| `render()` | ✅ | 渲染图片和色块 |
| `renderBlocks()` | ✅ | 渲染色块（含色号、颜色名称） |
| `exportToDataUrl(format)` | ✅ | 导出为 DataURL（JPG/PNG） |
| `getImageSize()` | ✅ | 获取图片尺寸 |

### exifHandler.js — EXIF 处理

| 函数名 | 状态 | 说明 |
|--------|------|------|
| `constructor()` | ✅ | 初始化 |
| `extractFromDataUrl(dataUrl)` | ✅ | 从 DataUrl 提取 EXIF（piexifjs） |
| `embedExif(dataUrl, exifObj)` | ✅ | 将 EXIF 嵌入图片 DataUrl |
| `removeExif(dataUrl)` | ✅ | 移除 EXIF 信息 |
| `getExifData()` | ✅ | 获取已保存的 EXIF 数据 |
| `setExifData(exifObj)` | ✅ | 设置 EXIF 数据 |

### x11Colors.js — X11 颜色数据库

| 函数名 | 状态 | 说明 |
|--------|------|------|
| `X11_COLORS` | ✅ | 颜色数据库数组（350+ 种颜色） |
| `hexToRgb(hex)` | ✅ | HEX 转 RGB |
| `colorDistance(r1, g1, b1, r2, g2, b2)` | ✅ | 计算颜色欧氏距离 |
| `findClosestColor(hex)` | ✅ | 找到最接近的 X11 颜色 |
| `getColorName(hex, language)` | ✅ | 获取颜色名称（cn/en） |

### components/ControlPanel.js — 控制面板

| 函数名 | 状态 | 说明 |
|--------|------|------|
| `constructor()` | ✅ | 初始化所有 UI 控件 |
| `init()` | ✅ | 设置事件监听器 |
| `updateEdgePositionVisibility()` | ✅ | 更新边缘位置控件可见性 |
| `setColors(colors)` | ✅ | 设置颜色列表 |
| `renderColorList()` | ✅ | 渲染颜色列表 UI |
| `setExportEnabled(enabled)` | ✅ | 启用/禁用导出按钮 |
| `setCallback(name, callback)` | ✅ | 设置回调函数 |
| `getState()` | ✅ | 获取当前状态 |
| `setState(newState)` | ✅ | 设置状态 |

### components/DropZone.js — 拖拽区域

| 函数名 | 状态 | 说明 |
|--------|------|------|
| `constructor(elementId, options)` | ✅ | 初始化拖拽区域 |
| `init()` | ✅ | 设置事件监听（点击/拖拽/触摸） |
| `isValidImage(file)` | ✅ | 验证图片类型（JPG/PNG） |
| `show()` | ✅ | 显示拖拽区域 |
| `hide()` | ✅ | 隐藏拖拽区域 |

### components/ImagePreview.js — 图片预览

| 函数名 | 状态 | 说明 |
|--------|------|------|
| `constructor(canvasId, colorBlocksId)` | ✅ | 初始化预览 |
| `loadImage(src)` | ✅ | 加载图片到 Canvas |
| `setColors(colors)` | ✅ | 设置颜色 |
| `renderColorBlocks()` | ✅ | 渲染侧边栏色块（含触摸拖拽） |
| `swapColors(fromIndex, toIndex)` | ✅ | 交换颜色顺序 |
| `setOnColorsChange(callback)` | ✅ | 设置颜色变更回调 |
| `show()` | ✅ | 显示预览容器 |
| `hide()` | ✅ | 隐藏预览容器 |
| `getCanvas()` | ✅ | 获取 Canvas 元素 |
| `getImage()` | ✅ | 获取 Image 对象 |

---

## 📈 数据流分析

### 图片导入流程

```
用户选择图片（<input type="file"> 或 拖拽）
     │
     ▼
┌─────────────────────────────────────┐
│    handleDropZoneFileSelect()       │
│  - FileReader.readAsDataURL()       │
└────────────────┬────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────┐
│           loadImage(result)         │
│  - exifHandler.extractFromDataUrl() │
│  - imagePreview.loadImage(data)     │
│  - colorExtractor.extract()         │
│  - colorExtractor.sortColors()      │
│  - imageProcessor.setImage()        │
│  - imageProcessor.setColors()       │
│  - renderImage()                    │
└─────────────────────────────────────┘
```

### 色块渲染流程

```
设置变更（模式/大小/颜色）
     │
     ▼
┌─────────────────────────────────────┐
│         renderImage()               │
│  - setDisplayMode()                 │
│  - setBlockSize()                   │
│  - setShowLabel()                   │
│  - setShowColorName()               │
│  - render()                         │
└────────────────┬────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────┐
│        renderBlocks()               │
│  - 绘制色块（圆角矩形）              │
│  - 绘制色号（HEX 值）               │
│  - 绘制颜色名称（X11 匹配）          │
└─────────────────────────────────────┘
```

### 图片导出流程

```
用户点击导出按钮
     │
     ▼
┌─────────────────────────────────────┐
│         handleExport()              │
│  - 判断文件类型（JPG/PNG）           │
│  - exportToDataUrl(format)          │
│  - 嵌入 EXIF（仅 JPG）              │
│  - saveFileBrowser()                │
└────────────────┬────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────┐
│     saveFileBrowser()               │
│  - <a download> 触发浏览器下载       │
└─────────────────────────────────────┘
```

---

## 📊 与原始 Electron 版本的差异

| 项目 | Electron 版 | NAS/Web 版 |
|------|------------|------------|
| 主进程 | `main.js` + `preload.js` | 无（移除） |
| 文件选择 | `electronAPI.openFileDialog()` | `<input type="file">` |
| 文件保存 | `electronAPI.saveFile()` | `<a download>` |
| EXIF 读取 | `electronAPI.getExif()` → Node.js fs | `exifHandler.extractFromDataUrl()` → piexifjs |
| 图片加载 | `file://` 协议 | `URL.createObjectURL()` / DataURL |
| 外部链接 | `electronAPI.openExternal()` | `window.open(url, '_blank')` |
| 路径变量 | `appState.originalFilePath` | `appState.originalFileName` |
| EXIF 缓存键 | 文件路径 | 文件名 |
| 移动端 | 不支持 | 响应式布局 + 触摸事件 |
| 部署方式 | electron-builder 打包 | Docker + Nginx |

---

## ⚠️ 未使用/预留函数

| 函数/变量 | 文件 | 状态 | 原因 |
|-----------|------|------|------|
| `reExtractColors()` | renderer.js | ⚠️ 未调用 | 预留函数，未绑定到 UI |
| `appState.originalImage` | renderer.js | ⚠️ 未使用 | 状态变量，未被引用 |
| `appState.processedImage` | renderer.js | ⚠️ 未使用 | 状态变量，未被引用 |

---

## 📊 统计

| 分类 | 数量 |
|------|------|
| 设计/使用中 | 40+ |
| 未使用/预留 | 3 |
| **总计分析** | 43+ |

---

## 📈 移植变更统计

| 项目 | 数量 |
|------|------|
| 修改的 JS 文件 | 4 个（renderer.js, imageProcessor.js, DropZone.js, ImagePreview.js） |
| 修改的 CSS 文件 | 1 个（index.css，添加响应式布局） |
| 修改的 HTML 文件 | 1 个（index.html，更新关于弹窗） |
| 新增的配置文件 | 4 个（Dockerfile, nginx.conf, docker-compose.yml, .dockerignore） |
| 新增的文档文件 | 3 个（README.md, function_analysis.md, migration-guide.md） |
| 移除的 Electron API 调用 | 5 处 |
| 新增的触摸事件 | 8 个（touchstart/touchmove/touchend/touchcancel × 2 模块） |
| Docker 镜像大小 | ~30MB |