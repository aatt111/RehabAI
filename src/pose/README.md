# A 模块 · 站姿飞鸟联调

在仓库根目录执行以下命令。初始化资源需要网络，处理摄像头画面时使用本机资源。生成的 SDK、WASM 和模型位于 public/pose-assets，由本地忽略规则管理。

```shell
npm ci
node src/pose/setup-assets.mjs
npm exec vite -- --host 127.0.0.1
```

在 Chrome 打开 `http://127.0.0.1:5173/src/pose/preview/`。如果 Vite 使用其他端口，以终端显示的端口为准。选择 Full 并开启摄像头。面对镜头，把双臂打开、合拢，再打开，确保双腕全程入画。可查看关节点坐标、可见度、推理帧率和实际分辨率。镜像同时作用于画面和骨架。

## 接口与样例

- `createPoseDetector()` 实现公共 `PoseDetector` 接口；每个会话使用实例并在退出时调用 `dispose()`。会话层把同一个 `PoseFrame` 交给 E 和 B。
- `detect` 在没有处理新帧时返回 `null`。视频帧完成推理后，33 点正常输出；无人或返回的关键点结构不完整时输出同一时间戳与尺寸的空数组。推理异常由调用方处理。
- 双臂和髋的模型索引为 11、12、13、14、15、16、23、24。低可见度的点保留。骨架预览的可见度阈值只决定绘制。
- `standing-fly-demo.ts` 是标记 `source: 'demo'` 的合成序列，包含打开、合拢、腕部低可见度、无人和恢复，可直接传给 B/E 的测试。它不含摄像头数据。
- SDK 和模型版本见 `asset-config.json`。本地预览默认 Full，可停机切换 Lite。
