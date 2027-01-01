# V0.1 公共接口契约

权威定义：src/types/index.ts。当前字段保留初始化任务书命名。修改时由 D 协调所有消费者，同时更新本文和测试。

| 契约 | 字段／方法 | 语义 |
| --- | --- | --- |
| Landmark | x/y/z, visibility? | MediaPipe 索引，x/y 归一化图像坐标，z 为模型相对深度 |
| PoseFrame | timestampMs, landmarks, imageWidth, imageHeight | 无人或无有效点时数组为空，时间为同一会话内单调毫秒 |
| ReliabilityResult | status, score, reasons | reliable/limited/invalid；未校准分数为 null；提供原因 |
| MotionResult | stage, repCount, angleDeg, valid | ready/raising/holding/returning/unknown；无角度为 null |
| SessionSummary | id, exerciseId, startedAt, endedAt, durationMs, validRepCount, unevaluableRepCount, reliableFrameRatio, source | 起止为 ISO 时间；未校准占比为 null；来源 live/demo |
| ExerciseConfig | id, name, description, requiredLandmarkIndices, reviewStatus, metric?, guidanceTargetDeg? | 审核 pending/reviewed；pending 不发布为正式指导 |
| PoseDetector | initialize, detect, dispose | 异步初始化，检测返回 PoseFrame 或 null，释放资源 |
| ReliabilityEvaluator | evaluate, reset | 接受 PoseFrame 或 null；重置历史 |
| AngleCalculator | calculate | 接受帧与三索引元组，返回角度或 null |
| MotionAnalyzer | update, reset | 接受帧与可靠性，输出动作结果；重置状态 |
| SessionRepository | save, list, get | 均异步，get 不存在返回 null |

## 必须共同遵守

- z 不是实际空间距离。二维角度要用图像宽高纠正比例；镜像只在显示层，不改变左右索引语义。
- 先由 E 评价当前计算所需的关节。该项评价为 invalid、limited 或缺少必需信息时，不能用这一帧推进该项分析。最终取消后重新确认完整动作起点。
- limited 默认暂停有效计数；未来放宽须由动作配置明确规定并协调接口，不在 B 自行猜测。
- 可信程度不是动作正确程度，更不是医学安全评价。工程阈值标注待验证。
- 无数据角度和分数用 null，不以 0 或随机值替代。0 次仅指尚无有效计数。角度和趋势缺失时显示“—”或断线。
- 帧时间不使用 ISO；会话起止不用帧毫秒。模型或设备重启必须重建时间基准并重置状态机。
- PoseDetector.initialize 已接入模型加载，资源缺失时会拒绝；SessionRepository 使用浏览器 localStorage 保存真实 live 会话，并拒绝保存 demo 数据。存储受当前浏览器/设备限制，不能显示为云端同步。
- 固定模拟数据 source=demo，真实推理未实现时不得显示 live/reliable 成功状态。

V0.1 无 HTTP API、数据库或后端接口。未来接口变更须说明影响并同步测试；不预设医学阈值。

## 双臂侧平举

正式练习 `bilateral-raise` 一次评价双侧肩、肘、腕、髋（11–16、23、24）。`createBilateralAnalyzer` 返回兼容 `MotionResult` 的 `BilateralResult`。左右肩角分别为 `leftAngleDeg`、`rightAngleDeg`，不合成为单个角度，`angleDeg` 保持 `null`。两臂共用 `stage` 和 `repCount`。`waitingFor` 标记未同步的一侧或为 `null`，`outOfSync` 表示本轮因不同步取消。工程参数见 [动作模块](../src/motion/README.md)。

正式页在八点评价之外，独立评估双肩、双肘与双髋六点。仅在六点评价 reliable 且几何与时间连续时可将真实肩角交给 B。八点结果仍用于整帧质量统计，可能在该帧肩角可用时为 limited 或 invalid。手腕受限的对应侧停止细节观察。独立联调页、默认分析器和通用 evaluateFrame 仍按原契约工作。

会话层在站位确认后开始统计。试抬不计次，暂停再开保留次数，重新检查站位。短暂异常冻结阶段并丢弃未确认的候选证据，最终取消才记录一次。报告的 `reliableFrameRatio` 使用正式练习期的八点结果，`unevaluableRepCount` 记录未完成周期最终取消及超时不同步事件。详见[稳定性验证与审核项](pose-robustness.md)。

旧入口 `/session/sample-arm` 兼容打开双臂练习。新记录的 `exerciseId` 为 `bilateral-raise`，旧记录的 `sample-arm` 仍表示单侧，不改写已有数据。

## 多动作与高位下拉

不同动作需要区分角度含义。配置新增可选 `metric`，侧平举使用 `shoulder-abduction`，坐姿器械颈前高位下拉使用 `elbow-flexion`。历史记录未提供量纲时继续按原肩角报告读取。下拉记录缺少正确的量纲时只显示摘要，避免把肩角标为肘屈角。未注册的动作不能借用侧平举计数。

