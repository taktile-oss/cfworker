# Upstreaming plan

The aim is that this fork goes to zero. At the end the downstream application installs a released
`@cfworker/json-schema` from the registry, and this repository is archived.

The fork carries two kinds of change:

- **Changes that follow the JSON Schema specification.** They go to cfworker/cfworker.
- **The Ajv interface.** The downstream application replaced Ajv with this library, and on the day of the switch
  every verdict and every error message had to stay the same. So the fork copies Ajv in several places. That
  was a bridge. The downstream application leaves it one part at a time, and each part is then deleted here.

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

## Track 1: changes that go upstream

State on 2026-12-28.

| Change | Fork pull requests | State |
| --- | --- | --- |
| `$dynamicRef` and `$dynamicAnchor` of draft 2020-12 | [1](https://github.com/taktile-oss/cfworker/pull/1) | Done. Merged as https://github.com/cfworker/cfworker/pull/378 and released in 4.2.0. [14](https://github.com/taktile-oss/cfworker/pull/14) removed the fork's copy. |
| No throw for a property name with a lone surrogate | part of [7](https://github.com/taktile-oss/cfworker/pull/7) | Merged on 2026-12-28 as https://github.com/cfworker/cfworker/pull/385. Not released yet: the newest release is 4.2.0. The fork's copy stays until the release. |
| A `$ref` with a JSON Pointer into `examples`, `enum`, `const` or `default` resolves | part of [8](https://github.com/taktile-oss/cfworker/pull/8) | Declined. Sent on 2026-12-27 as https://github.com/cfworker/cfworker/pull/386 and closed on 2026-12-28. The maintainer leans toward leaving the case unsupported: the specification leaves it undefined, also in the text of its coming stable version, he measured a small slowdown on existing paths, and he found correctness problems in the change. No real schema of the downstream application needs it. Handled downstream: `cfworker-strict` refuses such a reference when the schema is checked (https://github.com/taktile-oss/cfworker-strict/pull/2). The fork's copy is deleted when the downstream application no longer pins a commit with it. |

Three more changes were assessed on 2026-12-27 against upstream `main` (4.2.0). They are not defects of upstream, so
they are not sent. They exist here only to match Ajv, and they leave with the schema checks of Track 2:

| Change | Fork pull requests | What upstream does | How the downstream application handles it |
| --- | --- | --- | --- |
| A malformed `$id` is ignored | part of [7](https://github.com/taktile-oss/cfworker/pull/7) | The constructor throws `TypeError: Invalid URL`. The schema is not valid, so an early throw is allowed. | Catch the error where it builds the validator, and report the schema as not valid. |
| A malformed `$ref` does not throw | part of [8](https://github.com/taktile-oss/cfworker/pull/8) | The same. | The same. |
| An error for a `$ref` cycle that holds only references | part of [9](https://github.com/taktile-oss/cfworker/pull/9) | `validate` throws `RangeError`. The specification leaves such a schema undefined. | Catch the `RangeError`, or find the cycle in its own schema check. |

Found on the way, and sent on 2026-12-28 as https://github.com/cfworker/cfworker/pull/389. Open. The fork does
not change them:

- Upstream writes the keyword location of `dependentRequired` as `#/dependantRequired`.
- The error text of `maxProperties` says "does not have at least".
- The error text of `exclusiveMinimum` says "is less than" for a value equal to the limit.
- The draft 4 error texts of `minimum` and `maximum` have two spaces before the limit.

When upstream declines one of these, the downstream application handles the case in its own code, and the
change is deleted here.

## Track 2: leaving the Ajv interface

Each row is one part of the interface. The downstream application stops using it, and then it is deleted
here together with its tests and fixtures.

| Part | What it copies from Ajv | How the downstream application leaves it |
| --- | --- | --- |
| `inheritedProperties` option | `required` and the dependency keywords count an inherited property, such as `constructor`, as present. | Turn the option off. The specification counts own properties only. |
| `multipleOf: 'ajv'` option | Division in floating point, so 0.3 is not a multiple of 0.1. | Turn the option off. The default divides in decimal arithmetic. |
| `dynamicRef: 'ajv'` option | Ajv 8's own resolution of `$dynamicRef`. | Turn the option off. The default follows the specification. |
| `formats: 'ajv'` option, with `formatMinimum`, `formatMaximum` and the two exclusive forms | The formats of ajv-formats 3, and its limit keywords. | Turn the option off. A schema that uses a limit keyword or an Ajv-only format is rewritten first. |
| `nullable` option | The OpenAPI 3.0 keyword `nullable`. | Rewrite `nullable: true` as a `type` that includes `"null"`, when a schema is saved or loaded. Then turn the option off. |
| `ajvError`, `firstAjvError` and `metaSchemaError` | The text and the path of the error that Ajv reports first. | The application writes its own messages. It finds the problem in the standard output of `validate` (`keyword`, `keywordLocation`, `instanceLocation`, taking the first unit that does not only wrap another unit) and reads the limit from the schema. It shows no text of this library or of Ajv, so the texts can be written for its users and translated. |
| `checkSchema` and `checkMetaSchema`, with the bundled draft 2020-12 meta-schema | What Ajv accepts as a schema without strict mode. `checkMetaSchema` is the meta-schema check alone. | Validate the schema against the draft 2020-12 meta-schema with a plain `Validator`. The application bundles the meta-schema, and removes its `format` keywords first, because this library asserts them. A reference that does not resolve, or a `pattern` that is not a regular expression, shows as an error thrown by `validate`. Both functions are also in `cfworker-strict`. |
| Strict mode: `StrictValidator`, `checkSchemaStrict`, `assertSchemaStrict`, `strictKeywords`, `strictFormats` | Ajv's strict mode: unknown keywords, unknown formats, union types and its other rules. | The checks move unchanged to a package of their own, [`cfworker-strict`](https://github.com/taktile-oss/cfworker-strict). It uses only the public exports of the upstream library, and it keeps the fixtures recorded from Ajv, so the application refuses the same schemas as before. It needs neither the fix for lone surrogates nor `$dynamicRef` in the library: it passes its tests with the 4.1.8 release. Validate with a plain `Validator`. |
| Differential tests against Ajv and Python jsonschema ([3](https://github.com/taktile-oss/cfworker/pull/3)) | Not applicable. They prove that the parts above match Ajv. | Each part's tests go when the part goes. The official test suite, which upstream runs, covers the specification. The application keeps its own no-eval test. |
| The export `decodeURIComponentTotal` | Not applicable. It decodes a pointer token that holds a lone surrogate. Upstream pull request 385 does not export it. | Keep a copy of the function in the application. |
| The `json-schema` and `sync-upstream` workflows | Not applicable. | They go when the fork is archived. |

Fork pull requests that added these parts: [2](https://github.com/taktile-oss/cfworker/pull/2),
[4](https://github.com/taktile-oss/cfworker/pull/4), [5](https://github.com/taktile-oss/cfworker/pull/5),
[6](https://github.com/taktile-oss/cfworker/pull/6), [9](https://github.com/taktile-oss/cfworker/pull/9),
[10](https://github.com/taktile-oss/cfworker/pull/10) and [11](https://github.com/taktile-oss/cfworker/pull/11).

### Rules for removing a part

- **Measure first.** The downstream application runs its stored schemas with the part on and with it off, and
  counts the verdicts and messages that differ. The numbers stay in the downstream application's own tracker,
  because this repository is public.
- **One part for each downstream release.** A regression then points at one change.
- **A person decides** before a removal changes a verdict or a text that a user of the application sees.
- **Delete here last.** A part is deleted only when the commit that the downstream application pins no longer
  uses it. The deletion is a normal change on this fork, with a tag.
- **Nothing new.** The Ajv interface gets no new part. A new need is met in the downstream application or
  offered upstream.

## Steps, in order

1. **Send the Track 1 fixes upstream.** They do not depend on anything else.
2. **Measure every Track 2 part** on the downstream application's schemas. The result can change the order
   below.
3. **Turn off the options that few schemas can reach:** `inheritedProperties`, then `multipleOf: 'ajv'`, then
   `dynamicRef: 'ajv'`.
4. **Turn off `formats: 'ajv'`,** after the schemas that use a limit keyword or an Ajv-only format are
   rewritten.
5. **Turn off `nullable`,** after the rewrite to `type` is in place.
6. **Move the error messages** into the downstream application. `ajvError`, `firstAjvError` and
   `metaSchemaError` go.
7. **Move the schema checks** out of this library, to the `cfworker-strict` package. The downstream
   application takes strict mode from there. `checkSchema`, `checkMetaSchema` and strict mode go here, and
   the last differential tests with them.
8. **Install the released upstream package** in the downstream application, in place of a build of this fork.
   This needs every Track 1 change to be released upstream or handled downstream.
9. **Archive this repository.**

Steps 3 to 7 change what the downstream application accepts or shows, so each one is planned and tracked
there. This file records only which parts are still here. Steps 6 and 7 do not depend on steps 3 to 5, and
can go first.

## Progress

| Step | State on 2026-12-27 |
| --- | --- |
| 1 | `$dynamicRef` is merged upstream. Two pull requests are open upstream. Nothing else is left to send. |
| 2 | Started in the downstream application. The numbers are in its own tracker. |
| 3 to 5 | Started in the downstream application for its built-in schemas. For the schemas that its users write, they wait for the measurement of step 2. |
| 6 and 7 | Step 6 is queued in the downstream application. For step 7, the package https://github.com/taktile-oss/cfworker-strict exists since 2026-12-28, and the downstream application does not use it yet. No part is deleted here yet. |
| 8 and 9 | Not started. |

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
- When upstream declines a change, write "Declined" and the reason in the row, and how the downstream
  application handles the case.
- When a Track 2 part is deleted, remove its row and update "Progress".
- Set "Last reviewed" each time the file is checked against upstream.
