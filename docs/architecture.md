# 架构与数据流

V1.0 目标：练习选择 → 摄像头 → 关键点／骨架 → 可信评价 → 动作状态机 → 反馈 → 报告 → 本地历史。

```text
A pose → PoseFrame → E reliability → ReliabilityResult
                    ↓                     ↓
                    └────────→ B motion → MotionResult
                                  ↓
                    D session → C pages/components
                         ↓
                    D storage → SessionSummary
```

E 只依赖当前及必要历史姿态帧，不依赖 B 计数结果，防止循环依赖。B 消费 E 的结果，不重复实现质量判断。C 展示契约数据，不嵌入算法。

V0.1 的 session/evaluateFrame 仅验证 E → B 调用顺序；尚未建立摄像头循环或会话生命周期。所有真实算法占位。视觉初始化抛出未接入错误，检测返回 null；可信评价返回 invalid/null；动作返回 unknown、0 次、null 角度、valid=false。正式仓库读取为空，保存明确拒绝，不制造成功记录。

唯一演示数据位于 mocks，经显式模拟报告入口读取，不混入实时路径或历史。后续真实持久化须区分 live/demo。public 目录用于公共静态资源，目前无所需资源，因此不创建无意义空文件。
