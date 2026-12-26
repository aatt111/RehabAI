import type { BilateralResult } from '../motion';
import type { Framing } from '../pose/framing';
import type { Tracking } from '../session/tracking';
import type { MotionStage } from '../types';

// UX timing parameters, in milliseconds. They do not participate in tracking or counting.
export const coachingTiming = {
  placementMs: 220,
  interruptionMs: 260,
  minimumMs: 450,
  recoveryMs: 400,
  recoveryDisplayMs: 850,
  warningCooldownMs: 1600,
  progressWindowMs: 2400,
  goalWindowMs: 5000,
  progressEvery: 5,
};

export const phaseLabels: Record<MotionStage, string> = {
  unknown: '回到起点', ready: '准备就绪', raising: '抬起中', holding: '到达高点', returning: '放下中',
};

const stageInstructions: Record<MotionStage, string> = {
  unknown: '把双臂放回身体两侧。',
  ready: '准备好了，慢慢抬起双臂。',
  raising: '慢慢向两侧抬起双臂。',
  holding: '双臂已进入计次区，可以平稳放下。',
  returning: '平稳地把双臂放回身体两侧。',
};

const framingInstructions: Record<Framing, string> = {
  empty: '请站到镜头前，让我看到你。',
  shoulders: '调整一下站位，让双肩都进入画面。',
  hips: '调整一下镜头，让髋部也进入画面。',
  elbows: '调整一下站位，让双臂完整出现在画面中。',
  up: '肩部靠近画面上沿，把镜头稍微抬高一些。',
  down: '髋部靠近画面下沿，把镜头稍微放低一些。',
  back: '画面留给双臂的空间不多，可以稍微往后站一点。',
  left: '往画面中间站一点，给双臂留出空间。',
  right: '往画面中间站一点，给双臂留出空间。',
  ready: '站位合适，准备开始。',
  lower: '把双臂自然地放在身体两侧。',
  steady: '站位合适，保持片刻。',
  trial: '先试着向两侧抬起双臂，这次不计数。',
  return: '试抬结束，把双臂放回身体两侧。',
};

const notices = {
  background: '摄像头已暂停。返回页面后，可以继续练习。',
  disconnected: '摄像头断开了，检查连接后再继续。',
  interrupted: '暂时看不到摄像头画面，请重新开启。',
  cameraPermission: '请在浏览器里允许使用摄像头，再试一次。',
  cameraMissing: '还没找到摄像头，检查连接后再试一次。',
  cameraBusy: '摄像头暂时用不了，关掉其他使用摄像头的应用后再试。',
  startupFailed: '摄像头暂时没准备好，请重新开启。',
  noData: '这次没能记录到练习。调整一下站位，再试一次。',
  saveFailed: '报告暂时没保存。检查浏览器存储空间，再点「结束练习」。',
} as const;
export type CoachNotice = keyof typeof notices;
type Mode = 'idle' | 'opening' | 'running' | 'paused' | 'saving' | 'sample' | 'sample-loading';

export type CoachPrompt = {
  id: string;
  text: string;
  priority: 0 | 1 | 2 | 3 | 4 | 5;
  urgent?: boolean;
  scope?: MotionStage;
};

type Messages = Partial<Record<Mode | CoachNotice, string>>;
export function lifecyclePrompt(mode: Mode, notice?: CoachNotice, copy: Messages = {}): CoachPrompt {
  if (notice) return { id: notice, text: copy[notice] ?? notices[notice], priority: 0 };
  const messages: Record<Mode, string> = {
    idle: '面对镜头站好，给双臂留出展开的空间。',
    opening: '正在准备摄像头。如有权限提示，请选择允许。',
    running: '请站到镜头前，让我看到你。',
    paused: '次数已保留。继续前，先把双臂放回身体两侧。',
    saving: '练习结束，正在整理你的练习数据。',
    sample: '跟着示范观察双臂怎样抬起和放下。',
    'sample-loading': '正在准备动作示范。',
  };
  return { id: mode, text: copy[mode] ?? messages[mode], priority: 2 };
}

export interface CoachFrame {
  hint?: string;
  now: number;
  state: Tracking;
  guide?: Framing;
  position?: Framing;
  present: boolean;
  motion: Pick<BilateralResult, 'stage' | 'valid' | 'waitingFor' | 'outOfSync'>;
  wrist: readonly boolean[];
  angleCue?: string;
  guidanceRemaining?: boolean;
  count: number;
}

const noPerson: CoachPrompt = { id: 'no-person', text: framingInstructions.empty, priority: 0 };
const interrupted: CoachPrompt = { id: 'unclear', text: '暂时没看清你的动作，已完成的次数会保留。', priority: 0 };
const recover: CoachPrompt = { id: 'recovered', text: '好了，可以继续练习。', priority: 2 };

function trackingPrompt(frame: CoachFrame): CoachPrompt | undefined {
  if (!frame.present) return { ...noPerson, urgent: frame.state === 'LOST' && !frame.guide };
  const placement = frame.guide ?? frame.position;
  if (placement && !['ready', 'lower', 'trial', 'return', 'steady'].includes(placement)) {
    const lost = frame.state === 'LOST' && !frame.guide;
    return { id: `frame-${placement}`, text: framingInstructions[placement], priority: lost ? 0 : 1, urgent: lost };
  }
  if (frame.motion.outOfSync) return undefined;
  if (!frame.guide && frame.state === 'LOST') {
    return { id: 'restart', text: '暂时没看清，请把双臂放回身体两侧再继续。', priority: 0, urgent: true };
  }
  if (frame.state === 'TEMPORARILY_LOST' || frame.state === 'RECOVERING') return interrupted;
  if (frame.state === 'DEGRADED' && frame.wrist.some(Boolean)) {
    const wrist = frame.wrist.every(Boolean) ? '双手手腕' : frame.wrist[0] ? '左手腕' : '右手腕';
    return { id: `wrist-${wrist}`, text: `暂时没看清${wrist}，请让手臂留在画面内。`, priority: 1 };
  }
}

