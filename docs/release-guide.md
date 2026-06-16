# ColorPhoto NAS Edition — GitHub Release 发布说明

> 本文档说明如何发布 ColorPhoto NAS Edition 的 GitHub Release。

---

## 📋 发布前检查清单

- [ ] 所有代码修改已完成并测试通过
- [ ] Docker 镜像构建成功：`docker compose up --build -d`
- [ ] 本地访问 `http://localhost` 验证功能正常
- [ ] 移动端访问验证触摸交互正常
- [ ] `colorphoto-web-nas.tar` 已生成且大小合理（~30MB）
- [ ] `CHANGELOG.md` 已更新
- [ ] `README.md` 内容准确

---

## 🏷 版本命名规范

```
v{原始版本}-nas
```

示例：`v1.09-nas`

- 原始版本：对应 ColorPhoto Electron 版本号
- 后缀：`-nas` 表示 NAS/Docker 移植版本

---

## 📦 打包镜像

```bash
# 1. 确保容器正在运行
docker compose up --build -d

# 2. 导出镜像为 .tar 文件
docker save -o colorphoto-web-nas.tar colorphoto-nas-colorphoto:latest

# 3. 验证文件大小（应约 30MB）
Get-Item colorphoto-web-nas.tar | Select-Object Name, @{N='SizeMB';E={[math]::Round($_.Length/1MB,2)}}
```

---

## 🚀 创建 GitHub Release

### 步骤 1：创建 Git Tag

```bash
# 添加所有文件
git add .

# 提交
git commit -m "Release v1.09-nas"

# 创建 tag
git tag -a v1.09-nas -m "ColorPhoto NAS Edition v1.09-nas"

# 推送
git push origin main
git push origin v1.09-nas
```

### 步骤 2：在 GitHub 上创建 Release

1. 访问 `https://github.com/IceyVanci/colorphoto-nas/releases`
2. 点击 "Draft a new release"
3. 选择 tag：`v1.09-nas`
4. Release title：`ColorPhoto NAS Edition v1.09-nas`
5. Description：使用下方模板
6. 上传 `colorphoto-web-nas.tar` 作为附件
7. 点击 "Publish release"

---

## 📝 Release 描述模板

```
# ColorPhoto NAS Edition v1.09-nas 🎨

> 从 ColorPhoto v1.09 Electron 桌面应用移植为纯前端 Web 应用，通过 Docker 容器化部署在 NAS 上。

## ✨ 主要特性

- 🎨 K-means 颜色提取（3/5 个主要颜色）
- 🖼 3 种显示模式：纵向色块、边缘色块、方格色块
- 🎯 色块拖拽移动、大小调整、颜色排序
- 🏷 X11 颜色名称（中/英文，350+ 种）
- 📷 EXIF 信息保留（仅 JPG）
- 📁 多文件队列支持
- 📐 高质量导出（JPG 95% / PNG 无损）
- 📱 移动端响应式布局 + 触摸交互

## 🐳 快速开始

### 使用预编译镜像（推荐）

​```bash
# 下载 colorphoto-web-nas.tar（本 Release 附件）
# 导入镜像
docker load -i colorphoto-web-nas.tar

# 运行容器
docker run -d -p 80:80 --name colorphoto-web --restart unless-stopped colorphoto-nas-colorphoto:latest

# 访问 http://<NAS的IP地址>
​```

### 从源码构建

​```bash
git clone https://github.com/IceyVanci/colorphoto-nas.git
cd colorphoto-nas
docker compose up --build -d
​```

## 📊 镜像信息

| 属性 | 值 |
|------|-----|
| 基础镜像 | nginx:alpine |
| 镜像大小 | ~30MB |
| 服务端口 | 80 |
| 移动端支持 | ✅ |

## 📚 文档

- README — 项目说明和部署指南
- CHANGELOG — 更新日志
- docs/function_analysis.md — 模块和函数分析
- docs/migration-guide.md — Electron → Docker 移植说明

## 🙏 致谢

- ColorPhoto — 原始 Electron 桌面应用
- piexifjs — EXIF 信息处理
- MiSans — 小米 MiSans 字体
```

---

## 📋 Release 附件清单

| 文件 | 大小 | 说明 |
|------|------|------|
| `colorphoto-web-nas.tar` | ~30MB | Docker 预编译镜像 |

**说明**：GitHub Release 的附件大小限制为 2GB，`colorphoto-web-nas.tar`（~30MB）完全在限制范围内。

---

## 🔄 更新发布流程

当需要发布新版本时：

```bash
# 1. 修改代码并测试

# 2. 更新 CHANGELOG.md

# 3. 重新构建并打包
docker compose up --build -d
docker save -o colorphoto-web-nas.tar colorphoto-nas-colorphoto:latest

# 4. 提交并打 tag
git add .
git commit -m "Release v1.10-nas"
git tag -a v1.10-nas -m "ColorPhoto NAS Edition v1.10-nas"
git push origin main
git push origin v1.10-nas

# 5. 在 GitHub 上创建新 Release，上传新的 .tar 文件
```

---

## ⚠️ 注意事项

1. **端口冲突**：确保 NAS 上端口 80 未被其他服务占用
2. **镜像命名**：导出的镜像名为 `colorphoto-nas-colorphoto:latest`，导入后保持同名
3. **更新容器**：更新前需先停止并删除旧容器
4. **数据持久化**：本应用无持久化数据（纯前端），更新不影响用户数据
5. **移动端测试**：发布前务必在手机浏览器中验证触摸交互