import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clearError, errorMessages, reportError } from './errors.js';

test('errors from different areas are kept apart and cleared separately', () => {
  reportError('calendar', 'Calendar failed to load');
  reportError('news', new Error('News feeds failed to load'));
  assert.deepEqual(errorMessages.value, ['Calendar failed to load', 'News feeds failed to load']);

  // A recovered area only removes its own message.
  clearError('calendar');
  assert.deepEqual(errorMessages.value, ['News feeds failed to load']);

  // Reporting again replaces that area's message rather than adding another.
  reportError('news', 'Still failing');
  assert.deepEqual(errorMessages.value, ['Still failing']);

  clearError('news');
  clearError('weather'); // clearing an area with no error is harmless
  assert.deepEqual(errorMessages.value, []);
});

test('empty errors still show something', () => {
  reportError('app', new Error(''));
  assert.deepEqual(errorMessages.value, ['An unexpected error occurred']);
  clearError('app');
});
