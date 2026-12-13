# 正面双臂侧平举 · 实时解剖示意

本分支基于 e61c631，包含侧平举跟踪稳定性优化。预览启动命令为 `npm run dev -- --host 127.0.0.1 --port 5198`，打开 [练习页](http://127.0.0.1:5198/#/session/bilateral-raise)。新机器请按 README 准备本地模型和依赖。

## 两种体验途径

- 点击「免摄像头预览」播放已有 V6.1 正面片段，循环 8 秒。Blender 的关节投影与视频帧对应，肩部底色是素材自带的。素材预览不运行真人跟踪、B 或 E，不申请权限，不写报告。演示计数与阶段按片段时间线展示。原始模式展示原片。
- 点击「开启摄像头并开始」，面对镜头，先让肩、肘、腕和髋入画。显示跟踪信息时可切换原始、骨架、肌群、透视、综合。最右边调节按钮控制图层和透明度。手腕不清晰时对应的肘角、前臂与腕轨迹停止显示。诊断可查看实际 FPS。暂停或退到后台释放摄像头和推理资源。

## 数据含义

- 采样时间、视频分辨率和推理耗时来自设备。坐标和可见度来自 MediaPipe 估计。共享 PoseFrame 不增加字段，不改坐标。每个新视频帧至多做一次主检测。镜像只影响显示与相对画面倾角的符号。
- 肩角由肩至肘、肩至髋向量求得，肘角由肘至肩、肘至腕向量求得。将归一化坐标恢复到视频像素后，用叉积和点积计算 0–180° 夹角。肩角差取绝对值。躯干线连接肩中点和髋中点。正值对应画面右下倾的肩线或偏右的髋中心。以真实帧时间和已确认阶段统计抬起、下放和完成周期，含暂存时间。画布逐帧更新，读数与曲线约每 100 ms 刷新，慢设备可降至约 180 ms。曲线缺测断开。
- 透明解剖层用二维局部坐标、曲面边界和沿肌肉走向的纤维生成。三角肌近端跟随肩带，远端随肱骨方向，上臂粗细结合轮廓估计。胸廓沿双肩、髋中点及躯干轴变形。相对 z 只控制前后顺序及大幅转身时淡出。手臂交叉、宽松衣服、遮挡和肢段指向镜头时不能保证贴合个人解剖。颜色随阶段轻微变化，非肌电测量。没有负荷、真实角速度、肌肉激活百分比、医疗风险或达标评分。
- 同一次检测取得分割遮罩，在原图坐标系裁切组织，随后叠加骨架和标签。只使用同一时间戳的遮罩。无可靠遮罩时省略肌肉，姿态识别独立工作。无人体、跟踪暂存或视频断流时清理叠加，避免残影。仅在本机处理，未增加视频或原始骨骼的持久保存。

## 选型和参考

- [三角肌结构](https://www.ncbi.nlm.nih.gov/books/NBK537056/)、[动作研究综述](https://pubmed.ncbi.nlm.nih.gov/39593452/)、[侧平举变式](https://pubmed.ncbi.nlm.nih.gov/32824894/)与[胸大肌附着](https://teachmeanatomy.info/upper-limb/muscles/pectoral-region/)用于选择肩外侧中束为重点。前束、正面可见的后束边缘、上下臂、胸肌、锁骨和肋骨用较淡结构色。没有照搬参考图下拉动作的背部肌群。
- [解剖镜像配准研究](https://www.sciencedirect.com/science/article/abs/pii/S0097849317301747)与[WebGL 蒙皮原理](https://webglfundamentals.org/webgl/lessons/webgl-skinning.html)仅供技术参考。以 240 帧的 V6.1 投影做单侧局部原型。Canvas 二次曲线约 0.5 ms，SVG 路径更新并读取边界约 1.2 ms，WebGL 加权条带提交约 0.1 ms，均为整批桌面微测试，绘制负载不同，不能直接对比整帧速度。三姿势最近邻近似的肘点平均偏差约 34.1 素材像素。直接绑定端点能消除这部分量化误差，但不能保证真人肌肉配准准确。使用 Canvas 连续变形，方便复用视频尺寸、合成遮罩和文本。未完整实现三个等价的人体渲染器。
- 使用仓库已有 [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/web_js) 0.10.32，Full/Lite float16/1。[代码许可证](https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE)为 Apache-2.0。按 [MPMask 文档](https://ai.google.dev/edge/api/mediapipe/js/tasks-vision.mpmask)同步读取并释放结果。未添加新的模型或依赖。项目已有 Google 模型权重、V6.1 视频和轨迹沿用本地用途，未独立确认其所有上游资源的再分发授权，发布前仍需核对。
- [Z-Anatomy 许可](https://github.com/Z-Anatomy/Models-of-human-anatomy/blob/master/License.txt)标注 CC BY-SA 4.0。未移植其 FBX、图像或纹理，也未引入 Three.js、SMPL 或第三方解剖素材。解剖图形由本次代码生成。

## 同机性能与验证

Mac 桌面 Chrome 将 V6.1 片源送入 1280×720 虚拟摄像头，原版和新版各运行约 7.7 秒。下表为同一测试脚本的一次运行。推理含 MediaPipe 原生调用和少量采样开销。画布一列从清屏到请求下一帧，表示主线程绘制提交时间，不含屏幕合成或显示延迟。

|版本|帧数|FPS|平均推理 ms|P95 ms|画布提交 ms|检测到下次调度 ms|
|---|---:|---:|---:|---:|---:|---:|
|稳定版 Full|231|29.87|19.22|20.7|0.014|19.28|
|综合 Full|226|29.35|22.60|24.1|0.262|23.13|
|稳定版 Lite|232|30.05|14.21|15.4|0.018|14.29|
|综合 Lite|231|29.87|15.85|16.6|0.240|16.34|

无五官模型会出现左右反转，旧版和新版在实际推理回放中均为 0 次，未通过调换左右或补帧计数。分割校样 12 帧都有遮罩，肩线朝向反转时抑制正面解剖层。另用独立模拟序列在 Chrome 验证试抬为 0，正式动作中切换五种模式、镜像、肘部短暂丢点及手腕越界后为 1，申请相机一次，无人时画布为空，重新入镜恢复，暂停后释放。已检查 390×844 和 844×390 模拟尺寸。未采集真人影像，尚需真人验证贴合、交叉遮挡及 iPhone Safari 性能。

执行 npm run lint、npm test、npm run build、git diff --check 均通过。14 个测试文件，116 项通过。

## 本次相对稳定版的文件

- src/pose/index.ts 增加可选分割接收器，不改 PoseDetector 契约。
- src/pose/anatomy/geometry.ts、matte.ts、tissue.ts、overlay.ts 负责几何、时间、遮罩、组织和绘制。
- src/pose/anatomy/Controls.tsx、SampleView.tsx、studio.css 负责模式、数据、素材预览和响应式布局。
- src/session/usePracticeSession.ts、src/pages/SessionPage.tsx 负责在原有练习入口接入。未改计数、可靠性规则、历史结构、公共类型、路由、依赖或锁文件。
- tests/pose/anatomy.test.ts 与 docs/live-anatomy.md 为验证和说明。
