# Upstreaming plan

This fork exists so that a downstream application does not wait for cfworker/cfworker. The aim is to offer
upstream every change that follows the JSON Schema specification. The changes that exist only to match Ajv are
not part of the specification, so they stay on the fork unless upstream asks for them. The fork gets smaller,
and it stays.

This file holds the plan and the record of what was sent. `AGENTS.md` says how to make a change on the fork.

Last reviewed: 2026-12-27.

## Who opens upstream pull requests

An agent prepares a pull request: the branch, the checks and the description. A person decides to open it.
Nothing goes to cfworker/cfworker, or to another project named below, unless a person asks for it. That covers
pull requests, issues and comments.

## What an upstream pull request looks like

- It holds one change.
- It is based on cfworker/cfworker `main`, not on `json-schema-integration`. Rebase it and run the checks on
  the day it is opened.
- Its tests take the expected behaviour from the JSON Schema specification or the official
  JSON-Schema-Test-Suite.
- These checks pass: `npm test` and `npm run typecheck` in `packages/json-schema`, and `npm run lint` at the
  root.
- It has a changeset, and a title in the form of upstream's recent pull requests, for example
  `fix(json-schema): ...`.
- The description says what the specification requires, what the library did, and what changed. It ends with a
  line that says AI assistance was used.
- An Ajv-only feature gets an upstream issue first that asks whether the maintainer wants it. Send no pull
  request before the answer.

## What the fork carries

State on 2026-12-27.

