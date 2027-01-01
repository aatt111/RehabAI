# RehabAI · V0.1

基于视觉时序分析与可信评价的居家康复运动辅助系统。面向已获得专业练习方案的人群，通过关键点、动作时序及视觉可信程度辅助反馈与记录；不提供医学诊断，不自动制定康复处方。

## 当前交付

五页响应式流程支持双臂侧平举和坐姿器械颈前高位下拉。两项练习共用摄像头、MediaPipe、骨架绘制、会话管理和本地历史，各自使用不同的关键点、阶段、计数和反馈规则。所有参数均待真机验证。视觉可信度只描述识别数据质量，不能用于判断动作标准或医学安全。

### 体验高位下拉

1. 在首页选择「坐姿器械颈前高位下拉」，或从「练习项目」进入。选「查看动作示范」可暂停、拖动、半速播放和分步查看。演示为本项目绘制的动画。
2. 选择「免摄像头预览」可只看示意动画、骨架、肌群和实时计次。演示不请求相机权限，不保存练习。
3. 实际测试时先准备本地模型，使用电脑本机地址并授权摄像头。正面取景，确保上方双手、双肘和肩部完整入画。可在「取景设置」启用不计次的试拉。
4. 等待「准备就绪」。达到下拉区后，确认双手都回到上方起点才加一次。中断或暂停后需重新确认起点。点击「结束练习」打开本地报告，再从「个人记录」按动作筛选。
5. 查看[动作规则与验证边界](docs/lat-pulldown.md)。前置镜头无法验证是否坐稳、横杆是否经过颈前、器械负重或实际肌肉发力。

独立开发预览请先运行 `node src/pose/setup-assets.mjs` 下载模型资源，再运行 `npm run dev`，打开 `http://localhost:5173/src/pose/preview/` 并允许摄像头。详见 src/pose/README.md。此入口目前用于开发联调，不包含在生产构建入口中。

## Windows + VS Code 启动

安装兼容全部工具链的 Node.js（本次实际环境：Node 24.21.0、npm 11.19.0；工程支持 Node 24.15+ 的 24.x 或 >=26.0.0），在 PowerShell 执行：

```powershell
git clone https://github.com/aatt111/RehabAI.git
cd RehabAI
code .
npm ci
node src/pose/setup-assets.mjs
npm run dev
```

访问终端显示的本机地址，默认 `http://localhost:5173`。停止服务按 Ctrl+C。依赖锁定于 package-lock.json，日常安装用 npm ci，不要无故更新依赖。

```powershell
npm run lint
npm test
npm run build
```

`npm test` 为非交互执行。构建输出在 dist。应用采用 HashRouter，GitHub Pages 上的页面链接形如 `https://aatt111.github.io/RehabAI/#/session/bilateral-raise`。`#` 后的路径由浏览器处理，刷新页面不依赖服务器的路由回退；旧的无 `#` 业务链接需要改为新格式。

## GitHub Pages 自动部署

