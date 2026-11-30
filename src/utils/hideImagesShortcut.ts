export interface ShortcutKeyLike {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  metaKey?: boolean;
}

const MODIFIER_ONLY_KEYS = new Set([
  'control',
  'ctrl',
  'shift',
  'alt',
  'option',
  'meta',
  'os',
  'super',
  'command',
  'cmd',
]);

function normalizePrimaryKey(rawKey: string, code?: string): string {
  const key = (rawKey || '').trim();
  const lower = key.toLowerCase();
  if (!key || MODIFIER_ONLY_KEYS.has(lower)) return '';

  if (key === ' ' || lower === 'spacebar' || lower === 'space') return 'Space';
  if (/^f([1-9]|1[0-2])$/i.test(key)) return key.toUpperCase();
  if (key.length === 1) return key.toUpperCase();

  // Handle Alt/Shift modified symbol keys cleanly via KeyboardEvent.code when available (e.g. KeyH -> H)
  if (code && /^Key([A-Z])$/.test(code)) {
    return code.slice(3);
  }
  if (code && /^Digit([0-9])$/.test(code)) {
    return code.slice(5);
  }

  return key.charAt(0).toUpperCase() + key.slice(1);
}

/**
 * Formats a KeyboardEvent into a canonical shortcut string such as "Ctrl+Shift+H" or "H".
 * Returns null if only modifier keys or unsupported keys (Escape/Tab) are pressed.
 */
export function formatKeyboardShortcut(e: ShortcutKeyLike): string | null {
  const lowerRaw = (e.key || '').toLowerCase();
  if (lowerRaw === 'escape' || lowerRaw === 'tab') return null;

  // Use KeyX/DigitX when Ctrl/Alt/Meta transforms key glyph
  let primary = normalizePrimaryKey(e.key, e.code);
  if ((e.ctrlKey || e.altKey || e.metaKey) && e.code) {
    if (/^Key([A-Z])$/.test(e.code)) primary = e.code.slice(3);
    else if (/^Digit([0-9])$/.test(e.code)) primary = e.code.slice(5);
  }
  if (!primary) return null;

  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (e.metaKey) parts.push('Meta');
  parts.push(primary);
  return parts.join('+');
}

export interface ParsedShortcut {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
  key: string;
}

export function parseKeyboardShortcut(shortcut: string | undefined | null): ParsedShortcut | null {
  const raw = (shortcut || '').trim();
  if (!raw) return null;
  const tokens = raw
    .split('+')
    .map((t) => t.trim())
    .filter(Boolean);
  if (!tokens.length) return null;

  let ctrl = false;
  let alt = false;
  let shift = false;
  let meta = false;
  let key = '';

  for (const token of tokens) {
    const lower = token.toLowerCase();
    if (lower === 'ctrl' || lower === 'control') ctrl = true;
    else if (lower === 'alt' || lower === 'option') alt = true;
    else if (lower === 'shift') shift = true;
    else if (lower === 'meta' || lower === 'cmd' || lower === 'command' || lower === 'super') meta = true;
    else key = normalizePrimaryKey(token);
  }

  if (!key) return null;
  return { ctrl, alt, shift, meta, key };
}

export function matchesKeyboardShortcut(
  e: ShortcutKeyLike,
  shortcut: string | undefined | null
): boolean {
  const parsed = parseKeyboardShortcut(shortcut);
  if (!parsed) return false;

  if (Boolean(e.ctrlKey) !== parsed.ctrl) return false;
  if (Boolean(e.altKey) !== parsed.alt) return false;
  if (Boolean(e.shiftKey) !== parsed.shift) return false;
  if (Boolean(e.metaKey) !== parsed.meta) return false;

  const eventPrimary = normalizePrimaryKey(e.key, e.code);
  const codePrimary =
    e.code && /^Key([A-Z])$/.test(e.code)
      ? e.code.slice(3)
      : e.code && /^Digit([0-9])$/.test(e.code)
      ? e.code.slice(5)
      : '';

  return (
    eventPrimary.toUpperCase() === parsed.key.toUpperCase() ||
    (Boolean(codePrimary) && codePrimary.toUpperCase() === parsed.key.toUpperCase())
  );
}

export function isEditableKeyboardTarget(
  target: EventTarget | { tagName?: string; isContentEditable?: boolean; getAttribute?: (name: string) => string | null } | null
): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
  };
  if (el.isContentEditable) return true;
  const tag = (el.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    // Allow shortcut if it's strictly a non-text input? No—safer to never intercept inside any input/textarea/select,
    // EXCEPT let's specifically guard text/search/prompt inputs & shortcut recorder cleanly.
    const type = (el.getAttribute?.('type') || 'text').toLowerCase();
    if (tag === 'INPUT' && (type === 'checkbox' || type === 'radio' || type === 'button' || type === 'submit')) {
      return false;
    }
    return true;
  }
  const role = (el.getAttribute?.('role') || '').toLowerCase();
  return role === 'textbox';
}
