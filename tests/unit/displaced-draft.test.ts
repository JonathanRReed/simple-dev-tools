import { describe, expect, test } from 'bun:test';

import {
  dropDisplacedDraft,
  keepDisplacedDraft,
  previousDraftKey,
  takeDisplacedDraft,
} from '../../src/hooks/displaced-draft';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
}

const KEY = 'sdt:markdown:source';

describe('a link or paste does not destroy the saved draft', () => {
  test('the saved draft is kept and the incoming text takes its place', () => {
    const storage = memoryStorage({ [KEY]: '# my long draft' });
    const kept = keepDisplacedDraft(storage, KEY, '# Other', '');
    expect(kept).toEqual({ draft: '# my long draft', stored: true });
    expect(storage.getItem(KEY)).toBe('# Other');
    expect(storage.getItem(previousDraftKey(KEY))).toBe('# my long draft');
  });

  test('restoring puts the draft back and forgets it', () => {
    const storage = memoryStorage({ [KEY]: 'draft' });
    keepDisplacedDraft(storage, KEY, 'shared', '');
    expect(takeDisplacedDraft(storage, KEY)).toBe('draft');
    expect(storage.getItem(KEY)).toBe('draft');
    expect(storage.getItem(previousDraftKey(KEY))).toBeNull();
    expect(takeDisplacedDraft(storage, KEY)).toBeNull();
  });

  test('nothing is kept when there was no draft, it was the default, or it already matches', () => {
    expect(keepDisplacedDraft(memoryStorage(), KEY, 'shared', '')).toBeNull();
    expect(keepDisplacedDraft(memoryStorage({ [KEY]: 'SELECT 1;' }), KEY, 'shared', 'SELECT 1;')).toBeNull();
    const same = memoryStorage({ [KEY]: 'shared' });
    expect(keepDisplacedDraft(same, KEY, 'shared', '')).toBeNull();
    expect(same.getItem(previousDraftKey(KEY))).toBeNull();
  });

  test('a second link opened before any edit keeps the original draft, not the first link', () => {
    const storage = memoryStorage({ [KEY]: 'my draft' });
    keepDisplacedDraft(storage, KEY, 'link one', '');
    keepDisplacedDraft(storage, KEY, 'link two', '');
    expect(storage.getItem(KEY)).toBe('link two');
    expect(storage.getItem(previousDraftKey(KEY))).toBe('my draft');
  });

  test('once the visitor edits the incoming text, that becomes the draft a later link keeps', () => {
    const storage = memoryStorage({ [KEY]: 'old draft' });
    keepDisplacedDraft(storage, KEY, 'link one', '');
    storage.setItem(KEY, 'link one, edited');
    keepDisplacedDraft(storage, KEY, 'link two', '');
    expect(storage.getItem(previousDraftKey(KEY))).toBe('link one, edited');
  });

  test('when storage is full the draft stays in place and is still offered', () => {
    const storage = memoryStorage({ [KEY]: 'big draft' });
    storage.setItem = (key: string, value: string) => {
      if (key === previousDraftKey(KEY)) throw new Error('QuotaExceededError');
      storage.data.set(key, value);
    };
    expect(keepDisplacedDraft(storage, KEY, 'shared', '')).toEqual({ draft: 'big draft', stored: false });
    expect(storage.getItem(KEY)).toBe('big draft');
  });

  test('reset forgets the kept draft', () => {
    const storage = memoryStorage({ [KEY]: 'draft' });
    keepDisplacedDraft(storage, KEY, 'shared', '');
    dropDisplacedDraft(storage, KEY);
    expect(storage.getItem(previousDraftKey(KEY))).toBeNull();
    expect(takeDisplacedDraft(storage, KEY)).toBeNull();
  });
});
