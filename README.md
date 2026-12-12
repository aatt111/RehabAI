# RehabAI · V0.1

基于视觉时序分析与可信评价的居家康复运动辅助系统。面向已获得专业练习方案的人群，通过关键点、动作时序及视觉可信程度辅助反馈与记录；不提供医学诊断，不自动制定康复处方。

## 当前交付

五页响应式练习流程已接入摄像头、MediaPipe 姿态识别、视觉可信评价、侧平举阶段/计数及本地历史。动作和画面反馈仍是工程演示，阈值及动作标准尚未审核；不作为正式练习指导。可信状态代表画面关键点质量，不代表动作正确或医学安全。演示数据不写入真实历史。

体验预览：先运行 `node src/pose/setup-assets.mjs` 下载模型资源，再运行 `npm run dev`，打开 `http://localhost:5173/src/pose/preview/` 并允许摄像头。详见 src/pose/README.md。此入口目前用于开发联调，不包含在生产构建入口中。

## Windows + VS Code 启动

安装兼容全部工具链的 Node.js（本次实际环境：Node 24.21.0、npm 11.19.0；工程支持 Node 24.15+ 的 24.x 或 >=26.0.0），在 PowerShell 执行：

```powershell
git clone https://github.com/aatt111/RehabAI.git
cd RehabAI
code .
npm ci
npm run dev
```

访问终端显示的本机地址，默认 `http://localhost:5173`。停止服务按 Ctrl+C。依赖锁定于 package-lock.json，日常安装用 npm ci，不要无故更新依赖。

```powershell
npm run lint
npm test
npm run build
```

`npm test` 为非交互执行。构建输出在 dist。采用 BrowserRouter，部署服务必须将不存在的业务路径回退到 index.html；例如 Nginx 使用 `try_files $uri $uri/ /index.html;`。不要把此规则用于静态资源错误的长期掩盖。

开发服务器监听局域网。电脑可在 `http://localhost:5173` 点击实时练习并允许摄像头。手机访问电脑的普通 HTTP 局域网地址通常无法开启摄像头；真机使用请将网站部署到 HTTPS 地址，再用手机 Safari/Chrome 打开并允许摄像头。摄像头 API 仅可在安全上下文中使用，详见 [MDN getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)。本页面支持窄屏布局，但还需在目标手机上验证实际帧率、发热和识别质量。

## 页面

| 路径 | 内容 |
| --- | --- |
| `/` | 首页及最近一次练习入口 |
| `/exercises` | 侧平举工程演示与机位说明 |
| `/session/:exerciseId` | 实时摄像头、骨架、可信状态、动作阶段、计数及图像相对位置观察 |
| `/reports`、`/report/:sessionId` | 本地练习报告列表与详情 |
| `/history` | 本地练习记录和次数趋势 |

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
