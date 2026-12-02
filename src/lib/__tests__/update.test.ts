import { isNewer, parseVersion } from '../update';

it('compares versions by their numbers', () => {
  expect(parseVersion('v1.2.0')).toEqual([1, 2, 0]);
  expect(parseVersion('1.2')).toEqual([1, 2, 0]);
  expect(parseVersion('nightly')).toBeNull();
  expect(isNewer('1.0.1', '1.0.0')).toBe(true);
  expect(isNewer('1.10.0', '1.9.3')).toBe(true);
  expect(isNewer('1.0.0', '1.0.0')).toBe(false);
  expect(isNewer('0.9.9', '1.0.0')).toBe(false);
  expect(isNewer(null, '1.0.0')).toBe(false);
  expect(isNewer('beta', '1.0.0')).toBe(false);
});
