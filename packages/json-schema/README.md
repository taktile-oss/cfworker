# @cfworker/json-schema

![](https://badgen.net/bundlephobia/minzip/@cfworker/json-schema)
![](https://badgen.net/bundlephobia/min/@cfworker/json-schema)
![](https://badgen.net/bundlephobia/dependency-count/@cfworker/json-schema)
![](https://badgen.net/bundlephobia/tree-shaking/@cfworker/json-schema)
![](https://badgen.net/npm/types/@cfworker/json-schema?icon=typescript)

A JSON schema validator that will run on Cloudflare workers. Supports drafts 4, 7, 2019-09, and 2020-12.

This library is validated against the [json-schema-test-suite](https://github.com/json-schema-org/JSON-Schema-Test-Suite), a series of approximately 4,500 assertions maintained along with the json-schema specification. A small set of test cases are intentionally not supported due to performance constraints or lack of feature use. These list of unsupported features are maintained in [test/unsupported.ts](./test/unsupported.ts). While this library is not the fastest due to lack of code generation, it's consistently among the [most spec compliant](https://json-schema.org/implementations.html#benchmarks).

## Background

_Why another JSON schema validator?_

Cloudflare workers do not have APIs required by [Ajv](https://ajv.js.org/) schema compilation (`eval` or `new Function(code)`).
If possible use Ajv in a build step to precompile your schema. Otherwise this library could work for you.

## Basic usage

```js
import { Validator } from '@cfworker/json-schema';

const validator = new Validator({ type: 'number' });

const result = validator.validate(7);
```

## Specify meta schema draft

```js
const validator = new Validator({ type: 'number' }, '4'); // draft-4
```

## Add schemas

```js
const validator = new Validator({
  $id: 'https://foo.bar/baz',
  $ref: '/beep'
});

validator.addSchema({ $id: 'https://foo.bar/beep', type: 'boolean' });
```

## Include all errors

By default the validator stops processing after the first error. Set the `shortCircuit` parameter to `false` to emit all errors.

```js
const shortCircuit = false;

const draft = '2019-09';

const schema = {
  type: 'object',
  required: ['name', 'email', 'number', 'bool'],
  properties: {
    name: { type: 'string' },
    email: { type: 'string', format: 'email' },
    number: { type: 'number' },
    bool: { type: 'boolean' }
  }
};

const validator = new Validator(schema, draft, shortCircuit);

const result = validator.validate({
  name: 'hello',
  email: 5, // invalid type
  number: 'Hello' // invalid type
  bool: 'false' // invalid type
});
```

## Options

`Validator` takes options as its fourth argument. Both are off by default.

```js
const validator = new Validator(schema, '2020-12', true, {
  nullable: true,
  dynamicRef: 'ajv'
});
```

- `nullable: true` evaluates the `nullable` keyword of OpenAPI 3.0 as [Ajv](https://ajv.js.org/json-schema.html#nullable) does: a schema with `nullable: true` and a `type` also accepts `null`. The other keywords of the schema, such as `enum`, still apply to the `null`. Without the option, `nullable` is an unknown keyword and has no effect.
- `dynamicRef: 'ajv'` resolves a draft 2020-12 `$dynamicRef` as Ajv 8 does, which is not what the specification says. Use it only where a schema must keep the verdicts it had under Ajv. The reference goes to the first schema with that `$dynamicAnchor` that the evaluation has entered so far. When there is none, it goes to the root of the schema being evaluated: the document root, or the target of the innermost `$ref`. A static `$anchor`, or a `$dynamicAnchor` that the evaluation has not entered (one that is only under `$defs`, for example), is not used, and a reference with no anchor is not an error. As in Ajv without `allErrors`, a schema stops at its first failing keyword, whatever `shortCircuit` says, and `if` without `then` and `else` is not evaluated. The default, `'2020-12'`, follows the specification.

  ```js
  const schema = {
    type: 'object',
    properties: { child: { $dynamicRef: '#node' } },
    $defs: { node: { $dynamicAnchor: 'node', type: 'string' } }
  };

  new Validator(schema, '2020-12').validate({ child: 'a' }).valid; // true
  new Validator(schema, '2020-12').validate({ child: {} }).valid; // false

  const ajvLike = new Validator(schema, '2020-12', true, { dynamicRef: 'ajv' });
  ajvLike.validate({ child: 'a' }).valid; // false: checked against the root
  ajvLike.validate({ child: {} }).valid; // true
  ```

`StrictValidator` takes the same options as its fourth argument, after its strict mode options and `shortCircuit`.

## Strict mode

By default a schema is taken as it is: an unknown keyword, an unknown format or a `$ref` that leads nowhere is ignored, and the mistake goes unnoticed. Strict mode reports such a schema before any value is validated. It follows [Ajv's strict mode](https://ajv.js.org/strict-mode.html) (Ajv 8 with `strict: true`, the draft 2020-12 vocabularies and [ajv-formats](https://github.com/ajv-validator/ajv-formats)) and uses its error messages, without generating code.

Strict mode is opt-in and supports draft 2020-12 only. Code that does not import it does not bundle it.

```js
import { StrictValidator } from '@cfworker/json-schema';

// throws a StrictModeError: strict mode: unknown keyword: "tpye"
new StrictValidator({ tpye: 'number' });

// a Validator for draft 2020-12
const validator = new StrictValidator({ type: 'number' });

const result = validator.validate(7);
```

To check a schema without creating a validator, call `checkSchemaStrict`. It returns `null`, or the first error:

```js
import { checkSchemaStrict } from '@cfworker/json-schema';

const error = checkSchemaStrict({
  type: 'object',
  properties: { name: { type: 'string', minimum: 1 } }
});
// {
//   kind: 'strictTypes',
//   message: 'strict mode: missing type "number" for keyword "minimum" at "#/properties/name" (strictTypes)',
//   path: '#/properties/name/minimum'
// }
```

A schema passes when it:

- is valid against the draft 2020-12 meta-schema (`kind: 'schema'`)
- uses only known keywords (`'unknownKeyword'`) and known formats (`'unknownFormat'`)
- has no keyword without effect, such as `if` without `then` and `else`, or `minContains` without `contains` (`'ignoredKeyword'`)
- declares the `type` that its keywords apply to, and lists one type, or one type and `"null"` (`'strictTypes'`)
- defines every property it requires in `properties` (`'strictRequired'`)
- gives each `prefixItems` tuple a fixed length with `minItems` and `maxItems` or `items: false` (`'strictTuples'`)
- has no property in `properties` that also matches a pattern in `patternProperties` (`'strictSchema'`)
- holds only references that resolve within the schema (`'ref'`)
- has valid regular expressions, and no keyword that cannot be evaluated (`'compile'`)

Options, as the second argument of `StrictValidator`, `checkSchemaStrict` and `assertSchemaStrict`:

```js
const options = {
  // accept `type: ['string', 'number']`
  allowUnionTypes: true,
  // accept more keywords: with any value, or with a value of the given type(s)
  keywords: { label: true, hidden: 'boolean', weight: ['number', 'string'] },
  // accept more formats
  formats: ['ticket-id']
};
```

### Checking a schema without strict mode

`checkSchema` reads the whole schema like `checkSchemaStrict`, but reports only what Ajv reports when it compiles a schema with `strict: false`: a schema that is not valid against the meta-schema (`'schema'`), a `$ref` that does not resolve within the schema (`'ref'`), and a keyword that cannot be evaluated, such as a `pattern` that is not a regular expression (`'compile'`). The strict mode restrictions are accepted and do not hide such an error:

```js
import { checkSchema } from '@cfworker/json-schema';

checkSchema({ tpye: 'number' }); // null

checkSchema({ tpye: 'number', properties: { a: { $ref: '#/missing' } } });
// {
//   kind: 'ref',
//   message: "can't resolve reference #/missing from id #",
//   path: '#/properties/a/$ref'
// }
```

It takes the same options. A keyword from `keywords` that has a type must still have a value of that type.

### Checking a schema against the meta-schema only

`checkMetaSchema` checks a schema against the draft 2020-12 meta-schema and nothing else, as Ajv's `validateSchema` does. It resolves and compiles nothing, so a `$ref` that leads nowhere or a `pattern` that is not a regular expression passes. It takes no options and returns `null` or an error of kind `'schema'`:

```js
import { checkMetaSchema } from '@cfworker/json-schema';

checkMetaSchema({ type: 'string', $ref: '#/missing' }); // null

checkMetaSchema({ type: 'text' });
// {
//   kind: 'schema',
//   message: 'schema is invalid: data/type must be equal to one of the allowed values',
//   path: '#/type'
// }
```

The known keywords and formats are exported as `strictKeywords` and `strictFormats`. They are the ones Ajv knows, which differ from the ones this library evaluates:

- `$anchor` is not known. Add it with `keywords: { $anchor: true }`; references to the anchor are then resolved.
- `nullable` passes strict mode, but `validate` evaluates it only with the [`nullable` option](#options).
- `formatMinimum`, `formatMaximum`, `formatExclusiveMinimum`, `formatExclusiveMaximum` and the formats `int32`, `int64`, `float`, `double`, `byte`, `binary`, `password`, `iso-time` and `iso-date-time` pass strict mode, but `validate` does not evaluate them.
- A schema added later with `addSchema` is not seen: a `$ref` to it is reported.
