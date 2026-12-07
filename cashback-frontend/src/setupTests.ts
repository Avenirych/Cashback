// jest-dom adds custom jest matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom';
import { TextEncoder } from 'util';

// CRA's JSDOM lacks this browser API; use Node's native UTF-8 implementation.
// Real browsers keep their implementation, and Router behavior is never mocked.
if (typeof globalThis.TextEncoder === 'undefined') {
  Object.defineProperty(globalThis, 'TextEncoder', {
    value: TextEncoder, writable: true, configurable: true,
  });
}
