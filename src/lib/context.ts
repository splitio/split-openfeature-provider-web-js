import type { EvaluationContext } from "@openfeature/web-sdk";
import type SplitIO from "@splitsoftware/splitio-browserjs/types/splitio";
import type { Consumer } from "./types";

/** Split SDK limit for key values. */
const KEY_MAX_LENGTH = 250;

/** Trimmed bucketing key, or undefined when it cannot be used. */
function readBucketingKey(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const bucketingKey = value.trim();
  return bucketingKey && bucketingKey.length <= KEY_MAX_LENGTH ? bucketingKey : undefined;
}

/**
 * Transform OpenFeature evaluation context into a consumer object for the Split API.
 * `bucketingKey` is reserved: it is never forwarded as an attribute.
 */
export function transformContext(
  context: EvaluationContext,
  defaultTrafficType: string
): Consumer {
  const { targetingKey, bucketingKey, trafficType: ttVal, ...attributes } = context;
  const trafficType =
    ttVal != null && typeof ttVal === 'string' && ttVal.trim() !== ''
      ? ttVal
      : defaultTrafficType;
  return {
    targetingKey,
    bucketingKey: readBucketingKey(bucketingKey),
    trafficType,
    attributes: JSON.parse(JSON.stringify(attributes)),
  };
}

/** Split key for a consumer: `{ matchingKey, bucketingKey }` or the targeting key alone. */
export function toSplitKey({ targetingKey, bucketingKey }: Consumer): SplitIO.SplitKey | undefined {
  if (!targetingKey) return undefined;
  return bucketingKey ? { matchingKey: targetingKey, bucketingKey } : targetingKey;
}
