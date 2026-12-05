import type { MotionAnalyzer, PoseFrame, ReliabilityEvaluator } from '../types';

/** D owns orchestration: reliability must run before motion analysis. */
export function evaluateFrame(
  frame: PoseFrame | null,
  evaluator: ReliabilityEvaluator,
  analyzer: MotionAnalyzer,
) {
  const reliability = evaluator.evaluate(frame);
  const motion = analyzer.update(frame, reliability);
  return { reliability, motion };
}