function exercisePrompt({ motion, guide, angleCue, guidanceRemaining }: CoachFrame): CoachPrompt {
  if (guide) return { id: `frame-${guide}`, text: framingInstructions[guide], priority: 2 };
  const arm = motion.waitingFor === 'left' ? '左臂' : '右臂';
  if (motion.outOfSync) {
    return { id: 'out-of-sync', text: `${arm}没跟上，这次未计数。把双臂放回起点，再一起抬起。`,
      priority: 2, urgent: true, scope: motion.stage };
  }
  const stage = motion.valid ? motion.stage : 'unknown';
  if (angleCue && (stage === 'raising' || (stage === 'holding' && guidanceRemaining))) {
    return { id: 'angle', text: angleCue, priority: 3, scope: stage };
  }
  if (stage === 'returning' && motion.waitingFor) {
    return { id: 'return-arm', text: `把${arm}也放回身体侧边。`, priority: 2, scope: stage };
  }
  return { id: stage, text: stageInstructions[stage], priority: stage === 'ready' ? 5 : 2, scope: stage };
}

export interface CoachStrategy {
  tracking: typeof trackingPrompt;
  exercise: typeof exercisePrompt;
  messages: Messages;
}
export const raiseCoach: CoachStrategy = { tracking: trackingPrompt, exercise: exercisePrompt, messages: {} };

export function createLiveCoach(initialCount = 0, target?: number, strategy = raiseCoach) {
  let shown: { prompt: CoachPrompt; since: number } | undefined;
  let pending: { id: string; since: number } | undefined;
  const warningEnded = new Map<string, number>();
  let stableSince: number | undefined;
  let recoveredUntil = -Infinity;
  let progress: { prompt: CoachPrompt; until: number } | undefined;
  let previousCount = initialCount;

  function show(prompt: CoachPrompt, now: number) {
    if (shown?.prompt.id !== prompt.id || shown.prompt.text !== prompt.text) {
      if (shown && shown.prompt.priority < 2) warningEnded.set(shown.prompt.id, now);
      if (shown?.prompt === progress?.prompt) progress = undefined;
      shown = { prompt, since: now };
    }
    return shown.prompt;
  }

  return {
    interrupt(now: number) {
      pending = undefined;
      stableSince = undefined;
      recoveredUntil = -Infinity;
      return show({ ...interrupted, urgent: true }, now);
    },
    update(frame: CoachFrame) {
      const { now, count } = frame;
      const base = strategy.exercise(frame);
      const issue = strategy.tracking(frame);
      const reached = target !== undefined && previousCount < target && count >= target;
      if (reached || (count > previousCount && count % coachingTiming.progressEvery === 0 && (!target || count < target))) {
        const text = reached ? `完成了 ${target} 次，达到本次目标。`
          : target ? `已完成 ${count} 次，还剩 ${target - count} 次。` : `已完成 ${count} 次。`;
        progress = { prompt: { id: reached ? 'goal' : 'progress', text, priority: 4, scope: 'ready' },
          until: now + (reached ? coachingTiming.goalWindowMs : coachingTiming.progressWindowMs) };
      }
      previousCount = count;

      if (issue) {
        if (pending?.id !== issue.id) pending = { id: issue.id, since: now };
        stableSince = undefined;
        recoveredUntil = -Infinity;
        const debounce = issue.priority === 0 ? coachingTiming.interruptionMs : coachingTiming.placementMs;
        const cooled = now - (warningEnded.get(issue.id) ?? -Infinity) >= coachingTiming.warningCooldownMs;
        if (issue.urgent || shown?.prompt.id === issue.id || (cooled && now - pending.since >= debounce)) {
          return show(issue, now);
        }
        // Do not introduce a fresh action cue based on unconfirmed tracking.
        if (shown && (!shown.prompt.scope || shown.prompt.scope === base.scope)) return shown.prompt;
        return show(lifecyclePrompt('running', undefined, strategy.messages), now);
      }

      pending = undefined;
      if (shown && shown.prompt.priority < 2) {
        const canContinue = !frame.guide && frame.motion.valid;
        stableSince ??= now;
        if ((frame.guide || canContinue) && now - stableSince < coachingTiming.recoveryMs) return shown.prompt;
        if (shown.prompt.priority === 0 && canContinue) recoveredUntil = now + coachingTiming.recoveryDisplayMs;
        stableSince = undefined;
      }

      const progressPrompt = base.scope === 'ready' && progress && now < progress.until ? progress.prompt : undefined;
      const next = !base.urgent && now < recoveredUntil ? recover : (progressPrompt ?? base);
      if (!next.urgent && shown && shown.prompt.priority >= 2 && shown.prompt.scope === next.scope &&
        now - shown.since < coachingTiming.minimumMs && next.priority >= shown.prompt.priority) return shown.prompt;
      return show(next, now);
    },
  };
}
