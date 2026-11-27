import { OpenFeature, ProviderEvents } from '@openfeature/web-sdk';
import { SplitFactory } from '@splitsoftware/splitio-browserjs';
import { OpenFeatureSplitProvider } from '../../lib/js-split-provider';

// Context switching on one initialized provider with the real browser SDK (localhost mode):
// evaluate → add bucketingKey → evaluate → change it → remove it → blank → close.
describe('bucketingKey with the localhost browser SDK', () => {
  let impressions;
  let client;
  let events;

  beforeAll(async () => {
    impressions = [];
    const factory = SplitFactory({
      core: { authorizationKey: 'localhost', key: 'factory-key' },
      features: { my_feature: 'on' },
      impressionListener: { logImpression: (data) => impressions.push({ ...data.impression, attributes: data.attributes }) },
    });
    events = [];
    [ProviderEvents.Reconciling, ProviderEvents.ContextChanged, ProviderEvents.Error].forEach((e) =>
      OpenFeature.addHandler(e, () => events.push(e))
    );
    await OpenFeature.setContext({ targetingKey: 'u1' });
    await OpenFeature.setProviderAndWait(new OpenFeatureSplitProvider(factory));
    client = OpenFeature.getClient();
  });

  afterAll(async () => {
    await OpenFeature.close();
  });

  /** Evaluates with no invocation context and returns the impression's [keyName, bucketingKey]. */
  async function evaluate() {
    const before = impressions.length;
    const details = client.getBooleanDetails('my_feature', false);
    expect(details.errorCode).toBeUndefined();
    expect(details.value).toBe(true);
    await new Promise((r) => setTimeout(r, 0)); // the impression listener is called asynchronously
    expect(impressions.length).toBe(before + 1);
    const imp = impressions[impressions.length - 1];
    return [imp.keyName, imp.bucketingKey];
  }

  test('initial context is applied at initialize', async () => {
    expect(await evaluate()).toEqual(['u1', undefined]);
  });

  test('add, change, remove and blank bucketingKey switch the key; no Error', async () => {
    events.length = 0;
    await OpenFeature.setContext({ targetingKey: 'u1', bucketingKey: 'b1' });
    expect(await evaluate()).toEqual(['u1', 'b1']);

    await OpenFeature.setContext({ targetingKey: 'u1', bucketingKey: ' b2 ' });
    expect(await evaluate()).toEqual(['u1', 'b2']);

    await OpenFeature.setContext({ targetingKey: 'u1' });
    expect(await evaluate()).toEqual(['u1', undefined]);

    await OpenFeature.setContext({ targetingKey: 'u1', bucketingKey: 'b1' });
    expect(await evaluate()).toEqual(['u1', 'b1']);

    await OpenFeature.setContext({ targetingKey: 'u1', bucketingKey: '   ' });
    expect(await evaluate()).toEqual(['u1', undefined]);

    expect(events).not.toContain(ProviderEvents.Error);
    expect(events.filter((e) => e === ProviderEvents.ContextChanged)).toHaveLength(5);
  });

  test('over-length bucketingKey falls back to the targeting key; no Error', async () => {
    events.length = 0;
    await OpenFeature.setContext({ targetingKey: 'u2', bucketingKey: 'b'.repeat(251) });
    expect(await evaluate()).toEqual(['u2', undefined]);
    expect(events).not.toContain(ProviderEvents.Error);
  });

  test('bucketingKey is not sent as an attribute; other spellings are', async () => {
    await OpenFeature.setContext({ targetingKey: 'u1', bucketingKey: 'b1', plan: 'pro', BucketingKey: 'x' });
    expect(await evaluate()).toEqual(['u1', 'b1']);
    expect(impressions[impressions.length - 1].attributes).toEqual({ plan: 'pro', BucketingKey: 'x' });
  });
});
