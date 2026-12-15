import { describe, expect, it } from 'vitest';
import { coachingTiming, createLiveCoach, lifecyclePrompt } from '../../src/coaching/live';

type Frame = Parameters<ReturnType<typeof createLiveCoach>['update']>[0];
const ready: Frame['motion'] = { stage: 'ready', valid: true, waitingFor: null, outOfSync: false };

function frame(now: number, overrides: Partial<Frame> = {}): Frame {
  return { now, state: 'TRACKING', present: true, motion: ready, wrist: [], count: 0, ...overrides };
}

describe('live coach', () => {
  it('waits out a short missing-person sample before showing persistent absence', () => {
    const coach = createLiveCoach();
    const missing = { present: false, guide: 'empty', motion: { ...ready, valid: false } } as const;
    expect(coach.update(frame(0)).id).toBe('ready');
    expect(coach.update(frame(40, { ...missing, motion: ready })).priority).not.toBe(0);
    expect(coach.update(frame(100)).id).toBe('ready');
    coach.update(frame(200, missing));
    expect(coach.update(frame(200 + coachingTiming.interruptionMs - 1, missing)).priority).not.toBe(0);
    expect(coach.update(frame(200 + coachingTiming.interruptionMs, missing))).toMatchObject({ id: 'no-person', priority: 0 });
  });

  it('prioritizes a visible framing problem over a correction and preempts the minimum on severe loss', () => {
    const coach = createLiveCoach();
    const competing = { guide: 'elbows', motion: { ...ready, stage: 'raising' }, angleCue: '右臂再抬一点' } as const;
    coach.update(frame(0, competing));
    expect(coach.update(frame(coachingTiming.placementMs, competing))).toMatchObject({ priority: 1, id: 'frame-elbows' });
    expect(coach.update(frame(240, { ...competing, guide: undefined, state: 'LOST', present: false })))
      .toMatchObject({ id: 'no-person', priority: 0 });
  });

  it('keeps a confirmed warning through unstable recovery and requires continuous valid tracking', () => {
    const coach = createLiveCoach();
    expect(coach.interrupt(500).priority).toBe(0);
    expect(coach.update(frame(600)).id).toBe('unclear');
    expect(coach.update(frame(680, { state: 'RECOVERING' })).id).toBe('unclear');
    expect(coach.update(frame(700)).id).toBe('unclear');
    expect(coach.update(frame(700 + coachingTiming.recoveryMs - 1)).id).toBe('unclear');
    expect(coach.update(frame(700 + coachingTiming.recoveryMs)).id).toBe('recovered');
    expect(coach.update(frame(700 + coachingTiming.recoveryMs + coachingTiming.recoveryDisplayMs)).id).toBe('ready');
  });

  it('does not replay a wrist warning during its cooldown but shows a continuing issue after it expires', () => {
    const coach = createLiveCoach();
    const wrist = { state: 'DEGRADED', wrist: [false, true] } as const;
    coach.update(frame(0, wrist));
    expect(coach.update(frame(250, wrist)).text).toContain('右手腕');
    coach.update(frame(300));
    expect(coach.update(frame(700)).id).toBe('ready');
    coach.update(frame(750, wrist));
    expect(coach.update(frame(1100, wrist)).id).toBe('ready');
    expect(coach.update(frame(700 + coachingTiming.warningCooldownMs, wrist)).text).toContain('右手腕');
  });

  it('keeps stage text readable through rapid cue changes and replaces a raising cue when lowering starts', () => {
    const coach = createLiveCoach();
    const raising = { ...ready, stage: 'raising' } as const;
    coach.update(frame(0, { motion: raising }));
    expect(coach.update(frame(100, { motion: raising, angleCue: '右臂再抬一点' })).id).toBe('raising');
    expect(coach.update(frame(180, { motion: raising, angleCue: '左臂再抬一点' })).id).toBe('raising');
    expect(coach.update(frame(coachingTiming.minimumMs, { motion: raising, angleCue: '右臂再抬一点' })).id).toBe('angle');
    expect(coach.update(frame(480, { motion: { ...ready, stage: 'returning' }, angleCue: '右臂再抬一点' })).id).toBe('returning');
  });

  it('announces progress and goal once, preserves count on resume and preempts milestones on a severe interruption', () => {
    const coach = createLiveCoach(4, 10);
    expect(coach.update(frame(0, { count: 5 })).text).toBe('已完成 5 次，还剩 5 次。');
    expect(coach.update(frame(1000, { count: 9 })).id).not.toBe('goal');
    expect(coach.update(frame(1800, { count: 10 })).id).toBe('goal');
    expect(coach.interrupt(1810).priority).toBe(0);
    const resumed = createLiveCoach(10, 10);
    expect(resumed.update(frame(0, { count: 10 })).id).not.toBe('goal');
    expect(createLiveCoach().update(frame(0)).id).toBe('ready');
    expect(lifecyclePrompt('saving').text).toBe('练习结束，正在整理你的练习数据。');
  });
});
