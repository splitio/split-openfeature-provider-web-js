import { toSplitKey, transformContext } from '../lib/context';

describe('context', () => {
  describe('transformContext', () => {
    const defaultTrafficType = 'user';

    test('uses defaultTrafficType when context has no trafficType', () => {
      const result = transformContext({ targetingKey: 'key-1' }, defaultTrafficType);
      expect(result.trafficType).toBe('user');
      expect(result.targetingKey).toBe('key-1');
      expect(result.attributes).toEqual({});
    });

    test('uses context trafficType when present and non-empty', () => {
      const result = transformContext(
        { targetingKey: 'key-1', trafficType: 'account' },
        defaultTrafficType
      );
      expect(result.trafficType).toBe('account');
      expect(result.targetingKey).toBe('key-1');
      expect(result.attributes).toEqual({});
    });

    test('falls back to default when trafficType is empty string', () => {
      const result = transformContext(
        { targetingKey: 'key-1', trafficType: '' },
        defaultTrafficType
      );
      expect(result.trafficType).toBe('user');
    });

    test('falls back to default when trafficType is whitespace', () => {
      const result = transformContext(
        { targetingKey: 'key-1', trafficType: '   ' },
        defaultTrafficType
      );
      expect(result.trafficType).toBe('user');
    });

    test('passes remaining context as attributes', () => {
      const result = transformContext(
        {
          targetingKey: 'key-1',
          trafficType: 'user',
          region: 'eu',
          plan: 'pro',
        },
        defaultTrafficType
      );
      expect(result.attributes).toEqual({ region: 'eu', plan: 'pro' });
    });

    test('deep-clones attributes (no reference)', () => {
      const attrs = { nested: { value: 1 } };
      const result = transformContext(
        { targetingKey: 'k', ...attrs },
        defaultTrafficType
      );
      expect(result.attributes).toEqual({ nested: { value: 1 } });
      expect(result.attributes).not.toBe(attrs);
      expect(result.attributes.nested).not.toBe(attrs.nested);
    });
  });

  describe('transformContext bucketingKey', () => {
    test('valid bucketingKey is trimmed and not forwarded as an attribute', () => {
      const result = transformContext({ targetingKey: 'u1', bucketingKey: ' b1 ', plan: 'pro' }, 'user');
      expect(result.bucketingKey).toBe('b1');
      expect(result.attributes).toEqual({ plan: 'pro' });
    });

    test.each([undefined, null, '', '   ', 7, true, { x: 1 }, 'b'.repeat(251)])(
      'unusable bucketingKey %p is ignored and not forwarded',
      (value) => {
        const result = transformContext({ targetingKey: 'u1', bucketingKey: value }, 'user');
        expect(result.bucketingKey).toBeUndefined();
        expect(result.attributes).toEqual({});
      }
    );

    test('other spellings stay attributes', () => {
      const result = transformContext({ targetingKey: 'u1', BucketingKey: 'x', bucketing_key: 'y' }, 'user');
      expect(result.bucketingKey).toBeUndefined();
      expect(result.attributes).toEqual({ BucketingKey: 'x', bucketing_key: 'y' });
    });
  });

  describe('toSplitKey', () => {
    const key = (context) => toSplitKey(transformContext(context, 'user'));

    test('targeting + bucketing key gives a composite key', () => {
      expect(key({ targetingKey: 'u1', bucketingKey: 'b1' })).toEqual({ matchingKey: 'u1', bucketingKey: 'b1' });
    });

    test('no bucketingKey gives the targeting key', () => {
      expect(key({ targetingKey: 'u1' })).toBe('u1');
    });

    test('missing or empty targeting key gives undefined', () => {
      expect(key({ bucketingKey: 'b1' })).toBeUndefined();
      expect(key({ targetingKey: '', bucketingKey: 'b1' })).toBeUndefined();
    });
  });
});
