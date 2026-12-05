import type { SessionRepository } from '../types';

export const createSessionRepository = (): SessionRepository => ({
  async save() { throw new Error('正式存储尚未接入'); },
  async list() { return []; },
  async get() { return null; },
});