| Change | Fork pull requests | Plan | State |
| --- | --- | --- | --- |
| `$dynamicRef` and `$dynamicAnchor` of draft 2020-12 | [1](https://github.com/taktile-oss/cfworker/pull/1) | Offer upstream. | Done. Merged as https://github.com/cfworker/cfworker/pull/378 and released in 4.2.0. [14](https://github.com/taktile-oss/cfworker/pull/14) removed the fork's copy. |
| No throw for a key with a lone surrogate or for a malformed `$id` | [7](https://github.com/taktile-oss/cfworker/pull/7) | Offer upstream as a small fix. Split off the part that belongs to strict mode first. | Not sent. Next to prepare. |
| Every `$ref` that a schema check accepts resolves without a throw | [8](https://github.com/taktile-oss/cfworker/pull/8) | Not assessed yet: decide which part is a fix on its own. | Not sent. |
| An error for a `$ref` cycle that holds only references | part of [9](https://github.com/taktile-oss/cfworker/pull/9) | Not assessed yet. | Not sent. |
| Strict mode: `StrictValidator`, `checkSchemaStrict` | [2](https://github.com/taktile-oss/cfworker/pull/2) | Ask first. It is opt-in, and it is large and follows Ajv's rules and messages. | Not asked. |
| `checkSchema` and `checkMetaSchema` | [4](https://github.com/taktile-oss/cfworker/pull/4), [6](https://github.com/taktile-oss/cfworker/pull/6) | They build on strict mode, so they go upstream with it or stay here. | Not sent. |
| `Validator` options that follow Ajv: `nullable`, `dynamicRef: 'ajv'`, `formats: 'ajv'` with the limit keywords, `multipleOf: 'ajv'`, `inheritedProperties` | [5](https://github.com/taktile-oss/cfworker/pull/5), [9](https://github.com/taktile-oss/cfworker/pull/9), [10](https://github.com/taktile-oss/cfworker/pull/10) | Keep on the fork. They copy Ajv where Ajv differs from the specification. | Not offered. |
| `ajvError`: the error that Ajv reports first | [11](https://github.com/taktile-oss/cfworker/pull/11) | Keep on the fork. | Not offered. |
| Differential tests against Ajv and Python jsonschema, and the no-eval test | [3](https://github.com/taktile-oss/cfworker/pull/3) | Keep on the fork. They add Ajv and a Python validator as development dependencies. | Not offered. |
| The `json-schema` and `sync-upstream` workflows | [12](https://github.com/taktile-oss/cfworker/pull/12), [13](https://github.com/taktile-oss/cfworker/pull/13) | Fork only. | Not applicable. |

## Next steps

1. Prepare the lone-surrogate and malformed-`$id` fix as an upstream pull request.
2. Open an upstream issue that asks whether the maintainer wants an opt-in strict mode. The answer decides
   whether strict mode, `checkSchema` and `checkMetaSchema` are offered.
3. Assess the two rows marked "Not assessed yet".
4. After each sync with upstream, check whether upstream now covers a row, and update the table.

## Ajv and the JSON Schema test suite

The differential tests compare this library with Ajv and with Python jsonschema. They also find bugs in Ajv
and gaps in the official test suite, and we report those. Neither project has a fork in this organisation,
so the record is here.

Rules:

- Search first. Do not file a bug that already has an upstream issue, or that the project documents as a
  limitation. Comment on the existing issue only when the comment adds a new fact.
- A gap in the test suite gets a pull request to the test suite first. A fix in a library can then point to it.
- The rule in "Who opens upstream pull requests" applies.

Sent so far, state on 2026-12-27:

| What | Where | State |
| --- | --- | --- |
| Ajv: resolve anchor fragments through the retrieval URI when `$id` differs | https://github.com/ajv-validator/ajv/pull/2745 | Open since 2026-12-22. No review. CI waits for a maintainer to approve the run. |
| Test suite: retrieval URI fragments when `$id` differs | https://github.com/json-schema-org/JSON-Schema-Test-Suite/pull/1365 | Open since 2026-12-22. CI passes. No maintainer review. |
| Ajv: `contains` accepts an empty array inside `items` when the previous array passed | https://github.com/ajv-validator/ajv/issues/2719 | Open. |
| Ajv: `contains` next to `unevaluatedItems` counts every item as evaluated, or none | https://github.com/ajv-validator/ajv/issues/2720 | Open. |
| Ajv: `unevaluatedItems` and `unevaluatedProperties` when `if` fails | https://github.com/ajv-validator/ajv/issues/2721 | Closed by us. https://github.com/ajv-validator/ajv/pull/2676 covers it. |
| Ajv: `contains` is skipped after a short tuple | Comment on https://github.com/ajv-validator/ajv/issues/2698 | Open. A fix is proposed in https://github.com/ajv-validator/ajv/pull/2701. |
| Ajv: `$dynamicAnchor` outside the schema root | Comment on https://github.com/ajv-validator/ajv/issues/1745 | Open. |
| Ajv: names of `Object.prototype` members in `required` and `properties` | Comment on https://github.com/ajv-validator/ajv/issues/2664 | Closed as completed upstream. |
| Test suite: `contains` next to a tuple | https://github.com/json-schema-org/JSON-Schema-Test-Suite/pull/1318 | Closed by us. https://github.com/json-schema-org/JSON-Schema-Test-Suite/pull/1304 covered it and is merged. |

Found and not filed, because an issue exists or the project documents the limit:

- Ajv: `const`, `enum` and `uniqueItems` throw for an object with a member named `toString` or `valueOf`. It
  was https://github.com/ajv-validator/ajv/issues/2624, which upstream closed as completed.
- Ajv: `$dynamicRef` with a URI before the fragment. It is https://github.com/ajv-validator/ajv/issues/1709.
- Ajv: `$dynamicRef` to a plain `$anchor`. It has the same cause as
  https://github.com/ajv-validator/ajv/issues/1745.
- Ajv and Python jsonschema: 1.2 is not a multiple of 0.1. Ajv documents it and has the `multipleOfPrecision`
  option. The Python jsonschema maintainer has closed the same report before as intended behaviour.

Next for these two projects: answer reviews on the two open pull requests. Nothing else is prepared.

## Keeping this file current

- When a pull request, issue or comment goes upstream, add it to the right table.
- When upstream merges a change, the next sync merge removes the fork's copy. Then update the row.
- When upstream declines a change, write "Declined" and the reason in the row. The change stays on the fork.
- Set "Last reviewed" each time the file is checked against upstream.
