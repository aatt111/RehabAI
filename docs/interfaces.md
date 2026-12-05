# V0.1 公共接口契约

权威定义：src/types/index.ts。当前字段保留初始化任务书命名。修改时由 D 协调所有消费者，同时更新本文和测试。

| 契约 | 字段／方法 | 语义 |
| --- | --- | --- |
| Landmark | x/y/z, visibility? | MediaPipe 索引，x/y 归一化图像坐标，z 为模型相对深度 |
| PoseFrame | timestampMs, landmarks, imageWidth, imageHeight | 无人或无有效点时数组为空，时间为同一会话内单调毫秒 |
| ReliabilityResult | status, score, reasons | reliable/limited/invalid；未校准分数为 null；提供原因 |
| MotionResult | stage, repCount, angleDeg, valid | ready/raising/holding/returning/unknown；无角度为 null |
| SessionSummary | id, exerciseId, startedAt, endedAt, durationMs, validRepCount, unevaluableRepCount, reliableFrameRatio, source | 起止为 ISO 时间；未校准占比为 null；来源 live/demo |
| ExerciseConfig | id, name, description, requiredLandmarkIndices, reviewStatus | 审核 pending/reviewed；pending 不发布为正式指导 |
| PoseDetector | initialize, detect, dispose | 异步初始化，检测返回 PoseFrame 或 null，释放资源 |
| ReliabilityEvaluator | evaluate, reset | 接受 PoseFrame 或 null；重置历史 |
| AngleCalculator | calculate | 接受帧与三索引元组，返回角度或 null |
| MotionAnalyzer | update, reset | 接受帧与可靠性，输出动作结果；重置状态 |
| SessionRepository | save, list, get | 均异步，get 不存在返回 null |

## 必须共同遵守

- z 不是实际空间距离。二维角度要用图像宽高纠正比例；镜像只在显示层，不改变左右索引语义。
- 先 E 评价再 B 更新。invalid 或缺少必需信息时不新增有效次数，中断后重新确认完整动作起点。
- limited 默认暂停有效计数；未来放宽须由动作配置明确规定并协调接口，不在 B 自行猜测。
- 可信程度不是动作正确程度，更不是医学安全评价。工程阈值标注待验证。
- 无数据角度和分数用 null，不以 0 或随机值替代。0 次仅指尚无有效计数；当前页面以“—”表达识别未接入。
- 帧时间不使用 ISO；会话起止不用帧毫秒。模型或设备重启必须重建时间基准并重置状态机。
- PoseDetector.initialize 和 SessionRepository.save 当前明确拒绝。集成者必须处理错误，不能显示成功。
- 固定模拟数据 source=demo，真实推理未实现时不得显示 live/reliable 成功状态。

V0.1 无 HTTP API、数据库或后端接口。未来接口变更须说明影响并同步测试；不预设医学阈值。
