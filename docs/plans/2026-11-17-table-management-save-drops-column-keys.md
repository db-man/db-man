# Bug: `/_management/:dbName/:tableName` drops a column's extended properties when the table schema is saved

- Date: 2026-11-17
- Scope: `packages/components` (`packages/github` needs no change, so `./rebuild_github.sh` is **not** needed)
- Status: **reproduced, not fixed**
- Severity: high — what it corrupts is `dbcfg.json`, which **gets committed to the repository**, and one click triggers it with nothing edited
- Where: `pages/TableManagement/index.tsx` (route at `layout/AppRoutes.tsx:61`)

---

## 1. In one sentence

On save, `TableManagementEditableTable` **replaces** `tables[i].columns` wholesale with a mapping that holds **only 5 keys**,
so every column property outside those 5 (`ui:*`, `referenceTable`, `type:getPage`, the array form of `type:listPage`, …)
is lost; and the write path is a plain `JSON.stringify` straight to disk, with no chance to put anything back.

## 2. Reproduction

No GitHub login needed — one component unit test reproduces it. **No row has to be edited**: render it and click "Save columns" once.

```tsx
// packages/components/src/pages/TableManagement/<temp>.test.tsx
import { fireEvent, render, screen } from '@testing-library/react';
import TableManagementEditableTable from './TableManagementEditableTable';

const tableSchema = {
  name: 'users',
  description: 'users table',
  columns: [
    { id: 'userId', name: 'User ID', type: 'NUMBER', primary: true,
      'ui:listPage:isFilter': true,
      'ui:listPage:randomView': ['ImageLink', '{"url":"..."}'] },
    { id: 'roleCode', name: 'Role Code', type: 'STRING',
      referenceTable: 'roles', 'ui:createUpdatePage:enum': ['maintainer'] },
    { id: 'photos', name: 'Photos', type: 'STRING_ARRAY',
      'type:listPage': ['ImageLinks', '{"imgs":[]}'],
      'type:getPage': ['PhotoList', '{"photos":[]}'],
      'type:createUpdatePage': 'MultiLineInputBox' },
  ],
};

it('dumps what Save columns actually sends', () => {
  const onUpdateTableSchema = jest.fn();
  render(
    <TableManagementEditableTable
      isLoading={false}
      defaultTableSchema={tableSchema as any}
      onUpdateTableSchema={onUpdateTableSchema}
    />
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save columns' }));
  // eslint-disable-next-line no-console
  console.log(JSON.stringify(onUpdateTableSchema.mock.calls[0][0].columns, null, 2));
});
```

Measured output (copied verbatim 2026-11-17, `CI=true npx react-scripts test --testPathPattern=<temp>`):

```json
[
  { "id": "userId", "name": "User ID", "type": "NUMBER", "primary": true, "description": "An unique user ID" },
  { "id": "roleCode", "name": "Role Code", "type": "STRING", "description": "The role code of the user" },
  { "id": "photos", "name": "Photos", "type": "STRING_ARRAY", "description": "The photos of the user" }
]
```

Of the input, `userId`'s `ui:listPage:isFilter` / `ui:listPage:randomView`, `roleCode`'s `referenceTable` /
`ui:createUpdatePage:enum`, and `photos`' `type:listPage` / `type:getPage` / `type:createUpdatePage`
have **all disappeared**.

> Fixture note: the above is a subset of the real columns of the `users` table in `db_files_dir/iam/dbcfg.json`
> in `db-man/split-table-db` (values copied verbatim, the column count cut from 12 to 3). The conclusion holds for
> any column that carries extra keys.

## 3. The evidence chain (each of the three links verified; if any one is disproved the bug does not hold)

| Link | Where | Verified fact |
| --- | --- | --- |
| Read | `packages/github/src/GithubDbV2.ts:483` `getDbTablesSchemaV2` | `JSON.parse(Base64.decode(content))`, **no field filtering**, so the page receives the full schema |
| Component | `pages/TableManagement/TableManagementEditableTable.tsx:131-135` + `:28-38` | rebuilds columns from a fixed 5-key mapping, then replaces them wholesale |
| Container | `pages/TableManagement/TableManagementContainer.tsx:61-72` | `{...dbSchema, tables: map(...)}`, putting the component's table straight back with no merge |
| Write | `packages/github/src/GithubDbV2.ts:450-458` `updateDatabaseSchema` | `JSON.stringify(databaseSchema, null, '  ')` straight into `saveFile`, with no completion |

That is: **the payload the component emits is the JSON that lands on disk**; there is no step in between that could rescue it.

## 4. Blast radius (real data, online)

`db-man/split-table-db` → `db_files_dir/iam/dbcfg.json` → the `users` table; the following properties vanish after the first save:

