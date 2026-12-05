import type { ReliabilityEvaluator } from '../types';

export const createReliabilityEvaluator = (): ReliabilityEvaluator => ({
  evaluate: () => ({ status: 'invalid', score: null, reasons: ['可信评价尚未接入'] }),
  reset() {},
});