仓库已启用 GitHub Pages，网址为 [https://aatt111.github.io/RehabAI/](https://aatt111.github.io/RehabAI/)，当前仍由 `gh-pages` 分支提供内容。首次使用本工作流前，仓库管理员需在 GitHub 仓库的 **Settings → Pages → Build and deployment → Source** 中选择 **GitHub Actions**。无需购买域名或添加部署密钥；工作流使用仓库自带的 `GITHUB_TOKEN` 发布。请确认仓库的 Actions 已启用，且 `github-pages` 环境允许 `main` 分支部署。

部署工作流位于 `.github/workflows/deploy-pages.yml`。它合入 `main` 后，后续每次 `main` 更新都会自动执行；也可以在 **Actions → Deploy RehabAI to GitHub Pages → Run workflow** 中选 `main` 手动触发。功能分支上的改动和 PR 本身不会发布。工作流使用 Node 24.21.0 和锁文件执行 `npm ci`，依次运行 lint、测试，下载固定版本的 MediaPipe 资源，设置 `GITHUB_PAGES=true` 构建并校验 `dist`，检查通过后发布到 Pages。部署记录与失败日志在 Actions 中查看。完成首次发布后，原有 `gh-pages` 分支无需再手工更新。

部署后的页面从 `/RehabAI/` 加载脚本、样式、图标、演示视频和 MediaPipe 模型。若页面空白或资源返回 404，先确认访问的是带 `/RehabAI/` 的地址、Pages 来源为 GitHub Actions、最新工作流成功，再刷新浏览器缓存。若模型下载失败，检查 Actions 日志中 npm registry 和 Google Storage 的网络请求，网络恢复后重跑工作流。手机摄像头需使用上述 HTTPS 地址，并在浏览器中允许摄像头权限；本地历史仅保存在当前设备的浏览器中。

开发服务器监听局域网。电脑可在 `http://localhost:5173` 点击实时练习并允许摄像头。手机访问电脑的普通 HTTP 局域网地址通常无法开启摄像头；真机使用请将网站部署到 HTTPS 地址，再用手机 Safari/Chrome 打开并允许摄像头。摄像头 API 仅可在安全上下文中使用，详见 [MDN getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)。本页面支持窄屏布局，但还需在目标手机上验证实际帧率、发热和识别质量。

## 页面

| 路径 | 内容 |
| --- | --- |
| `/` | 首页及最近一次练习入口 |
| `/exercises` | 选择动作、查看机位说明和动作示范 |
| `/session/bilateral-raise` | 双臂侧平举，观察肩角和抬放阶段 |
| `/session/lat-pulldown` | 坐姿器械颈前高位下拉，观察肘屈角、双腕位移和还原阶段 |
| `/reports`、`/report/:sessionId` | 本地练习报告列表与详情 |
| `/history` | 按动作筛选本地记录，每张趋势图只含同一动作 |

记录仅保存在当前浏览器的 localStorage，不会同步到其他设备。结束练习后才保存。演示参数和图像相对位置提示不代表动作标准；当前未计算手腕屈曲、医学标准评分或正式训练效果。

## 成员开始前

所有成员先阅读 AGENTS.md、CONTRIBUTING.md、docs/interfaces.md 和 docs/v1-scope.md。

| 任务 | 分支 | 负责目录／文件 | 首个交付 |
| --- | --- | --- | --- |
| A 视觉 | feature/pose | src/pose、tests/pose | 摄像头生命周期、PoseDetector 与骨架能力，输出固定契约 |
| B 动作 | feature/motion | src/motion、tests/motion | 考虑宽高比的角度计算和固定样本状态机测试 |
| E 质量 | feature/reliability | src/reliability、tests/reliability | 缺失／可见性／跳变规则与原因，工程阈值标为待验证 |
| C 界面 | feature/ui | src/pages、src/components、src/styles.css、tests/ui | 完善五页的状态和响应式反馈 |
| D 集成 | feature/integration | src/session、src/storage、src/types、src/config、App.tsx、文档 | 编排与存储接口集成，协调公共文件 |

四人团队可由一人兼任 B/E，但分别建分支、测试和 PR。各自目录内的 index.ts 是入口；不要在其他成员目录直接实现功能。共享文件修改先由 D 协调。具体流程见 CONTRIBUTING.md。

技术栈实际版本以 package.json / package-lock.json 为准。后续按任务安装 MediaPipe Pose Landmarker、Recharts；localStorage 和摄像头 API 为浏览器内置能力。本次不提前安装后续依赖。

架构见 docs/architecture.md；接口约定见 docs/interfaces.md；范围及十天计划见 docs/v1-scope.md；实际验收见 docs/validation.md。

## 本地练习改进

窄屏或粗指针设备进入练习默认简洁模式，可在数字教练栏切换专业分析。浏览器支持时可选语音提示。详见[可信评价、算法来源、模拟对比与真人验收](docs/practice-review.md)。
