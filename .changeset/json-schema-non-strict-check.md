---
'@cfworker/json-schema': minor
---

Add `checkSchema`, which checks a draft 2020-12 schema as Ajv does when it compiles one without strict mode. It reads the whole schema and reports only a schema that is invalid against the meta-schema, a `$ref` that does not resolve, or a keyword that cannot be evaluated, such as an invalid `pattern`. A strict mode restriction, such as an unknown keyword, is accepted and does not hide such an error. `checkSchemaStrict` is unchanged.
