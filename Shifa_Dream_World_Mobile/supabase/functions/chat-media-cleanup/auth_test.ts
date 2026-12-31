import { extractBearerToken } from './auth.ts';

Deno.test('extractBearerToken accepts standard bearer headers case-insensitively', () => {
  if (extractBearerToken('Bearer abc123') !== 'abc123') throw new Error('Standard Bearer header failed');
  if (extractBearerToken('bearer abc123') !== 'abc123') throw new Error('Lowercase bearer header failed');
});

Deno.test('extractBearerToken trims raw tokens and rejects empty headers', () => {
  if (extractBearerToken('  abc123  ') !== 'abc123') throw new Error('Raw token trim failed');
  if (extractBearerToken(null) !== '') throw new Error('Null header should be empty');
  if (extractBearerToken('Bearer   ') !== '') throw new Error('Empty bearer token should be empty');
});
