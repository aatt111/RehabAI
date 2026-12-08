# RehabAI · V0.1

基于视觉时序分析与可信评价的居家康复运动辅助系统。面向已获得专业练习方案的人群，通过关键点、动作时序及视觉可信程度辅助反馈与记录；不提供医学诊断，不自动制定康复处方。

## 当前交付

五页正式练习流程仍为公共框架；独立摄像头预览已接入 MediaPipe 和基础视觉可信评价，显示状态及原因，分数未校准。动作算法、正式存储及正式页面的会话集成尚未完成。待审核示例不作为正式练习指导。模拟报告标记 `source: demo`，不保存到历史。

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

开发服务器监听局域网，独立预览会在点击开启后请求摄像头。手机摄像头必须使用 HTTPS 或浏览器认可的安全上下文；手机访问电脑的普通 HTTP 局域网地址通常不满足要求。真机权限、兼容性需单独验证。

## 页面

| 路径 | 内容 |
| --- | --- |
| `/` | 首页、练习与历史入口、显式模拟报告入口 |
| `/exercises` | 待审核工程示例和机位提示占位 |
| `/session/:exerciseId` | 摄像头、次数、阶段及可信状态占位，开始/结束返回未接入说明 |
| `/report/:sessionId` | 固定模拟报告，或无记录状态 |
| `/history` | 无记录状态及练习入口 |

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
