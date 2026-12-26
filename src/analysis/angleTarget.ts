import { raiseCountEntryDeg } from '../motion';
import type { AngleTarget } from './types';

function validDegrees(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 180;
}

export function resolveAngleTarget(configuredDegrees?: number, countingDegrees = raiseCountEntryDeg): AngleTarget {
  return validDegrees(configuredDegrees)
    ? { degrees: configuredDegrees, source: 'guidance' }
    : { degrees: countingDegrees, source: 'counting' };
}

export function isAngleTarget(value: unknown): value is AngleTarget {
  return typeof value === 'object' && value !== null && 'degrees' in value && 'source' in value &&
    validDegrees(value.degrees) && (value.source === 'guidance' || value.source === 'counting');
}

export const targetName = (target: AngleTarget) => target.source === 'guidance' ? '指导目标' : '计次区';
export const angleShortfall = (angle: number, target: AngleTarget) => Math.max(0, target.degrees - angle);
export const displayShortfall = (value: number) => value <= 0 ? 0 : Math.max(1, Math.round(value));
