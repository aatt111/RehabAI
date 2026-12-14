import { describe, expect, it } from 'vitest';
import { resolveAngleTarget } from '../../src/analysis/angleTarget';
import { createLiveAngleFeedback } from '../../src/analysis/liveAngleFeedback';
import { raiseCountEntryDeg } from '../../src/motion';
import type { MotionStage } from '../../src/types';

const frame = (timeMs: number, left: number | null, right: number | null, stage: MotionStage = 'raising') =>
  ({ timeMs, left, right, stage });

describe('live bilateral angle feedback', () => {
  it('uses the live count threshold unless a valid exercise target is configured', () => {
    const counting = resolveAngleTarget();
    expect(counting).toEqual({ degrees: raiseCountEntryDeg, source: 'counting' });
    expect(resolveAngleTarget(NaN)).toEqual(counting);
    const live = createLiveAngleFeedback(counting);
    expect(live(frame(0, 72, 62))?.remaining).toEqual([0, 8]);
    expect(live(frame(180, 72, 62))?.instruction).toBe('左臂已进入计次区，右臂再抬一点');
    const guided = createLiveAngleFeedback(resolveAngleTarget(80));
    guided(frame(0, 72, 62, 'holding'));
    expect(guided(frame(180, 72, 62, 'holding'))).toMatchObject({
      remaining: [8, 18], instruction: '右臂距指导目标更远，双臂继续抬起',
    });
  });

  it('updates numbers immediately and holds words through brief threshold or side changes', () => {
    const live = createLiveAngleFeedback(resolveAngleTarget(80));
    expect(live(frame(0, 74, 68))?.instruction).toBe('');
    const stable = live(frame(180, 74, 68))!.instruction;
    expect(stable).toContain('右臂距指导目标更远');
    expect(live(frame(210, 61, 76))).toMatchObject({ remaining: [19, 4], instruction: stable });
    expect(live(frame(240, 80, 82))?.instruction).toBe(stable);
    expect(live(frame(280, 74, 69))?.instruction).toBe(stable);
    expect(live(frame(400, 80, 82))?.instruction).toBe(stable);
    expect(live(frame(580, 81, 82))?.instruction).toBe('双臂已达到指导目标');
  });

  it('clears raising advice on descent, on invalid angles, and after a frame gap', () => {
    const live = createLiveAngleFeedback(resolveAngleTarget());
    live(frame(0, 55, 60));
    expect(live(frame(180, 55, 60))?.instruction).toContain('左臂');
    expect(live(frame(200, 55, 60, 'returning'))).toMatchObject({ remaining: null, instruction: '' });
    expect(live(frame(300, 58, 66))?.instruction).toBe('');
    expect(live(frame(480, 61, 66))?.instruction).toContain('左臂');
    expect(live(frame(510, null, 66))).toBeUndefined();
    expect(live(frame(550, 65, 62))).toMatchObject({ angles: [65, 62], instruction: '' });
    expect(live(frame(730, 65, 62))?.instruction).toContain('右臂');
    expect(live(frame(1200, 68, 67))?.instruction).toBe('');
  });
});
