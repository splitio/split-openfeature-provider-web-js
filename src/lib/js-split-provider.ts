/* eslint-disable @typescript-eslint/no-unused-vars */
import {
  EvaluationContext,
  Provider,
  ResolutionDetails,
  ParseError,
  JsonValue,
  Logger,
  ProviderEvents,
  OpenFeatureEventEmitter,
  TrackingEventDetails,
} from "@openfeature/web-sdk";
import type SplitIO from "@splitsoftware/splitio-browserjs/types/splitio";

import { bucketingKeyWarning, toSplitKey, transformContext } from "./context";
import { attachSplitReadyHandlers, attachSplitUpdateHandler } from "./events";
import { evaluateTreatment } from "./evaluation";
import { parseBooleanTreatment, parseValidJsonObject, parseValidNumber } from "./parsers";

export class OpenFeatureSplitProvider implements Provider {
  metadata = { name: "split" };

  private client: SplitIO.IBrowserClient;
  private factory: SplitIO.IBrowserSDK;
  private trafficType: string;
  /** Readiness of the bound client (rejects if it timed out). */
  private ready: Promise<void> = Promise.resolve();
  public events = new OpenFeatureEventEmitter();

  constructor(splitFactory: SplitIO.IBrowserSDK) {
    this.trafficType = 'user';
    this.factory = splitFactory;
    this.client = splitFactory.client();
  }

  /**
   * Warn through the Split SDK logger, so it follows the SDK log settings (`debug`, `factory.Logger`).
   * `settings.log` is internal: the public typings only expose `factory.Logger`, which has no `warn`.
   */
  private warn(message: string): void {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (this.factory as any).settings?.log?.warn?.(`[${this.metadata.name}-openfeature] ${message}`);
  }

  /** Warn once per context set; evaluations reuse the context and would repeat it. */
  private warnIfBucketingKeyIgnored(context: EvaluationContext): void {
    const warning = bucketingKeyWarning(context);
    if (warning) this.warn(warning);
  }

  async initialize(context?: EvaluationContext): Promise<void> {
    if (context) this.warnIfBucketingKeyIgnored(context);
    // Apply the context set before the provider. The SDK returns the factory client for the factory key.
    const key = context && toSplitKey(transformContext(context, this.trafficType));
    if (key) this.client = this.factory.client(key);

    this.ready = new Promise<void>((resolve, reject) => {
      try {
        attachSplitReadyHandlers(
          this.client,
          this.events,
          { onSdkReady: resolve as () => void, onSdkTimedOut: reject },
          this.metadata.name
        );
        attachSplitUpdateHandler(this.client, this.events, this.metadata.name);
      } catch {
        reject();
      }
    });
    await this.ready;
  }

  onContextChange(oldContext: EvaluationContext, newContext: EvaluationContext): Promise<void> {
    this.warnIfBucketingKeyIgnored(newContext);
    const { trafficType: newTrafficType } = newContext;

    this.trafficType =
      newTrafficType && newTrafficType !== this.trafficType
        ? (newTrafficType as string)
        : this.trafficType;

    const oldConsumer = transformContext(oldContext, this.trafficType);
    const newConsumer = transformContext(newContext, this.trafficType);
    const newKey = toSplitKey(newConsumer);
    const keyChanged =
      newConsumer.targetingKey !== oldConsumer.targetingKey ||
      newConsumer.bucketingKey !== oldConsumer.bucketingKey;

    if (!newKey || !keyChanged) {
      // Same client: OpenFeature marks the provider READY when this resolves, so wait if it is still loading
      // (a timeout during that load must still surface as ERROR). If it already timed out, that was reported
      // and this.ready stays rejected, so resolve instead of moving the provider to ERROR on a no-key change.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { isReady, hasTimedout } = (this.client as any).__getStatus();
      return isReady || hasTimedout ? Promise.resolve() : this.ready;
    }

    this.client = this.factory.client(newKey);
    this.ready = new Promise((resolve, reject) => {
      const emitContextChange = () => {
        this.events.emit(ProviderEvents.ConfigurationChanged);
        resolve();
      };
      attachSplitReadyHandlers(
        this.client,
        this.events,
        { onSdkReady: emitContextChange, onSdkTimedOut: reject },
        this.metadata.name
      );
      attachSplitUpdateHandler(this.client, this.events, this.metadata.name);
    });
    return this.ready;
  }

  resolveBooleanEvaluation(
    flagKey: string,
    _: boolean,
    context: EvaluationContext,
    _logger: Logger
  ): ResolutionDetails<boolean> {
    const details = evaluateTreatment(
      this.client,
      flagKey,
      transformContext(context, this.trafficType)
    );
    const value = parseBooleanTreatment(details.value);
    return { ...details, value };
  }

  resolveStringEvaluation(
    flagKey: string,
    _: string,
    context: EvaluationContext,
    _logger: Logger
  ): ResolutionDetails<string> {
    return evaluateTreatment(
      this.client,
      flagKey,
      transformContext(context, this.trafficType)
    );
  }

  resolveNumberEvaluation(
    flagKey: string,
    _: number,
    context: EvaluationContext,
    _logger: Logger
  ): ResolutionDetails<number> {
    const details = evaluateTreatment(
      this.client,
      flagKey,
      transformContext(context, this.trafficType)
    );
    return { ...details, value: parseValidNumber(details.value) };
  }

  resolveObjectEvaluation<U extends JsonValue>(
    flagKey: string,
    _: U,
    context: EvaluationContext,
    _logger: Logger
  ): ResolutionDetails<U> {
    const details = evaluateTreatment(
      this.client,
      flagKey,
      transformContext(context, this.trafficType)
    );
    return { ...details, value: parseValidJsonObject<U>(details.value) };
  }

  track(
    trackingEventName: string,
    context: EvaluationContext,
    details: TrackingEventDetails
  ): void {
    if (trackingEventName == null || trackingEventName === '') {
      throw new ParseError('Missing eventName, required to track');
    }
    const { trafficType } = transformContext(context, this.trafficType);
    let value: unknown;
    let properties: SplitIO.Properties = {};
    if (details != null) {
      if (details.value != null) value = details.value;
      if (details.properties != null) {
        properties = details.properties as SplitIO.Properties;
      }
    }
    this.client.track(trafficType, trackingEventName, value as number | undefined, properties);
  }

  async onClose?(): Promise<void> {
    return this.factory.destroy();
  }
}