- [动作策略](../src/config/profiles.ts) 提供跟踪器、目标区、教练、阶段名和教学内容。[会话层](../src/session/tracking.ts) 复用原有的双侧结果，`angleDeg` 继续为 `null`。下拉使用左右 `leftAngleDeg`、`rightAngleDeg` 表示肘屈角。未获得可靠角度时保留 `null`。
- `lat-pulldown` 取双肩、肘、腕 11–16 共六点。髋部可选，手腕必需。高位下拉的 `unknown / ready / raising / holding / returning` 依次表示等待上方起点、准备、下拉、到达下拉区、还原。确认返回起点才计次。`holding` 不代表静止保持。取景要求、阈值和连续性规则见[下拉设计](lat-pulldown.md)。
- 试拉不进入正式统计。丢失、暂停、结束等中断不会把两个不完整周期合并。下拉的 `unevaluableRepCount` 表示进入正式下拉阶段后未完成的周期数。已计次但数据覆盖不足的次数由 `analysis.statistics.unevaluable` 单列。
- 保留 `SessionSummary.analysis.version = 1`。仅下拉报告新增 `analysis.metric = 'elbow-flexion'`。逐轮可选字段 `wristDrop` 为左右最大手腕下移量，单位为起点肩宽倍数。`targetLagMs` 为左右进入下拉区的绝对时间差，单位为毫秒。缺失值为 `null`。原 `raisingMs / topMs / returningMs` 对应下拉、目标区、还原阶段。报告不保存视频、原始关键点或分割图。
- 旧 `sample-arm` 路由和历史含义不变。个人记录按 `exerciseId` 切换，趋势仅包含同一动作的真实会话。教学动画不使用存储库。
- 关联测试位于 `tests/motion/pulldown.test.ts`、`tests/ui/session.test.tsx` 和 `tests/ui/exercise-library.test.tsx`。

## 摄像头预览联调

`createReliabilityEvaluator({ requiredLandmarkIndices })` 或直接传入索引数组以配置必需点。省略索引会返回 invalid，不能默认为所有练习通用。预览显式检查 11、12、13、14、15、16、23、24，与正式练习配置分开。

PoseDetector.detect 返回 null 表示没有新推理帧：预览跳过评价和统计，保留上一结果；空 landmarks 表示实际处理的无人帧：必须评价为 invalid。关闭／异常／离开页面清空显示，每次开启创建独立评价器，恢复后按 E 规则重新确认连续性。阈值待验证，score 仍为 null。

## V1.1 运动量化报告

真实练习报告可选包含 `SessionSummary.analysis`（版本 1）。旧记录保留次数、时长等原有字段，缺失或无法读取分析时展示原有报告。数据保存在浏览器本地。会话内分析只保存角度、阶段、计次关联、可靠性、区间和统计结果。

- 采集从正式练习开始，使用实际帧时间叠加已完成的练习段时长。每次暂停结束当前段，断流超过 500 ms 记为无采样区间。报告图也会在缺少角度或重启跟踪时断线。
- 侧平举复用 B 输出的真实左右肩角与确认后的阶段、计次。独立的六点肩角评价允许存在八点整体质量有限、肩角仍可用的采样。统计保留整体可靠、有限和无效三类。原来的字段和计数规则仍适用。
- 起始基准取近期 250 ms 内整体可靠的静息角度均值，至少覆盖 60 ms。侧平举起始角度上限为 32°，高位下拉使用当前起点上限 36°，允许 5° 波动。状态机确认动作开始之前，已经离开静息范围的采样不会进入基准。幅度为峰值减起始角度。角速度用阶段内连续有效角度的累计绝对变化除以这些区间的实际时长，同时刻差按有效时间加权。图表降采样独立于统计，保留分段端点和双侧峰谷。
- 完成动作需有起始基准、完整阶段及至少 80% 可用角度覆盖才能纳入整组评价。缺失值返回 null。holding 表示通过目标阈值后的阶段，因此可报告目标角度区时长。实际静止保持时长暂不可测。
- 幅度一致性以可评价次数中的双臂平均幅度总体标准差表示，时长 CV 为总体标准差除以平均值。前后段比较基于时间顺序，各取等量的前、后半段，奇数时跳过中间一次。
- 起始角度窗口、500 ms 断流、80% 覆盖门槛及反馈引擎用来决定是否呈现趋势的参数均为待真机验证的工程值。可靠性只描述识别数据质量。

### 实时角度反馈与报告复盘

- `ExerciseConfig.guidanceTargetDeg` 是可选的指导目标。当前双臂侧平举未设此字段，反馈显示计次区下限，复用动作分析器的进入阈值。
- 侧平举会话使用已有六点评价与左右肩角。在可用的抬起或目标区阶段，数字随现有画面节流更新。文字侧别和到达状态要求至少两帧持续 180 ms 才确认切换，避免读出与最新数字不同的瞬时差值。识别丢失、暂停、准备站位或开始放下时退出抬高提示。
- 新报告可选保存 `analysis.angleTarget`（角度和来源）。旧报告继续正常读取，只用其已有的数据，不从当前配置反推历史目标。复盘依据本轮逐次峰值和数据覆盖，不把中途提示当作未达结论，也不把报告反馈用于计次。

## 分层记录（兼容版本 1）

SessionAnalysis.evidence 为可选字段，保存双侧角度可用帧数 angleFrames、动作内中断 interruptions、同周期恢复 recoveries 及按帧汇总的 issues 原因与数量对。旧数据缺失或扩展无效时仅显示原统计。详见[指标与来源](practice-review.md)。
