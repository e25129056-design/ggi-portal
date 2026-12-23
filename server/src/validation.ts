import { z } from 'zod';
import { Counter } from './models.js';

/**
 * Validates that a URL uses only safe schemes or approved local relative paths.
 * Blocks javascript:, vbscript:, data:, and arbitrary protocol-relative URLs.
 */
export function isSafeUrl(raw: string): boolean {
  const value = String(raw || '').trim();
  if (!value) return true;
  if (value.startsWith('/api/uploads/') || value.startsWith('/assets/')) {
    return !value.includes('..') && !value.includes('\\');
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const safeUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine((v) => isSafeUrl(v), { message: 'URL must use http(s) or an approved /api/uploads/ or /assets/ path.' });

export const optionalSafeUrlSchema = safeUrlSchema.optional();

/**
 * Ensures a numeric sequence counter is at least as high as the maximum existing
 * sequence number found in matching IDs (e.g. GGI-2026-00012 -> 12).
 * Prevents duplicate key collisions after migrations, manual imports, or restarts.
 */
export async function nextUniqueSequence(
  counterId: string,
  existingIds: string[],
  prefixRegex: RegExp
): Promise<number> {
  let maxExisting = 0;
  for (const rawId of existingIds) {
    const match = prefixRegex.exec(String(rawId || ''));
    if (match?.[1]) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxExisting) maxExisting = n;
    }
  }
  const current: any = await Counter.findById(counterId);
  const currentVal = Number(current?.value || 0);
  if (currentVal < maxExisting) {
    await Counter.findOneAndUpdate(
      { _id: counterId },
      { $set: { value: maxExisting } },
      { upsert: true, new: true }
    );
  }
  const updated: any = await Counter.findOneAndUpdate(
    { _id: counterId },
    { $inc: { value: 1 } },
    { upsert: true, new: true }
  );
  return Math.max(Number(updated?.value || 1), maxExisting + 1);
}
