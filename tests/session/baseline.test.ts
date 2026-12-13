import { expect, it } from 'vitest';
import { createBilateralAnalyzer } from '../../src/motion';
import { createReliabilityEvaluator } from '../../src/reliability';
import { bilateralRaise } from '../../src/config';
import { evaluateFrame } from '../../src/session';
import { createPracticeTracker } from '../../src/session/raiseTracking';
import { rates, positive, negative, sequence } from './raises';

it('compares the original eight-point gate and the live tracker on identical inputs', () => {
  const required = bilateralRaise.requiredLandmarkIndices;
  const old = { correct: 0, falseCounts: 0, restartPrompts: 0, cancelled: 0 };
  const live = { ...old, interruptions: 0, recoveries: 0, alerts: 0 };
  for (const name of [...positive, ...negative])
    for (const fps of rates) {
      const e = createReliabilityEvaluator(required),
        b = createBilateralAnalyzer();
      const tracker = createPracticeTracker(required);
      const expected = positive.includes(name);
      let priorStage = 'unknown',
        priorAlert = false;
      let priorIssue = false,
        priorLost = false,
        total = 0,
        current = 0;
      for (const f of sequence(name, fps)) {
        const { motion } = evaluateFrame(f, e, b);
        const issue = !motion.valid || motion.outOfSync;
        const sample = tracker.update(f);
        const lost = sample.state === 'LOST';
        const alert =
          lost ||
          Boolean(sample.hint && ['DEGRADED', 'TEMPORARILY_LOST', 'RECOVERING'].includes(sample.state));
        if (expected) {
          if (!motion.valid && ['raising', 'holding', 'returning'].includes(priorStage)) old.cancelled++;
          if (alert && !priorAlert) live.alerts++;
          if (issue && !priorIssue) old.restartPrompts++;
          if (lost && !priorLost) live.restartPrompts++;
          if (sample.interrupted) live.interruptions++;
          if (sample.recovered) live.recoveries++;
          if (sample.cancelled) live.cancelled++;
        }
        priorAlert = alert;
        priorStage = motion.stage;
        priorIssue = issue;
        priorLost = lost;
        total = motion.repCount;
        current = sample.motion.repCount;
      }
      if (expected) {
        if (total === 1) old.correct++;
        if (current === 1) live.correct++;
      } else {
        old.falseCounts += total;
        live.falseCounts += current;
      }
    }
  expect(old).toEqual({ correct: 16, falseCounts: 0, restartPrompts: 28, cancelled: 21 });
  expect(live).toEqual({
    correct: 44,
    falseCounts: 0,
    restartPrompts: 0,
    interruptions: 12,
    recoveries: 12,
    alerts: 21,
    cancelled: 0,
  });
});
