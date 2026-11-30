import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatKeyboardShortcut,
  isEditableKeyboardTarget,
  matchesKeyboardShortcut,
  parseKeyboardShortcut,
} from './hideImagesShortcut';

test('formatKeyboardShortcut formats single keys and modifier combinations', () => {
  assert.equal(formatKeyboardShortcut({ key: 'h', ctrlKey: true, shiftKey: true }), 'Ctrl+Shift+H');
  assert.equal(formatKeyboardShortcut({ key: 'b', altKey: true }), 'Alt+B');
  assert.equal(formatKeyboardShortcut({ key: 'h' }), 'H');
  assert.equal(formatKeyboardShortcut({ key: 'F9' }), 'F9');
  assert.equal(formatKeyboardShortcut({ key: 'Control', ctrlKey: true }), null);
  assert.equal(formatKeyboardShortcut({ key: 'Escape' }), null);
});

test('matchesKeyboardShortcut enforces exact modifiers and key identity', () => {
  assert.equal(
    matchesKeyboardShortcut({ key: 'H', code: 'KeyH', ctrlKey: true, shiftKey: true }, 'Ctrl+Shift+H'),
    true
  );
  assert.equal(
    matchesKeyboardShortcut({ key: 'h', code: 'KeyH', ctrlKey: false, shiftKey: false }, 'Ctrl+Shift+H'),
    false
  );
  assert.equal(matchesKeyboardShortcut({ key: 'h', code: 'KeyH' }, 'H'), true);
  assert.equal(matchesKeyboardShortcut({ key: 'h', code: 'KeyH', ctrlKey: true }, 'H'), false);
  assert.equal(parseKeyboardShortcut(''), null);
});

test('isEditableKeyboardTarget blocks typing inputs and allows non-text controls', () => {
  assert.equal(isEditableKeyboardTarget({ tagName: 'INPUT', getAttribute: () => 'text' }), true);
  assert.equal(isEditableKeyboardTarget({ tagName: 'INPUT', getAttribute: () => 'search' }), true);
  assert.equal(isEditableKeyboardTarget({ tagName: 'TEXTAREA' }), true);
  assert.equal(isEditableKeyboardTarget({ tagName: 'SELECT' }), true);
  assert.equal(isEditableKeyboardTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isEditableKeyboardTarget({ tagName: 'INPUT', getAttribute: () => 'checkbox' }), false);
  assert.equal(isEditableKeyboardTarget({ tagName: 'BODY' }), false);
});
