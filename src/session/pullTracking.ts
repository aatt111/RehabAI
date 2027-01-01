import { createViewpointCheck } from '../reliability/viewpoint';
import { createPulldownAnalyzer, pullConfig } from '../motion/pulldown';
import { createPullQuality } from '../reliability/pulldown';
import { distance } from '../pose/framing';
import type { PracticeTracker } from './tracking';

export function createPullTracker(required: readonly number[], trial = false): PracticeTracker {
  const viewpoint = createViewpointCheck();
  const evaluate = createPullQuality(required);
  let analyzer = createPulldownAnalyzer();
  let calibrated = false, interrupted = false;
  let referenceWidth: number | undefined;
  let size = '';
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
      const { severe, reliability, armQuality, suppressWrist, measured, guide, hint } = evaluate(frame, referenceWidth);
      const dimensions = frame.imageWidth + 'x' + frame.imageHeight;
      const resized = !!size && size !== dimensions;
      size = dimensions;
      const angleQuality = { ...reliability, reasons: [...reliability.reasons] };
      const shifted = !!referenceWidth && reliability.status === 'reliable' && viewpoint(frame, false);
      if (shifted) {
        angleQuality.status = 'limited';
        angleQuality.reasons.push('肩线与起点差异过大');
      }
      const step = analyzer.update(frame.timestampMs, measured, angleQuality.status, severe || resized);
      const { motion } = step;
      // Keep one unit of distance throughout a cycle. Sudden changes in
      // projected shoulder width must not amplify vertical wrist travel.
      if (motion.stage === 'unknown') referenceWidth = undefined;
      if (motion.stage === 'ready' && !wasReady && motion.valid) {
        referenceWidth = distance(frame, 11, 12);
        viewpoint(frame, true);
      }
      wasReady = motion.stage === 'ready';
      const missing = !motion.valid;
      const recovered = interrupted && !missing && motion.stage !== 'unknown';
      const newlyLost = !interrupted && missing;
      interrupted = missing;
      if (!trial && motion.stage === 'ready') calibrated = true;
      const trialDone = trial && motion.repCount > 0;
      if (trialDone) skipTrial();
      const placement = guide ?? (motion.stage === 'unknown' ? (step.settling ? 'steady' : 'lower') :
        trial ? (motion.stage === 'holding' || motion.stage === 'returning' ? 'return' : 'trial') : undefined);
      return {
        motion: trialDone ? { ...motion, repCount: 0 } : motion,
        reliability, angleQuality, armQuality, suppressWrist,
        state: missing ? (motion.stage === 'unknown' ? 'LOST' : 'TEMPORARILY_LOST') : 'TRACKING',
        guide: trialDone ? 'steady' : placement, trial, calibrated,
        aspect: frame.imageWidth / frame.imageHeight, readyMaxDeg: pullConfig.ready,
        hint: shifted ? '肩线变化较大，计数暂停，请检查正面机位。' : hint || step.hint, cancelled: step.cancelled, recovered, interrupted: newlyLost,
      };
    },
  };
}
