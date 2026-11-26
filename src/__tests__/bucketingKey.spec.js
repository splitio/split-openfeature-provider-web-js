import { ProviderEvents } from '@openfeature/web-sdk';
import { OpenFeatureSplitProvider } from '../lib/js-split-provider';

const keyId = (key) => (typeof key === 'string' ? key : `${key.matchingKey}|${key.bucketingKey}`);

function makeClient() {
  return {
    __getStatus: () => ({ isReady: true }),
    Event: { SDK_READY: 'SDK_READY', SDK_READY_FROM_CACHE: 'SDK_READY_FROM_CACHE', SDK_READY_TIMED_OUT: 'SDK_READY_TIMED_OUT', SDK_UPDATE: 'SDK_UPDATE' },
    on: jest.fn(),
    getTreatmentWithConfig: jest.fn(() => ({ treatment: 'on', config: null })),
  };
}

/** Mock browser factory: one cached client per key, like the SDK. */
function makeFactory() {
  const clients = {};
  const factory = {
    client: jest.fn((key = 'factory-key') => (clients[keyId(key)] ||= makeClient())),
  };
  return { factory, clients };
}

/** factory.client calls made after the constructor. */
const clientCalls = (factory) => factory.client.mock.calls.slice(1).map((c) => c[0]);

describe('bucketingKey', () => {
  test('initialize(context) binds { matchingKey, bucketingKey } and evaluates with that client', async () => {
    const { factory, clients } = makeFactory();
    const provider = new OpenFeatureSplitProvider(factory);
    await provider.initialize({ targetingKey: 'u1', bucketingKey: 'b1' });
    expect(clientCalls(factory)).toEqual([{ matchingKey: 'u1', bucketingKey: 'b1' }]);
    provider.resolveStringEvaluation('flag', 'x', { targetingKey: 'u1', bucketingKey: 'b1', plan: 'pro' }, console);
    expect(clients['u1|b1'].getTreatmentWithConfig).toHaveBeenCalledWith('flag', { plan: 'pro' });
  });

  test('initialize without a targeting key keeps the factory client', async () => {
    const { factory } = makeFactory();
    await new OpenFeatureSplitProvider(factory).initialize({ bucketingKey: 'b1' });
    await new OpenFeatureSplitProvider(factory).initialize();
    expect(factory.client.mock.calls.map((c) => c[0])).toEqual([undefined, undefined]);
  });

  describe('onContextChange', () => {
    const base = { targetingKey: 'u1', bucketingKey: 'b1' };
    let factory, clients, provider;

    beforeEach(async () => {
      ({ factory, clients } = makeFactory());
      provider = new OpenFeatureSplitProvider(factory);
      await provider.initialize(base);
      factory.client.mockClear();
    });

    test('bucketingKey-only change binds a new client and emits ConfigurationChanged', async () => {
      const emit = jest.spyOn(provider.events, 'emit');
      await provider.onContextChange(base, { targetingKey: 'u1', bucketingKey: 'b2' });
      expect(factory.client.mock.calls.map((c) => c[0])).toEqual([{ matchingKey: 'u1', bucketingKey: 'b2' }]);
      expect(emit).toHaveBeenCalledWith(ProviderEvents.ConfigurationChanged);
    });

    test('removing the bucketingKey binds the targeting-key client', async () => {
      await provider.onContextChange(base, { targetingKey: 'u1' });
      expect(factory.client.mock.calls.map((c) => c[0])).toEqual(['u1']);
      provider.resolveBooleanEvaluation('flag', false, { targetingKey: 'u1' }, console);
      expect(clients.u1.getTreatmentWithConfig).toHaveBeenCalled();
    });

    test.each([
      ['attributes-only change', { ...base, plan: 'pro' }],
      ['bucketingKey only whitespace-different', { targetingKey: 'u1', bucketingKey: ' b1 ' }],
      ['no targeting key', { bucketingKey: 'b2' }],
    ])('%s: no new client', async (_, newContext) => {
      await provider.onContextChange(base, newContext);
      expect(factory.client).not.toHaveBeenCalled();
    });
  });
});
