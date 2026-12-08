---
'@cfworker/json-schema': minor
---

Add an opt-in strict mode for draft 2020-12 schemas. `checkSchemaStrict`, `assertSchemaStrict` and `StrictValidator` report a schema that is invalid against the meta-schema, uses an unknown keyword or format, has a keyword without effect, breaks the strict types, strict required or strict tuples rules, or holds a `$ref` that does not resolve. The rules and messages follow Ajv's strict mode. `Validator` is unchanged.