| Column | Keys lost | Consequence |
| --- | --- | --- |
| `userId` | `ui:listPage:isFilter`, `ui:listPage:randomView` | the list page loses its filter and its random view |
| `name` | `ui:listPage:isFilter`, `ui:createUpdatePage:placeholder` | as above, plus the form loses its placeholder |
| `roleCode` | `referenceTable`, `ui:createUpdatePage:enum` | loses the reference link to the `roles` table; the form loses its dropdown options |
| `maleOrFemale` | `type:createUpdatePage: "RadioGroup"`, `ui:createUpdatePage:enum` | the form degrades from radio buttons to a plain input box |
| `photos` | `type:listPage`, `type:getPage`, `type:createUpdatePage: "MultiLineInputBox"`, `ui:listPage:isFilter`, `ui:listPage:isImageViewKey` | the list page and the detail page render broken |
| `personal_website_url` | `type:listPage: ["Link", …]` | the list page loses its hyperlink rendering |
| `notes` | `type:createUpdatePage: "TextArea"`, `type:listPage: "HIDE"` | the hide marker is lost and `notes` becomes visible on the list page |
| `tags` | `ui:listPage:isFilter` | loses its filter |

Note the `notes` row (online there is also a `this_field_will_be_hidden` column, both keys `HIDE`): `type:listPage: "HIDE"`
and `type:createUpdatePage: "HIDE"` **are exactly the two keys this page is asked to make editable** — that is, until this
bug is fixed, the requirement "add these two columns to the page" **widens the damage instead**: the columns get added, the
user believes they can edit them, and one save drops them anyway.

## 5. Root cause

1. **The mapping is a literal 5 keys**: `convertTableRowTypeToDbColumn` (`TableManagementEditableTable.tsx:28-38`)
   reads only `row.id / name / type / primary / description`, so no other key can appear in its output object.
2. **The replacement is wholesale**: `handleSaveColumns` (`:131-135`) overwrites
   `defaultTableSchema.columns` with `columns: convert...()`, with no merge by id.
3. **`TableRowType` cannot carry an array**: `components/EditableTable/index.tsx:9-11` is
   `{ [key: string]: string | boolean | undefined }`. Yet the legal value of `type:listPage` / `type:getPage` is
   `["ImageLinks", "{...}"]` (see `types/UiType.ts:64` `RenderArgs`). So even if the two keys were stuffed into that
   5-key mapping, `["Link","{…}"]` would only render as `Link,{…}` and writing it back produces broken data.
4. **The JSON tab is no escape hatch**: `onJsonObjectChange` and `onSave` in `TableManagementEditableTable.tsx:168-179`
   are both `alert('Not implemented')` — read-only.

## 6. Fix requirements (acceptance conditions, not an implementation)

Whoever fixes it may choose the implementation, but these 5 must hold:

1. **Saving with no edit = semantic equivalence**: clicking Save without changing anything, the `columns` that
   `onUpdateTableSchema` receives is deep-equal to the argument (ideally byte-identical under `JSON.stringify`, i.e. no
   meaningless diff / commit when nothing was touched).
2. **Change only what was changed**: after editing one editable field, that row's keys outside these 6 fields (including
   keys added in future that the current code does not know) survive untouched.
3. **An empty string = delete that key**, never write pollution like `"type:listPage": ""`.
4. **Array and object values round-trip**: `type:listPage: ["Link", "{...}"]` is visible in the table and written back as it was.
5. **Deleting a row removes only that column**: deleting one row does not affect any other row.

Suggestions (not mandatory):

- Lift the pure functions into `pages/TableManagement/helpers.ts`, matching the existing convention of
  `pages/Settings/helpers.ts`, so they are easy to unit test.
- **Do not** push the column-property whitelist down into `packages/github`: `types/DbColumn.ts:23-44` already has a
  `TABLE_COLUMN_KEYS`, and a second copy would drift.
- Optional hardening: skip the request outright when the payload is deep-equal to the original schema, so no empty commit is sent.

## 7. How to verify

```sh
# unit test (run only the relevant suite, not the whole npm test -- see the CPU contention note in AGENTS.md)
npm run test -w packages/components -- --testPathPattern=TableManagement
```

Manual acceptance (recommended, closest to reality):
connect a **forked** data repo, open `/_management/<dbName>/<tableName>`, **change nothing** and click
"Save columns", then look at that commit's diff on GitHub — before the fix, a large number of keys are deleted in it.

## 8. Explicitly unverified / not part of this bug

- **The final file after a real write to GitHub** is unverified (it needs a token and write access to a real repo, not
  done this time). But §3 already proves "the component's payload == the JSON on disk", so this step only restates it and
  is not new evidence.
- **Property ownership after an id rename**: if the fix merges by id, changing a row's `id` leaves the ownership of that
  row's extra properties undefined (no original column found → treated as a new column). That is a design boundary of the
  fix, **not a confirmed bug**.
- `handleAddRow` sets the editing key to `''` (the same value as "not editing"), which leaves the Add button clickable
  while a new row is unsaved; `components/EditableTable/index.test.tsx:112-116` already records this known quirk, and it
  is unrelated to this bug.
