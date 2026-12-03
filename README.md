# ColorPhoto NAS Edition 🎨

图片颜色提取工具 — 从 JPG/PNG 图片中提取主要颜色并以色块可视化显示。

本项目是 [ColorPhoto](https://github.com/IceyVanci/colorphoto) 的 NAS/Docker 移植版本，从 Electron 桌面应用迁移为纯前端 Web 应用，通过 Docker 容器化部署在 NAS 上，局域网内设备（PC、手机、平板）可通过浏览器访问。

![Version](https://img.shields.io/badge/version-1.1.0-blue.svg)
![License](https://img.shields.io/badge/license-MIT-green.svg)
![Docker](https://img.shields.io/badge/Docker-nginx:alpine-2496ED.svg)

---

## ✨ 功能特性

### 🎨 颜色提取
- 使用 K-means 聚类算法从图片中提取主要颜色
- 支持提取 3 个或 5 个主要颜色
- 支持 JPG 和 PNG 格式

### 🖼 多种显示模式
- **纵向色块**：色块纵向排列在图片上，可拖拽移动
- **边缘色块**：色块贴在图片四边（上/下/左/右）
- **方格色块**：2×2 方格布局（使用前 4 个颜色）

### 🎯 色块交互
- 拖拽移动色块位置（纵向/方格模式）
- 调整色块大小（50px - 2000px）
- 颜色排序：按亮度 / 色相 / 饱和度 / 提取顺序
- 侧边栏拖拽交换颜色顺序

### 🏷 颜色信息
- 色号显示（HEX 值）
- X11 颜色名称（中文/英文，350+ 种颜色）

### 📷 EXIF 保留
- 导出时自动保留原图 EXIF 信息（仅 JPG）
- 使用 piexifjs 浏览器端处理

### 📁 多文件队列
- 支持多文件导入
- 底部队列面板切换图片
- 预加载相邻图片

### 📐 高质量导出
- JPG：95% 质量导出
- PNG：无损导出
- 自动添加 `_colored` 后缀

### 📱 移动端独立 UI
- 手机/平板自动切换到独立布局：**顶栏操作条 + 全宽预览 + 底部色块排序条 + 三档吸附抽屉**
- 桌面端与移动端是两套 UI，**桌面端界面完全不变**（鼠标用户永远看到原有布局，即使窗口很窄）
- 色块大小按「图片短边占比」定义，同一台手机上 1200×900 与 4000×3000 的照片色块大小一致
- 触摸命中容差 22px、拖动高亮反馈、边缘模式触摸提示
- 可用 `?ui=desktop` / `?ui=mobile` 强制指定界面

---

## 🐳 Docker 部署

### 环境要求
- Docker
- Docker Compose

### 方式一：使用预编译镜像（推荐）

从 [GitHub Releases](https://github.com/IceyVanci/colorphoto-nas/releases) 下载预编译镜像文件，无需本地构建：

```bash
# 1. 下载 colorphoto-web-nas.tar 到 NAS

# 2. 导入镜像
docker load -i colorphoto-web-nas.tar

# 3. 运行容器（端口可自行修改）
docker run -d -p 80:80 --name colorphoto-web --restart unless-stopped colorphoto-nas:latest

# 4. 访问
# http://<NAS的IP地址>
```

### 方式二：Docker Compose（从源码构建）

```bash
# 克隆项目
git clone https://github.com/IceyVanci/colorphoto-nas.git
cd colorphoto-nas

# 构建并启动
docker compose up --build -d
```

### 方式三：Docker 命令

```bash
# 构建镜像
docker build -f docker/Dockerfile -t colorphoto-web .

# 运行容器
docker run -d -p 80:80 --name colorphoto-web --restart unless-stopped colorphoto-web
```

### 端口配置

默认端口为 `80`（HTTP 标准端口）。如需自定义端口，修改 `docker-compose.yml`：

```yaml
ports:
  # 左侧为容器外端口（宿主机端口），右侧为容器内端口（固定 80）
  - "8080:80"   # 通过 http://<IP>:8080 访问
```

或使用 Docker 命令时指定：

```bash
docker run -d -p 9090:80 --name colorphoto-web --restart unless-stopped colorphoto-nas:latest
# 通过 http://<IP>:9090 访问
```

### 访问

在局域网内任何设备的浏览器中访问：

```
http://<NAS的IP地址>
```

### 常用管理命令

```bash
# 查看容器状态
docker ps | grep colorphoto

# 查看日志
docker logs -f colorphoto-web

# 停止服务
docker stop colorphoto-web

# 启动服务
docker start colorphoto-web

# 停止并删除容器
docker stop colorphoto-web && docker rm colorphoto-web

# 更新（重新导入镜像后）
docker stop colorphoto-web && docker rm colorphoto-web
docker load -i colorphoto-web-nas.tar
docker run -d -p 80:80 --name colorphoto-web --restart unless-stopped colorphoto-nas:latest
```

---

## 📖 使用说明

### 1. 导入图片
- **PC 端**：点击"导入图片"按钮选择文件，或直接拖拽图片到拖拽区域
- **移动端**：点击拖拽区域，调起相册选择图片

### 2. 调整设置
在右侧（移动端为下方）控制面板中：
- **显示模式**：纵向色块 / 边缘色块 / 方格色块
- **色块大小**：滑块调整（50px-2000px）
- **色块数量**：3 个或 5 个（纵向模式）
- **颜色排序**：按亮度 / 色相 / 饱和度 / 提取顺序
- **颜色信息**：色号显示开关、颜色名称显示（中/英文）

### 3. 交互操作
- **色块拖拽**：在纵向/方格模式下，拖拽色块整体移动位置
- **颜色排序**：在侧边栏拖拽色块交换顺序
- **边缘模式**：选择上/下/左/右边缘位置

### 4. 导出图片
点击"导出图片"按钮，图片将自动下载到本地：
- JPG 文件自动嵌入原图 EXIF 信息
- PNG 文件无损导出

---

## 🛠 技术架构

| 模块 | 原始方案 | NAS 方案 | 说明 |
|------|----------|----------|------|
| **运行环境** | Electron 28 | Nginx + Docker | 纯前端 Web 应用 |
| **前端** | 原生 HTML/CSS/JS | 原生 HTML/CSS/JS | 零构建方案，无需 Node.js |
| **颜色提取** | K-means Canvas | K-means Canvas | 纯前端算法 |
| **EXIF 处理** | piexifjs | piexifjs | 浏览器端处理 |
| **字体** | MiSans-Medium.ttf | MiSans-Medium.ttf | 本地加载 |
| **部署** | electron-builder | Docker Compose | 一行命令部署 |
| **文件选择** | Electron 对话框 | `<input type="file">` | 浏览器原生 API |
| **文件保存** | Electron 对话框 | `<a download>` | 浏览器原生下载 |
| **图片加载** | `file://` 协议 | `URL.createObjectURL()` | 浏览器原生 |
| **移动端** | 不支持 | 响应式 + 触摸事件 | CSS @media + Touch API |

---

## 📂 项目结构

```
colorphoto-nas/
├── docker/
│   ├── Dockerfile              # 基于 nginx:alpine
│   └── nginx.conf              # CORS、gzip、SPA fallback、字体缓存
├── docker-compose.yml          # 服务定义、端口映射、重启策略
├── .dockerignore               # Docker 构建排除规则
├── README.md                   # 本文档
├── CHANGELOG.md                # 更新日志
├── colorphoto-web-nas.tar      # 预编译 Docker 镜像（~30MB）
├── docs/
│   ├── function_analysis.md    # 函数分析文档
│   ├── migration-guide.md      # Electron → Docker 移植指南
│   └── release-guide.md        # GitHub Release 发布说明
└── src/
    └── renderer/               # 前端静态文件（Nginx 托管）
        ├── index.html          # 主页面
        ├── index.css           # 全局样式（含移动端响应式）
        ├── js/
        │   ├── renderer.js     # 主逻辑入口
        │   ├── colorExtractor.js  # K-means 颜色提取算法
        │   ├── imageProcessor.js  # Canvas 图片处理和色块渲染
        │   ├── exifHandler.js     # EXIF 读取和嵌入（piexifjs）
        │   ├── x11Colors.js       # X11 颜色数据库（350+ 种）
        │   └── components/
        │       ├── ControlPanel.js   # 控制面板组件
        │       ├── DropZone.js       # 拖拽/点击导入区域
        │       └── ImagePreview.js   # 图片预览和色块拖拽
        └── assets/
            ├── piexif.js       # EXIF 处理库（浏览器端）
            └── MiSans-Medium.ttf  # 小米 MiSans 字体
```

---

## 📊 镜像信息

| 属性 | 值 |
|------|-----|
| **基础镜像** | `nginx:alpine` |
| **镜像大小** | ~30MB |
| **服务端口** | 80（容器内部） |
| **重启策略** | `unless-stopped` |
| **静态文件** | `src/renderer/` |
| **移动端支持** | ✅ 响应式布局 + 触摸事件 |

---

## 🔧 开发指南

### 本地开发测试

无需 Docker，直接使用 HTTP 服务器：

```bash
# 使用 npx serve（需要 Node.js）
npx serve src/renderer

# 或使用 Python
python -m http.server 3000 -d src/renderer

# 访问 http://localhost:3000
```

### 移动端测试

在同一局域网的手机浏览器中访问开发机 IP：

```bash
# 启动服务（监听所有网络接口）
npx serve src/renderer --listen 0.0.0.0:3000

# 手机访问 http://<开发机IP>:3000
```

---

## 📄 许可证

本项目基于 MIT 许可证开源。

---

## 📚 相关文档

- [CHANGELOG.md](./CHANGELOG.md) - 更新日志
- [docs/function_analysis.md](./docs/function_analysis.md) - 函数分析文档
- [docs/migration-guide.md](./docs/migration-guide.md) - Electron → Docker 移植指南
- [docs/release-guide.md](./docs/release-guide.md) - GitHub Release 发布说明

---

## 🙏 致谢

- [ColorPhoto](https://github.com/IceyVanci/colorphoto) - 原始 Electron 桌面应用
- [piexifjs](https://github.com/hMatoba/piexifjs) - EXIF 信息处理
- [MiSans](https://hyperos.mi.com/font) - 小米 MiSans 字体
- [Xiaomi MiMo](https://mimo.xiaomi.com/) - Xiaomi MiMo Orbit-百万亿 Token 创造者激励计划