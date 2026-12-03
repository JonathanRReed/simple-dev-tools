import { describe, expect, test } from 'bun:test';

import {
  dropDisplacedDraft,
  keepDisplacedDraft,
  previousDraftKey,
  takeCompanionDrafts,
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

describe('a field restored together with its settings', () => {
  const TEXT = 'sdt:timestamp:input';
  const UNIT = 'sdt:timestamp:unit';

  test('a companion setting left at its default is kept with the draft and comes back with it', () => {
    // The unit was never changed, so nothing is stored for it: it was Auto.
    const storage = memoryStorage({ [TEXT]: '2024-03-14T15:09:26Z' });
    keepDisplacedDraft(storage, TEXT, '100', '', undefined, { [UNIT]: 'auto' });
    // The link then sets its own unit.
    storage.setItem(UNIT, 'seconds');
    expect(takeDisplacedDraft(storage, TEXT)).toBe('2024-03-14T15:09:26Z');
    expect(takeCompanionDrafts(storage, [UNIT])).toEqual({ [UNIT]: 'auto' });
    expect(storage.getItem(UNIT)).toBe('auto');
    expect(storage.getItem(previousDraftKey(UNIT))).toBeNull();
  });

  test('a JSON source format that was the default comes back after a CSV link', () => {
    const SRC = 'sdt:json:source';
    const SF = 'sdt:json:source-format';
    const storage = memoryStorage({ [SRC]: '{"a":1}', [SF]: 'json' });
    keepDisplacedDraft(storage, SRC, 'a,b\n1,2', '', undefined, { [SF]: 'json' });
    storage.setItem(SF, 'csv');
    takeDisplacedDraft(storage, SRC);
    expect(takeCompanionDrafts(storage, [SF])).toEqual({ [SF]: 'json' });
  });

  test('companions are not captured when the text itself had nothing worth keeping', () => {
    const storage = memoryStorage({ [UNIT]: 'milliseconds' });
    expect(keepDisplacedDraft(storage, TEXT, '100', '', undefined, { [UNIT]: 'auto' })).toBeNull();
    expect(storage.getItem(previousDraftKey(UNIT))).toBeNull();
  });

  test('a second link before any edit keeps the settings from before the first', () => {
    const storage = memoryStorage({ [TEXT]: 'mine', [UNIT]: 'milliseconds' });
    keepDisplacedDraft(storage, TEXT, 'link one', '', undefined, { [UNIT]: 'auto' });
    storage.setItem(UNIT, 'seconds');
    keepDisplacedDraft(storage, TEXT, 'link two', '', undefined, { [UNIT]: 'auto' });
    expect(storage.getItem(previousDraftKey(UNIT))).toBe('milliseconds');
  });

  test('reset forgets the companions too', () => {
    const storage = memoryStorage({ [TEXT]: 'mine' });
    keepDisplacedDraft(storage, TEXT, 'link', '', undefined, { [UNIT]: 'auto' });
    dropDisplacedDraft(storage, TEXT, [UNIT]);
    expect(storage.getItem(previousDraftKey(UNIT))).toBeNull();
  });
});
