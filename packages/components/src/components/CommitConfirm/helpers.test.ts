import { diffPayload, isDiffEmpty } from './helpers';

describe('diffPayload', () => {
  it('reports a changed value', () => {
    expect(diffPayload({ name: 'foo' }, { name: 'bar' })).toEqual({
      removed: [],
      changed: [{ path: 'name', before: 'foo', after: 'bar' }],
      added: [],
    });
  });

  it('reports an added key', () => {
    expect(diffPayload({ name: 'foo' }, { name: 'foo', age: 3 })).toEqual({
      removed: [],
      changed: [],
      added: [{ path: 'age', after: 3 }],
    });
  });

  it('reports a removed key', () => {
    expect(diffPayload({ name: 'foo', age: 3 }, { name: 'foo' })).toEqual({
      removed: [{ path: 'age', before: 3 }],
      changed: [],
      added: [],
    });
  });

  it('walks nested objects', () => {
    const baseline = { columns: [{ id: 'a' }, { id: 'b' }] };
    const next = { columns: [{ id: 'a' }, { id: 'b' }] };

    expect(diffPayload(baseline, next)).toEqual({
      removed: [],
      changed: [],
      added: [],
    });

    const changedNext = { columns: [{ id: 'a' }, { id: 'c' }] };
    expect(diffPayload(baseline, changedNext)).toEqual({
      removed: [],
      changed: [{ path: 'columns[1].id', before: 'b', after: 'c' }],
      added: [],
    });
  });

  it('quotes keys that are not bare identifiers', () => {
    const baseline = { columns: [{ id: 'a', 'type:listPage': 'Link' }] };
    const next = { columns: [{ id: 'a' }] };

    expect(diffPayload(baseline, next)).toEqual({
      removed: [
        { path: 'columns[0]["type:listPage"]', before: 'Link' },
      ],
      changed: [],
      added: [],
    });
  });

  it('compares arrays by index when no arrayKey is given', () => {
    expect(diffPayload({ tags: ['a', 'b'] }, { tags: ['a', 'c'] })).toEqual({
      removed: [],
      changed: [{ path: 'tags[1]', before: 'b', after: 'c' }],
      added: [],
    });
  });

  it('aligns arrays by arrayKey so one row does not smear across the table', () => {
    const baseline = {
      rows: [
        { userId: 1, name: 'foo' },
        { userId: 2, name: 'bar' },
      ],
    };
    const next = {
      rows: [
        { userId: 1, name: 'foo' },
        { userId: 2, name: 'baz' },
      ],
    };

    expect(diffPayload(baseline, next, { arrayKey: 'userId' })).toEqual({
      removed: [],
      changed: [{ path: 'rows[userId=2].name', before: 'bar', after: 'baz' }],
      added: [],
    });
  });

  it('reports added and removed array elements when aligned by arrayKey', () => {
    const baseline = { rows: [{ userId: 1 }, { userId: 2 }] };
    const next = { rows: [{ userId: 2 }, { userId: 3 }] };

    expect(diffPayload(baseline, next, { arrayKey: 'userId' })).toEqual({
      removed: [{ path: 'rows[userId=1]', before: { userId: 1 } }],
      changed: [],
      added: [{ path: 'rows[userId=3]', after: { userId: 3 } }],
    });
  });

  it('matches a number key against its string form', () => {
    const baseline = { rows: [{ userId: 1, name: 'foo' }] };
    const next = { rows: [{ userId: '1', name: 'bar' }] };

    expect(diffPayload(baseline, next, { arrayKey: 'userId' })).toEqual({
      removed: [],
      changed: [
        { path: 'rows[userId=1].userId', before: 1, after: '1' },
        { path: 'rows[userId=1].name', before: 'foo', after: 'bar' },
      ],
      added: [],
    });
  });

  it('ignores updatedAt by default, at the top level and inside array rows', () => {
    const baseline = {
      updatedAt: '2021-01-01 00:00:00',
      rows: [{ userId: 1, name: 'foo', updatedAt: '2021-01-01 00:00:00' }],
    };
    const next = {
      updatedAt: '2021-01-02 00:00:00',
      rows: [{ userId: 1, name: 'foo', updatedAt: '2021-01-02 00:00:00' }],
    };

    const diff = diffPayload(baseline, next, { arrayKey: 'userId' });
    expect(diff).toEqual({ removed: [], changed: [], added: [] });
    expect(isDiffEmpty(diff)).toBe(true);
  });

  it('reports updatedAt when ignoreKeys is emptied explicitly', () => {
    const diff = diffPayload(
      { updatedAt: 'old' },
      { updatedAt: 'new' },
      { ignoreKeys: [] },
    );

    expect(diff.changed).toEqual([
      { path: 'updatedAt', before: 'old', after: 'new' },
    ]);
  });

  it('treats an undefined value as an absent key', () => {
    // `JSON.stringify({ a: undefined })` is `{}`, so nothing lands in the file.
    expect(diffPayload({ a: 1 }, { a: 1, b: undefined })).toEqual({
      removed: [],
      changed: [],
      added: [],
    });
    expect(diffPayload({ a: 1, b: undefined }, { a: 1 })).toEqual({
      removed: [],
      changed: [],
      added: [],
    });
  });

  it('reports a type change', () => {
    expect(diffPayload({ age: '3' }, { age: 3 })).toEqual({
      removed: [],
      changed: [{ path: 'age', before: '3', after: 3 }],
      added: [],
    });
  });

  it('treats null as a value, not as a missing key', () => {
    expect(diffPayload({ a: null }, {})).toEqual({
      removed: [{ path: 'a', before: null }],
      changed: [],
      added: [],
    });
    expect(diffPayload({}, { a: null })).toEqual({
      removed: [],
      changed: [],
      added: [{ path: 'a', after: null }],
    });
  });

  it('falls back to index matching for elements without a usable arrayKey', () => {
    const baseline = { rows: [{ name: 'foo' }, { userId: 2, name: 'bar' }] };
    const next = { rows: [{ name: 'baz' }, { userId: 2, name: 'bar' }] };

    expect(diffPayload(baseline, next, { arrayKey: 'userId' })).toEqual({
      removed: [],
      changed: [{ path: 'rows[#0].name', before: 'foo', after: 'baz' }],
      added: [],
    });
  });

  it('handles a whole node being replaced', () => {
    expect(diffPayload({ a: { b: 1 } }, { a: 'scalar' })).toEqual({
      removed: [],
      changed: [{ path: 'a', before: { b: 1 }, after: 'scalar' }],
      added: [],
    });
  });

  it('returns an empty diff for equal payloads of any shape', () => {
    const payload = {
      name: 'iam',
      tables: [{ name: 'users', columns: [{ id: 'userId', primary: true }] }],
    };

    expect(diffPayload(payload, JSON.parse(JSON.stringify(payload)))).toEqual({
      removed: [],
      changed: [],
      added: [],
    });
  });
});
