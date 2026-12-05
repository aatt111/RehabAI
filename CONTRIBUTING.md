# 团队开发与防冲突流程

## 开始任务

组长在 GitHub 邀请协作者，成员接受邀请后克隆，执行 npm ci。每项任务在 Issue 或 PR 写明负责人、文件范围、验收标准。五份模块与首个任务见 README。

```powershell
git switch main
git pull --ff-only origin main
git switch -c feature/pose
```

根据本人职责替换分支名称；不要所有人都用同一个 feature 分支。不要直接向 main 开发。D 集成他人任务也通过 PR。初始化 main 是一次性公共起点。

## 文件所有权

- A / B / E / C / D 各自维护 README 中约定的模块和 tests 下同名子目录。后续测试不要都塞进公共 contracts.test.ts。
- package.json、package-lock.json、tsconfig、Vite/ESLint 配置、公共类型、练习配置、App.tsx、mocks 由 D 协调。需要修改时先在任务中约定，尽量一次一个人操作。
- C 维护页面、共享组件及样式；其他成员通过 props/契约交付数据，不顺手修改页面或通用样式。
- 依赖变动必须同时提交 package.json 与 package-lock.json。锁文件冲突由 D 基于确认后的依赖清单重新安装生成并验收，不整段盲选一侧。
- 提交前检查 git status 和 git diff；只暂存本次相关文件，不提交凭据、录像、个人数据、node_modules 或 dist。

## 提交与合并

```powershell
git status
git add src/pose/index.ts
git commit -m "feat: implement pose lifecycle"
git push -u origin feature/pose
```

创建 PR，说明行为变化、文件范围、接口影响和测试结果。至少另一名成员审核，lint/test/build 通过后合并。每天集成小任务，不等到最后一天。公共接口改动应先合并、通知团队，再分别适配消费者。

## 同步 main

先提交本地改动，或明确保存到 stash 并确认保存成功；有未保存工作时不要直接切分支或合并。

```powershell
git switch main
git pull --ff-only origin main
git switch feature/pose
git merge main
```

若有冲突，使用 git status 定位，联系文件负责人，逐处确认并删除冲突标记；不能直接用 ours/theirs 掩盖差异。运行 npm ci、npm run lint、npm test、npm run build，通过后提交冲突解决结果。不要强推或 reset --hard。旧分支合并完成后，下项任务从最新 main 新建。

仓库保护规则可由组长后续设置为要求 PR 审核与检查；初始化不会更改远端权限或保护设置。
