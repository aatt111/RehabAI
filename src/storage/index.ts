import type { SessionRepository, SessionSummary } from '../types';
import { restoreAnalysis } from '../analysis/restore';

const key = 'rehabai.sessions.v1';

function read(): SessionSummary[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is SessionSummary => typeof item === 'object' && item !== null &&
      typeof item.id === 'string' && typeof item.exerciseId === 'string' &&
      typeof item.startedAt === 'string' && typeof item.endedAt === 'string' &&
      typeof item.durationMs === 'number' && typeof item.validRepCount === 'number' &&
      typeof item.unevaluableRepCount === 'number' &&
      (item.reliableFrameRatio === null || typeof item.reliableFrameRatio === 'number') &&
      (item.source === 'live' || item.source === 'demo')).map(({ analysis, ...summary }) => {
        const restored = summary.source === 'live' ? restoreAnalysis(analysis) : undefined;
        return restored ? { ...summary, analysis: restored } : summary;
      });
  } catch {
    return [];
  }
}

export const createSessionRepository = (): SessionRepository => ({
  async save(summary) {
    if (summary.source !== 'live') throw new Error('演示数据不会保存到真实练习历史');
    const sessions = read().filter(item => item.id !== summary.id);
    sessions.unshift(summary);
    localStorage.setItem(key, JSON.stringify(sessions));
  },
  async list() {
    return read().sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  },
  async get(id) {
    return read().find(item => item.id === id) ?? null;
  },
});
