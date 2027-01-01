import { createPulldownAnalyzer, pullConfig } from '../motion/pulldown';
import { createPullQuality } from '../reliability/pulldown';
import { distance } from '../pose/framing';
import type { PracticeTracker } from './tracking';

export function createPullTracker(required: readonly number[], trial = false): PracticeTracker {
  const evaluate = createPullQuality(required);
  let analyzer = createPulldownAnalyzer();
  let calibrated = false, interrupted = false;
  let referenceWidth: number | undefined;
  let wasReady = false;
  function skipTrial() {
    trial = false;
    referenceWidth = undefined;
    wasReady = false;
    analyzer = createPulldownAnalyzer();
  }
  return {
    skipTrial,
    update(frame) {
      const { reliability, armQuality, suppressWrist, measured, guide, hint } = evaluate(frame, referenceWidth);
      const step = analyzer.update(frame.timestampMs, measured, reliability.status);
      const { motion } = step;
      // Keep one unit of distance throughout a cycle. Sudden changes in
      // projected shoulder width must not amplify vertical wrist travel.
      if (motion.stage === 'unknown') referenceWidth = undefined;
      if (motion.stage === 'ready' && !wasReady && motion.valid) referenceWidth = distance(frame, 11, 12);
      wasReady = motion.stage === 'ready';
      const missing = !motion.valid;
      const recovered = interrupted && !missing;
      const newlyLost = !interrupted && missing;
      interrupted = missing;
      if (!trial && motion.stage === 'ready') calibrated = true;
      const trialDone = trial && motion.repCount > 0;
      if (trialDone) skipTrial();
      const placement = guide ?? (motion.stage === 'unknown' ? (step.settling ? 'steady' : 'lower') :
        trial ? (motion.stage === 'holding' || motion.stage === 'returning' ? 'return' : 'trial') : undefined);
      return {
        motion: trialDone ? { ...motion, repCount: 0 } : motion,
        reliability, angleQuality: reliability, armQuality, suppressWrist,
        state: missing ? (motion.stage === 'unknown' ? 'LOST' : 'TEMPORARILY_LOST') : 'TRACKING',
        guide: trialDone ? 'steady' : placement, trial, calibrated,
        aspect: frame.imageWidth / frame.imageHeight, readyMaxDeg: pullConfig.ready,
        hint: hint || step.hint, cancelled: step.cancelled, recovered, interrupted: newlyLost,
      };
    },
  };
}
