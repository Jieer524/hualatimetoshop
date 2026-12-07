import { describe, expect, it } from 'vitest';
import english from '../../src/locales/en.json';
import chinese from '../../src/locales/zh-CN.json';

function flattenMessages(value: unknown, prefix = ''): Map<string, string> {
  const messages = new Map<string, string>();
  if (typeof value === 'string') {
    messages.set(prefix, value);
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      const childPrefix = prefix ? `${prefix}.${key}` : key;
      for (const [path, message] of flattenMessages(child, childPrefix)) {
        messages.set(path, message);
      }
    }
  }
  return messages;
}

describe('interface translations', () => {
  it('keeps the same nonempty keys in English and Chinese', () => {
    const en = flattenMessages(english);
    const zh = flattenMessages(chinese);
    expect([...zh.keys()].sort()).toEqual([...en.keys()].sort());
    expect([...en.values()].every((value) => value.trim().length > 0)).toBe(true);
    expect([...zh.values()].every((value) => value.trim().length > 0)).toBe(true);
  });
});
