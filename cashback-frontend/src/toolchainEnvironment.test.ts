const {PUBLIC_KEYS, publicEnvironment} = require('../scripts/public-environment.cjs');
const keys = ['NODE_ENV', ...PUBLIC_KEYS];
const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
afterEach(() => {
  for (const key of keys) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  jest.resetModules();
});
function apply(input: Record<string, string>, mode = 'production') {
  for (const key of keys) delete process.env[key];
  Object.assign(process.env, publicEnvironment(input, mode));
}

test('missing public values remain absent; production is explicit', () => {
  expect(publicEnvironment({}, 'production')).toEqual({NODE_ENV: 'production'});
  apply({});
  expect(require('./backend').BACKEND_URL).toBe('http://localhost:3001');
  expect(require('./localTestMailbox').localTestMailboxEnabled()).toBe(false);
  expect(require('./bonusReadOnly').localBonusReadOnly('http://127.0.0.1:3005')).toBe(false);
});
test('only exact public names are exported, never broad env prefixes or synthetic secrets', () => {
  const output = publicEnvironment({
    REACT_APP_API_BASE: '/api', REACT_APP_API_BASE_SECRET: 'SYNTHETIC_PREFIX_SECRET',
    VITE_SECRET: 'SYNTHETIC_VITE_SECRET', DATABASE_PASSWORD: 'SYNTHETIC_DB_SECRET',
    REACT_APP_UNKNOWN: 'SYNTHETIC_UNKNOWN_SECRET',
  }, 'production');
  expect(output).toEqual({NODE_ENV: 'production', REACT_APP_API_BASE: '/api'});
  expect(JSON.stringify(output)).not.toMatch(/SYNTHETIC_|SECRET|PASSWORD/);
  expect(Object.isFrozen(output)).toBe(true);
});
test('quoted public values are preserved losslessly without source execution', () => {
  const value = '";globalThis.SYNTHETIC_INJECTION=true;//\n</script>';
  const result = publicEnvironment({REACT_APP_API_BASE: value}, 'production');
  expect(JSON.parse(JSON.stringify(result)).REACT_APP_API_BASE).toBe(value);
  expect((globalThis as any).SYNTHETIC_INJECTION).toBeUndefined();
});
test.each(['unknown', '', 'PRODUCTION'])('unknown execution mode %s is refused', mode => {
  expect(() => publicEnvironment({}, mode)).toThrow('UNKNOWN_FRONTEND_ENVIRONMENT');
});
test('nonstring public configuration is refused rather than coerced', () => {
  expect(() => publicEnvironment({REACT_APP_STAGING: true}, 'production')).toThrow('INVALID_PUBLIC_ENVIRONMENT_VALUE');
});
test.each(['true', 'typo'])('isolation value %s retains its existing restrictive semantics', value => {
  apply({REACT_APP_REGISTRATION_ISOLATED: value});
  expect(require('./registrationIsolation').registrationIsolated()).toBe(true);
  expect(() => require('./registrationIsolation').assertBonusNetworkAllowed()).toThrow();
});
test('staging API validation and local exception denial survive public projection', () => {
  apply({REACT_APP_STAGING: 'true', REACT_APP_API_BASE: '/api', REACT_APP_DEMO_ONLY: 'true'});
  expect(require('./backend').BACKEND_URL).toBe('/api');
  expect(require('./backend').LEGACY_BACKEND_URL).toBe('/api');
  expect(require('./bonusReadOnly').localBonusReadOnly('http://localhost:3004')).toBe(false);
  expect(require('./localTestMailbox').LOCAL_TEST_MAILBOX_URL).toBe('');
  jest.resetModules(); apply({REACT_APP_STAGING: 'true', REACT_APP_API_BASE: 'https://fixture.invalid'});
  expect(() => require('./backend')).toThrow('STAGING_API_CONFIGURATION_REFUSED');
});
test('demo and unknown review values are not silently normalized into enabling flags', () => {
  expect(publicEnvironment({REACT_APP_DEMO_ONLY: 'typo', REACT_APP_REVIEWS_MODE: 'unknown'}, 'production'))
    .toEqual({NODE_ENV: 'production', REACT_APP_DEMO_ONLY: 'typo', REACT_APP_REVIEWS_MODE: 'unknown'});
});
export {};
