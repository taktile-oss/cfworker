---
'@cfworker/json-schema': minor
---

Add two options to `Validator` and `StrictValidator`, both off by default. `nullable: true` evaluates the `nullable` keyword as Ajv does: a schema with `nullable: true` and a `type` also accepts `null`. `dynamicRef: 'ajv'` resolves a draft 2020-12 `$dynamicRef` as Ajv 8 does instead of as the specification says, for schemas that must keep the verdicts they had under Ajv: the reference goes to the first `$dynamicAnchor` of that name that the evaluation has entered, or else to the root of the schema being evaluated, and a reference with no anchor is not an error.
