import type { Landmark, ReliabilityEvaluator, ReliabilityResult } from '../types';

/** Provisional engineering thresholds, pending validation with real camera sessions. */
export interface ReliabilityOptions {
  requiredLandmarkIndices: readonly number[];
  minVisibility: number;
  maxGapMs: number;
  maxSpeedDiagonalsPerSecond: number;
  minJumpDiagonals: number;
}

const defaults: Omit<ReliabilityOptions, 'requiredLandmarkIndices'> = {
  minVisibility: 0.5,
  maxGapMs: 500,
  maxSpeedDiagonalsPerSecond: 2.5,
  minJumpDiagonals: 0.02,
};

type Sample = { timestampMs: number; width: number; height: number; points: Landmark[] };
const result = (status: ReliabilityResult['status'], reasons: string[]): ReliabilityResult =>
  ({ status, score: null, reasons });

function isLandmarkIndexList(
  input: readonly number[] | Partial<ReliabilityOptions>,
): input is readonly number[] {
  return Array.isArray(input);
}

export function createReliabilityEvaluator(
  input: readonly number[] | Partial<ReliabilityOptions> = {},
): ReliabilityEvaluator {
  const options = isLandmarkIndexList(input) ? { requiredLandmarkIndices: input } : input;
  const config = { ...defaults, ...options };
  const indices = config.requiredLandmarkIndices === undefined
    ? undefined
    : [...new Set(config.requiredLandmarkIndices)];
  const badIndices = indices !== undefined &&
    (indices.length === 0 || indices.some(index => !Number.isInteger(index) || index < 0 || index >= 33));
  const badConfig = badIndices ||
    !Number.isFinite(config.minVisibility) || config.minVisibility < 0 || config.minVisibility > 1 ||
    !Number.isFinite(config.maxGapMs) || config.maxGapMs <= 0 ||
    !Number.isFinite(config.maxSpeedDiagonalsPerSecond) || config.maxSpeedDiagonalsPerSecond <= 0 ||
    !Number.isFinite(config.minJumpDiagonals) || config.minJumpDiagonals < 0;
  let previous: Sample | undefined;
  let lastTimestamp: number | undefined;
  let recovering = false;
  const interrupt = () => { previous = undefined; recovering = true; };

  return {
    evaluate(frame) {
      if (badConfig) return result('invalid', ['可信评价配置非法：请检查必需点索引和阈值']);
      // A uses null for no newly processed frame. Do not advance or clear the baseline.
      // Existing public contract tests require an invalid result for null; D must not count it as a sampled frame.
      if (frame === null) return result('invalid', ['未取得新推理帧']);
      const { timestampMs, imageWidth: width, imageHeight: height, landmarks } = frame;
      if (!Number.isFinite(timestampMs) || timestampMs < 0 ||
          (lastTimestamp !== undefined && timestampMs <= lastTimestamp)) {
        interrupt();
        return result('invalid', ['帧时间戳非法、重复或倒退']);
      }
      lastTimestamp = timestampMs;
      if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
        interrupt();
        return result('invalid', ['图像宽高非法']);
      }
      if (!Array.isArray(landmarks) || landmarks.length === 0) {
        interrupt();
        return result('invalid', ['已处理帧无有效人体关键点']);
      }
      if (indices === undefined) return result('invalid', ['未提供当前练习的必需关键点配置']);

      const invalid: string[] = [];
      const limited: string[] = [];
      const points: Landmark[] = [];
      for (const index of indices) {
        const point = landmarks[index];
        if (!point) { invalid.push(`必需关键点 ${index} 缺失`); continue; }
        const { x, y, z, visibility } = point;
        if (![x, y, z].every(Number.isFinite)) { invalid.push(`关键点 ${index} 坐标非法`); continue; }
        if (visibility !== undefined && (!Number.isFinite(visibility) || visibility < 0 || visibility > 1)) {
          invalid.push(`关键点 ${index} 可见度非法`); continue;
        }
        if (visibility === undefined) limited.push(`关键点 ${index} 可见度缺省`);
        else if (visibility < config.minVisibility) limited.push(`关键点 ${index} 可见度不足`);
        if (x < 0 || x > 1 || y < 0 || y > 1) limited.push(`关键点 ${index} 位于图像边界外`);
        points.push({ x, y, z, visibility });
      }
      if (invalid.length || limited.length) {
        interrupt();
        return result(invalid.length ? 'invalid' : 'limited', [...invalid, ...limited]);
      }
      const current: Sample = { timestampMs, width, height, points };
      if (!previous) {
        previous = current;
        if (recovering) {
          recovering = false;
          return result('limited', ['跟踪恢复：已重建连续性基准，等待下一帧']);
        }
        return result('reliable', []);
      }
      const deltaMs = timestampMs - previous.timestampMs;
      if (deltaMs > config.maxGapMs || width !== previous.width || height !== previous.height) {
        const reason = deltaMs > config.maxGapMs ? '帧间隔过长：已重建连续性基准' : '图像尺寸变化：已重建连续性基准';
        previous = current;
        return result('limited', [reason]);
      }
      const diagonal = Math.hypot(width, height);
      for (let i = 0; i < points.length; i++) {
        // Scale before computing distance; z is relative depth, not a physical distance.
        const distance = Math.hypot((points[i].x - previous.points[i].x) * (width / diagonal),
          (points[i].y - previous.points[i].y) * (height / diagonal));
        if (distance > config.minJumpDiagonals && distance / (deltaMs / 1000) > config.maxSpeedDiagonalsPerSecond) {
          limited.push(`关键点 ${indices[i]} 帧间坐标明显跳变`);
        }
      }
      if (limited.length) {
        interrupt(); // Never use the suspect frame as the next baseline.
        return result('limited', limited);
      }
      previous = current;
      return result('reliable', []);
    },
    reset() {
      previous = undefined;
      lastTimestamp = undefined;
      recovering = false;
    },
  };
}
