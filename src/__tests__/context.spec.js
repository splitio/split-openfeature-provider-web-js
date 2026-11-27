import { bucketingKeyWarning, toSplitKey, transformContext } from '../lib/context';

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

  describe('bucketingKeyWarning', () => {
    test.each([
      [7, 'it is not a string'],
      [true, 'it is not a string'],
      [{ x: 1 }, 'it is not a string'],
      ['', 'it is blank'],
      ['   ', 'it is blank'],
      ['b'.repeat(251), 'it is longer than 250 characters'],
    ])('unusable bucketingKey %p names the reason', (value, reason) => {
      const warning = bucketingKeyWarning({ targetingKey: 'u1', bucketingKey: value });
      expect(warning).toBe(`bucketingKey ignored because ${reason}; using the targeting key only.`);
    });

    test('invalid bucketingKey without a targeting key does not mention the targeting key', () => {
      expect(bucketingKeyWarning({ bucketingKey: '   ' })).toBe('bucketingKey ignored because it is blank.');
      expect(bucketingKeyWarning({ targetingKey: '', bucketingKey: 7 })).toBe('bucketingKey ignored because it is not a string.');
    });

    test('never includes the value', () => {
      const secret = 's3cr3t-'.repeat(40);
      expect(bucketingKeyWarning({ targetingKey: 'u1', bucketingKey: secret })).not.toContain('s3cr3t');
      expect(bucketingKeyWarning({ bucketingKey: 's3cr3t' })).not.toContain('s3cr3t');
    });

    test.each([{}, { targetingKey: '' }])('valid bucketingKey without a targeting key: %p', (context) => {
      expect(bucketingKeyWarning({ ...context, bucketingKey: 'b1' })).toBe(
        'bucketingKey ignored because the context has no targetingKey.'
      );
    });

    test.each([
      { targetingKey: 'u1' },
      { targetingKey: 'u1', bucketingKey: null },
      { bucketingKey: null },
      { targetingKey: 'u1', bucketingKey: ' b1 ' },
      { targetingKey: 'u1', bucketingKey: 'b'.repeat(250) },
      {},
    ])('nothing to report for %p', (context) => {
      expect(bucketingKeyWarning(context)).toBeUndefined();
    });
  });
});
