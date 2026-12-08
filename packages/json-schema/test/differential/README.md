# Differential tests

The official JSON-Schema-Test-Suite checks the validator against hand-written cases. These tests add generated ones: draft 2020-12 schemas and instances for which two independent implementations computed the verdict (valid or invalid).

| File                      | What it is                                                               |
| ------------------------- | ------------------------------------------------------------------------ |
| `fixtures.json`           | Cases on which Python `jsonschema`, ajv and this library agree.          |
| `disagreements.json`      | Cases on which they do not, grouped by cause, with a justification each. |
| `generate.mjs`            | Regenerates both files.                                                  |
| `schemas.mjs`             | `fast-check` arbitraries for the schemas.                                |
| `instances.mjs`           | Derives instances from a schema and mutates them.                        |
| `oracle.py`               | Computes the reference verdicts with `Draft202012Validator`.             |
| `../differential.spec.ts` | Replays both fixtures against the library.                               |

The seed, the number of schemas and cases, the split of valid and invalid cases, and the versions of the oracles are in the `meta` object at the top of each fixture.

## Why the oracles run offline

The package's tests run in the Cloudflare Workers runtime, which has no `eval` and no `new Function`. ajv compiles schemas with `new Function`, and Python does not run there at all. So the generator runs in Node, and the test bundle only reads the JSON it wrote.

## Oracles

- **Python `jsonschema`**, `Draft202012Validator`, with format assertion off (the default). This is the reference verdict.
- **ajv**, `ajv/dist/2020` with `strict: false` and `validateFormats: false`.

`generate.mjs` pins the versions of Python and `jsonschema`. `package.json` pins ajv.

## Regenerating

You need Node and [`uv`](https://docs.astral.sh/uv/). `uv` runs Python with `jsonschema` in a throwaway environment; nothing is installed globally.

```sh
npm run differential:generate
```

The output is the same on every run, because the seed is fixed. Change `SEED` or `SCHEMAS` at the top of `generate.mjs` to get other cases.

The generator builds the library and runs it too, but only to sort the cases into the two files. It does not decide what the right verdict is.

## How cases are generated

`schemas.mjs` builds schemas from fragments, one per group of keywords: `type`, `const`, `enum`, the numeric, string, array and object limits, `properties`, `patternProperties`, `additionalProperties`, `propertyNames`, `prefixItems`, `items`, `contains`, `allOf`, `anyOf`, `oneOf`, `not`, `if`/`then`/`else`, `dependentRequired`, `dependentSchemas`, `unevaluatedProperties`, `unevaluatedItems`, and references (`$ref` to `$defs`, `$anchor`, `$dynamicRef` with `$dynamicAnchor`). Three document shapes put several schema resources on the evaluation path, so that `$dynamicRef` has a dynamic scope to search.

Random instances are almost always invalid. So `instances.mjs` first derives two instances that try to satisfy the schema, then mutates them in one place, and adds one more that is random or mutated twice.

Patterns, strings and numbers come from small fixed pools that Python and JavaScript read the same way. A difference in verdict then points at a validator, not at a regular expression dialect.

A few schemas probe things that the 2020-12 keyword list does not cover but that user-written schemas contain: `format`, the legacy `dependencies` keyword, decimal fractions with `multipleOf`, and properties named `constructor`, `toString` and `__proto__`.

## Disagreements

Nothing is dropped. A case goes to `disagreements.json` when the library or ajv differs from Python. Each group there has:

- `correct`: which implementation follows the 2020-12 specification;
- `justification`: why, in one line;
- `groups`: the schemas and instances, with the verdict of Python, ajv and the library.

`generate.mjs` assigns a case to a group with an experiment where one exists: it changes one thing (for example, it removes `format` from the schema) and checks that the disagreement goes away. It stops with an error when a case fits no group. A new kind of disagreement therefore needs a person to read it and add a group before the fixtures can be written.

The spec asserts that the library still returns the verdict recorded in `disagreements.json`. If you change that behaviour on purpose, regenerate the fixtures.
