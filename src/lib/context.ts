import type { EvaluationContext } from "@openfeature/web-sdk";
import type SplitIO from "@splitsoftware/splitio-browserjs/types/splitio";
import type { Consumer } from "./types";

/** Split SDK limit for key values. */
const KEY_MAX_LENGTH = 250;

type BucketingKeyRead = { value?: string; reason?: string };

/** Trimmed bucketing key, or the reason it cannot be used. The reason never includes the value. */
function parseBucketingKey(value: unknown): BucketingKeyRead {
  if (value === undefined || value === null) return {};
  if (typeof value !== 'string') return { reason: 'it is not a string' };
  const bucketingKey = value.trim();
  if (!bucketingKey) return { reason: 'it is blank' };
  if (bucketingKey.length > KEY_MAX_LENGTH) return { reason: `it is longer than ${KEY_MAX_LENGTH} characters` };
  return { value: bucketingKey };
}

function readBucketingKey(value: unknown): string | undefined {
  return parseBucketingKey(value).value;
}

/**
 * Warning for a bucketingKey in the context that will not be used, or undefined when there is nothing to report.
 * Names the reason only, never the value.
 */
export function bucketingKeyWarning(context: EvaluationContext): string | undefined {
  const { value, reason } = parseBucketingKey(context.bucketingKey);
  if (reason) {
    return `bucketingKey ignored because ${reason}${context.targetingKey ? '; using the targeting key only' : ''}.`;
  }
  if (value && !context.targetingKey) return 'bucketingKey ignored because the context has no targetingKey.';
  return undefined;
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
