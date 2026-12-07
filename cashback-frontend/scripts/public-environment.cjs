'use strict';
// Exact public build contract. Never spread or serialize the host environment.
const PUBLIC_KEYS = Object.freeze([
  'PUBLIC_URL', 'REACT_APP_ACTIVITY_LIMITS', 'REACT_APP_API_BASE',
  'REACT_APP_BONUS_READ_ONLY', 'REACT_APP_DEMO_ONLY',
  'REACT_APP_LOCAL_DEMO_REVIEWS', 'REACT_APP_REGISTRATION_ISOLATED',
  'REACT_APP_REVIEWS_MODE', 'REACT_APP_STAGING', 'REACT_APP_STAGING_WORKFLOWS',
]);
/**
 * @param {Record<string, string | undefined>} input
 * @param {'development' | 'production' | 'test'} nodeEnvironment
 * @returns {Readonly<Record<string, string>>}
 */
function publicEnvironment(input, nodeEnvironment) {
  if (!['development', 'production', 'test'].includes(nodeEnvironment)) {
    throw new Error('UNKNOWN_FRONTEND_ENVIRONMENT');
  }
  const output = {NODE_ENV: nodeEnvironment};
  for (const key of PUBLIC_KEYS) {
    if (input[key] !== undefined) {
      if (typeof input[key] !== 'string') throw new Error('INVALID_PUBLIC_ENVIRONMENT_VALUE');
      output[key] = input[key];
    }
  }
  // Preserve values exactly: source guards decide true/false/unknown behavior.
  // In particular, unknown registration-isolation values must remain restrictive.
  return Object.freeze(output);
}
module.exports = {PUBLIC_KEYS, publicEnvironment};
