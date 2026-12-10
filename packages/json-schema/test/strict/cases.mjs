// Schemas replayed by `generate-fixtures.mjs` through ajv and by
// `../strict.spec.ts` through `checkSchemaStrict` and `checkSchema`.

const string = { type: 'string' };
const object = extra => ({ type: 'object', ...extra });

/** Every case runs once per variant. */
export const variants = [
  { name: 'defaults', options: {} },
  { name: 'allowUnionTypes', options: { allowUnionTypes: true } },
  {
    name: 'allowUnionTypes, extra keywords and formats',
    options: {
      allowUnionTypes: true,
      keywords: {
        label: true,
        hints: true,
        sample: true,
        hidden: 'boolean',
        unit: 'string',
        layout: 'object',
        aliases: 'array',
        weight: ['number', 'boolean']
      },
      formats: ['ticket-id']
    }
  }
];

const annotations = {
  $defs: object({ $defs: { a: string } }),
  $id: object({ $id: 'https://example.com/schema' }),
  '$schema 2020-12': object({
    $schema: 'https://json-schema.org/draft/2020-12/schema'
  }),
  '$schema draft-07': object({
    $schema: 'http://json-schema.org/draft-07/schema#'
  }),
  $comment: object({ $comment: 'note' }),
  $vocabulary: object({
    $vocabulary: { 'https://json-schema.org/draft/2020-12/vocab/core': true }
  }),
  title: object({ title: 'Title' }),
  description: object({ description: 'Text' }),
  default: { type: 'string', default: 'a' },
  examples: { type: 'string', examples: ['a'] },
  deprecated: { type: 'string', deprecated: true },
  readOnly: { type: 'string', readOnly: true },
  writeOnly: { type: 'string', writeOnly: true },
  definitions: object({ definitions: { a: string } }),
  $async: object({ $async: false }),
  contentMediaType: { type: 'string', contentMediaType: 'text/plain' },
  contentEncoding: { type: 'string', contentEncoding: 'base64' },
  contentSchema: { type: 'string', contentSchema: { invalidKeyword: true } },
  nullable: { type: 'string', nullable: true },
  dependencies: object({
    properties: { a: string, b: string },
    dependencies: { a: ['b'] }
  }),
  'format limits': {
    type: 'string',
    format: 'date',
    formatMinimum: '2020-01-01',
    formatMaximum: '2030-01-01',
    formatExclusiveMinimum: '2019-01-01',
    formatExclusiveMaximum: '2031-01-01'
  }
};

const keywords = {
  $anchor: { type: 'string', $anchor: 'name' },
  discriminator: object({
    discriminator: { propertyName: 'kind' },
    properties: { kind: string },
    required: ['kind'],
    oneOf: [object({ properties: { kind: { const: 'a' } } })]
  }),
  additionalItems: { type: 'array', additionalItems: false },
  'additionalItems beside items': {
    type: 'array',
    items: string,
    additionalItems: false
  },
  'id keyword': { type: 'string', id: 'https://example.com/old' },
  'unknown keyword at the root': { type: 'string', invalidKw: 1 },
  'unknown keyword with an undefined-like null value': {
    type: 'string',
    invalidKw: null
  },
  'number limits': {
    type: 'number',
    minimum: 0,
    maximum: 9,
    exclusiveMinimum: -1,
    exclusiveMaximum: 10,
    multipleOf: 1
  },
  'integer limits': { type: 'integer', minimum: 0, multipleOf: 2 },
  'string limits': {
    type: 'string',
    minLength: 1,
    maxLength: 5,
    pattern: '^a'
  },
  'array limits': {
    type: 'array',
    items: string,
    minItems: 1,
    maxItems: 3,
    uniqueItems: true
  },
  'object limits': object({
    properties: { a: string },
    required: ['a'],
    minProperties: 1,
    maxProperties: 2,
    additionalProperties: false,
    propertyNames: { pattern: '^a' }
  }),
  'const and enum': object({
    properties: { a: { const: 1 }, b: { enum: ['x', 'y'] } }
  }),
  'empty enum': { enum: [] },
  combinators: object({
    properties: { a: string },
    anyOf: [object({ properties: { a: { type: 'string', minLength: 1 } } })],
    allOf: [{ required: ['a'] }],
    not: object({ required: ['a'], properties: { a: { const: 'no' } } })
  }),
  oneOf: { oneOf: [{ type: 'string' }, { type: 'number' }] },
  'if then else': object({
    properties: { a: string, b: string },
    if: { properties: { a: { const: 'x' } }, required: ['a'] },
    then: { properties: { b: string }, required: ['b'] },
    else: { properties: { b: { type: 'string', maxLength: 0 } } }
  }),
  'dependent keywords': object({
    properties: { a: string, b: string },
    dependentRequired: { a: ['b'] },
    dependentSchemas: { a: { required: ['b'] } }
  }),
  contains: {
    type: 'array',
    contains: string,
    minContains: 1,
    maxContains: 2
  },
  unevaluated: object({
    properties: { a: string },
    unevaluatedProperties: false
  }),
  unevaluatedItems: {
    type: 'array',
    prefixItems: [string],
    minItems: 1,
    maxItems: 1,
    unevaluatedItems: false
  },
  patternProperties: object({ patternProperties: { '^x-': string } }),
  'full tuple closed by items': {
    type: 'array',
    prefixItems: [string],
    minItems: 1,
    items: false
  },
  'full tuple closed by maxItems': {
    type: 'array',
    prefixItems: [string, { type: 'number' }],
    minItems: 2,
    maxItems: 2
  },
  'boolean subschemas': object({
    properties: { a: true, b: false },
    additionalProperties: true
  }),
  'empty schema': {},
  'extra keywords': object({
    label: 'Top',
    layout: { columns: 2 },
    properties: {
      a: {
        type: 'string',
        label: 'A',
        hints: ['short'],
        sample: 'a',
        unit: 'kg',
        aliases: ['b']
      },
      b: { type: 'string', hidden: true, weight: 2 },
      c: { type: 'string', weight: false }
    }
  }),
  'extra keyword with a mistyped boolean': { type: 'string', hidden: 'yes' },
  'extra keyword with a mistyped string': { type: 'string', unit: 1 },
  'extra keyword with a mistyped object': { type: 'string', layout: [] },
  'extra keyword with a mistyped array': { type: 'string', aliases: {} },
  'extra keyword with a mistyped union': { type: 'string', weight: 'heavy' },
  'extra keyword with a null value': { type: 'string', layout: null }
};

const formats = {
  ...Object.fromEntries(
    [
      'date',
      'time',
      'date-time',
      'iso-time',
      'iso-date-time',
      'duration',
      'uri',
      'uri-reference',
      'uri-template',
      'url',
      'email',
      'hostname',
      'ipv4',
      'ipv6',
      'regex',
      'uuid',
      'json-pointer',
      'json-pointer-uri-fragment',
      'relative-json-pointer',
      'byte',
      'password',
      'binary',
      'ticket-id',
      'not-a-format',
      'idn-email',
      'idn-hostname',
      'iri',
      'iri-reference'
    ].map(format => [`format ${format}`, { type: 'string', format }])
  ),
  'format int32': { type: 'integer', format: 'int32' },
  'format int64': { type: 'integer', format: 'int64' },
  'format float': { type: 'number', format: 'float' },
  'format double': { type: 'number', format: 'double' },
  'format without type': { format: 'date' },
  'format on a boolean': { type: 'boolean', format: 'date' },
  'unknown format on a number': { type: 'number', format: 'not-a-format' },
  'format that is not a string': { type: 'string', format: 1 },
  'formatMaximum on email': {
    type: 'string',
    format: 'email',
    formatMaximum: 'a@example.com'
  },
  'formatMaximum on an extra format': {
    type: 'string',
    format: 'ticket-id',
    formatMaximum: 'T-9'
  },
  'formatMaximum on an unknown format': {
    type: 'string',
    format: 'not-a-format',
    formatMaximum: 'a'
  },
  'formatMinimum on date-time': {
    type: 'string',
    format: 'date-time',
    formatMinimum: '2020-01-01T00:00:00Z'
  },
  'formatExclusiveMinimum on time': {
    type: 'string',
    format: 'time',
    formatExclusiveMinimum: '10:00:00Z'
  },
  'formatMaximum without format': { type: 'string', formatMaximum: 'a' },
  'formatMinimum that is not a string': {
    type: 'string',
    format: 'date',
    formatMinimum: 0
  }
};

const unions = {
  'nullable union': object({ properties: { a: { type: ['string', 'null'] } } }),
  'real union': object({ properties: { a: { type: ['string', 'number'] } } }),
  'union of three types': { type: ['string', 'number', 'null'] },
  'union with a typed keyword': { type: ['string', 'number'], minLength: 1 },
  'single type in an array': { type: ['string'], minLength: 1 },
  'union at the root': { type: ['object', 'array'] },
  'null union beside nullable': { type: ['string', 'null'], nullable: true },
  'number and integer': { type: ['number', 'integer'] }
};

const strict = {
  'nullable that is not a boolean': { type: 'string', nullable: 'yes' },
  'nullable without type': { nullable: true },
  'nullable false with null type': { type: 'null', nullable: false },
  'nullable false': { type: 'string', nullable: false },
  'keyword without type': { minimum: 1 },
  'keyword of another type': { type: 'string', minimum: 1 },
  'number keyword on an integer': { type: 'integer', maximum: 1 },
  'string keyword on a nullable number': {
    type: ['number', 'null'],
    maxLength: 1
  },
  'properties without type': { properties: { a: string } },
  'items without type': { items: string },
  'required without type': { required: ['a'] },
  'type not allowed by context': {
    type: 'string',
    anyOf: [{ type: 'number' }]
  },
  'type narrowed by allOf': {
    type: ['string', 'null'],
    allOf: [{ type: 'string', minLength: 1 }]
  },
  'integer narrows a number context': {
    type: 'number',
    anyOf: [{ type: 'integer', minimum: 1 }]
  },
  'number does not narrow an integer context': {
    type: 'integer',
    anyOf: [{ type: 'number' }]
  },
  'typed keyword under a typed combinator': object({
    properties: { a: string },
    anyOf: [{ required: ['a'] }, { properties: { b: string }, required: ['b'] }]
  }),
  'typed keyword under an untyped combinator': {
    anyOf: [{ minLength: 1 }]
  },
  'not with another type': { type: 'string', not: { type: 'number' } },
  'undefined required property': object({ required: ['a'] }),
  'required property defined in properties': object({
    properties: { a: string },
    required: ['a']
  }),
  'required defined in allOf sibling': object({
    allOf: [{ properties: { a: string } }, { required: ['a'] }]
  }),
  'required defined by the parent of an allOf branch': object({
    properties: { a: string },
    allOf: [{ required: ['a'] }]
  }),
  'required defined only by patternProperties': object({
    patternProperties: { '^a$': string },
    required: ['a']
  }),
  'required property defined only under if': object({
    required: ['a'],
    if: { properties: { a: string } },
    then: {},
    else: {}
  }),
  'required key defined by an if subschema': object({
    if: { properties: { k: { const: 'x' } } },
    then: { required: ['k'] }
  }),
  'required key defined by a $ref sibling': object({
    $ref: '#/$defs/Base',
    required: ['a'],
    $defs: { Base: object({ properties: { a: string } }) }
  }),
  'required key defined by a $ref sibling used twice': object({
    properties: {
      first: object({ $ref: '#/$defs/Base', required: ['a'] }),
      second: object({ $ref: '#/$defs/Base', required: ['a'] })
    },
    $defs: { Base: object({ properties: { a: string } }) }
  }),
  'required under dependentSchemas': object({
    properties: { a: string },
    dependentSchemas: { a: { required: ['b'] } }
  }),
  'required in a nested object': object({
    properties: { a: object({ required: ['b'] }) }
  }),
  'open tuple': { type: 'array', prefixItems: [string] },
  'tuple with minItems only': {
    type: 'array',
    prefixItems: [string],
    minItems: 1
  },
  'tuple with a different maxItems': {
    type: 'array',
    prefixItems: [string],
    minItems: 1,
    maxItems: 2
  },
  'tuple closed by items without minItems': {
    type: 'array',
    prefixItems: [string],
    items: false
  },
  'tuple with an items schema': {
    type: 'array',
    prefixItems: [string],
    minItems: 1,
    items: string
  },
  'tuple inside a property': object({
    properties: { pair: { type: 'array', prefixItems: [string, string] } }
  }),
  'required under if without properties': object({
    properties: { a: string, b: string },
    if: { required: ['a'] },
    then: { required: ['b'] }
  }),
  'if alone': { type: 'string', if: { minLength: 1 } },
  'then alone': { type: 'string', then: { minLength: 1 } },
  'else alone': { type: 'string', else: { minLength: 1 } },
  'if with else': {
    type: 'string',
    if: { minLength: 1 },
    else: { maxLength: 0 }
  },
  'missing $ref as the only keyword of then': object({
    if: { properties: { k: string } },
    then: { $ref: '#/$defs/missing' }
  }),
  'missing $ref as the only keyword of else': object({
    if: { properties: { k: string } },
    else: { $ref: '#/$defs/missing' }
  }),
  'strictRequired error under an if whose then holds only a $ref': object({
    properties: { kind: string },
    if: { required: ['kind'] },
    then: { $ref: '#/$defs/A' },
    $defs: { A: {} }
  }),
  'ignored if with missing ref': { type: 'string', if: { $ref: '#/missing' } },
  'strictTypes error under an if whose then cannot fail': object({
    if: { type: 'string', minimum: 1 },
    then: {}
  }),
  'strictTypes error under an if whose else is false': object({
    if: { type: 'string', minimum: 1 },
    else: false
  }),
  'unknown keyword under then': object({
    properties: { a: string },
    if: { required: ['a'] },
    then: { invalidKw: 1 }
  }),
  'property matches a pattern': object({
    properties: { foo: { type: 'number' } },
    patternProperties: { '.*': string }
  }),
  'property does not match a pattern': object({
    properties: { foo: { type: 'number' } },
    patternProperties: { '^x-': string }
  }),
  'minContains without contains': { type: 'array', minContains: 1 },
  'maxContains without contains': { type: 'array', maxContains: 1 },
  'minContains above maxContains': {
    type: 'array',
    contains: string,
    minContains: 3,
    maxContains: 1
  },
  'minContains zero': { type: 'array', contains: string, minContains: 0 },
  'minContains zero with maxContains': {
    type: 'array',
    contains: string,
    minContains: 0,
    maxContains: 2
  },
  'recursive anchor false': object({ $recursiveAnchor: false }),
  'recursive anchor true': object({ $recursiveAnchor: true })
};

const structure = {
  'type that is not a type name': object({
    properties: { a: { type: 'nope' } }
  }),
  'type that is a number': { type: 1 },
  'empty type array': { type: [] },
  'duplicate types': { type: ['string', 'string'] },
  'required that is not an array': object({ required: 'a' }),
  'required with a duplicate': object({
    properties: { a: string },
    required: ['a', 'a']
  }),
  'properties that is an array': object({ properties: [] }),
  'property that is not a schema': object({ properties: { a: 1 } }),
  'negative minLength': { type: 'string', minLength: -1 },
  'fractional maxItems': { type: 'array', maxItems: 1.5 },
  'multipleOf zero': { type: 'number', multipleOf: 0 },
  'enum that is not an array': { enum: 'a' },
  'items that is an array': { type: 'array', items: [string] },
  'anyOf that is empty': { anyOf: [] },
  'pattern that is not a string': { type: 'string', pattern: 1 },
  'uniqueItems that is not a boolean': { type: 'array', uniqueItems: 'yes' },
  '$ref that is not a string': { $ref: 1 },
  '$anchor with an invalid name': { type: 'string', $anchor: '1 a' },
  '$id with a fragment': object({ $id: 'https://example.com/a#b' }),
  '$defs that is an array': object({ $defs: [] }),
  'title that is not a string': object({ title: 1 }),
  'deprecated that is not a boolean': object({ deprecated: 'yes' }),
  'dependentRequired that is not a map of arrays': object({
    dependentRequired: { a: 'b' }
  }),
  'invalid subschema deep in a tree': object({
    properties: {
      a: { type: 'array', items: object({ properties: { b: { type: 5 } } }) }
    }
  }),
  'invalid subschema at an escaped property': object({
    properties: { 'a/b~c d': { minLength: '1' } }
  }),
  'schema that is a number': 1,
  'schema that is a string': 'string',
  'schema that is an array': [],
  'schema that is true': true,
  'schema that is false': false
};

const traversal = {
  "$ref inside a nested $id to that resource's $defs": object({
    $id: 'https://example.com/root',
    properties: {
      a: object({
        $id: 'https://example.com/sub',
        properties: { b: { $ref: '#/$defs/x' } },
        $defs: { x: string }
      })
    }
  }),
  "$ref inside a nested $id to the root's $defs": object({
    $id: 'https://example.com/root',
    properties: {
      a: object({
        $id: 'https://example.com/sub',
        properties: { b: { $ref: '#/$defs/x' } }
      })
    },
    $defs: { x: string }
  }),
  "pointer $ref into a nested $id whose target refers to that resource's $defs":
    object({
      $defs: {
        r: object({
          $id: 'https://example.com/r',
          $defs: { x: string },
          properties: { p: { $ref: '#/$defs/x' } }
        })
      },
      properties: { q: { $ref: '#/$defs/r/properties/p' } }
    }),
  '$ref to a nested relative $id whose target refers to a sibling $id': object({
    $id: 'https://example.com/root',
    $defs: {
      c: {
        $id: 'c/',
        $defs: {
          leaf: object({ $id: 'leaf', properties: { v: { $ref: 'other' } } }),
          other: { $id: 'other', type: 'string' }
        }
      }
    },
    properties: { p: { $ref: 'c/leaf' } }
  }),
  'unknown keyword in unreferenced $defs': object({
    $defs: { x: { invalidKw: 1 } }
  }),
  'unknown keyword in referenced $defs': object({
    $defs: { x: { invalidKw: 1 } },
    properties: { a: { $ref: '#/$defs/x' } }
  }),
  'strictTypes error in unreferenced $defs': object({
    $defs: { x: { type: 'string', minimum: 1 } }
  }),
  'unknown keyword under not': { type: 'string', not: { invalidKw: 1 } },
  'unknown keyword under dependentSchemas': object({
    dependentSchemas: { a: { invalidKw: 1 } }
  }),
  'unknown keyword under propertyNames': object({
    propertyNames: { invalidKw: 1 }
  }),
  'unknown keyword under items': { type: 'array', items: { invalidKw: 1 } },
  'unknown keyword under prefixItems': {
    type: 'array',
    prefixItems: [{ invalidKw: 1 }],
    minItems: 1,
    maxItems: 1
  },
  'unknown keyword under contains': {
    type: 'array',
    contains: { invalidKw: 1 }
  },
  'unknown keyword under additionalProperties': object({
    additionalProperties: { invalidKw: 1 }
  }),
  'unknown keyword under unevaluatedProperties': object({
    unevaluatedProperties: { invalidKw: 1 }
  }),
  'unknown keyword under unevaluatedItems': {
    type: 'array',
    unevaluatedItems: { invalidKw: 1 }
  },
  'unknown keyword under patternProperties': object({
    patternProperties: { '^a': { invalidKw: 1 } }
  }),
  'unknown keyword under oneOf': { oneOf: [string, { invalidKw: 1 }] },
  'unknown keyword under allOf': { allOf: [string, { invalidKw: 1 }] },
  'unknown keyword under dependencies': object({
    dependencies: { a: { invalidKw: 1 } }
  }),
  'unknown keyword under contentSchema': {
    type: 'string',
    contentSchema: { type: 'string', minimum: 1 }
  },
  'ref to $defs': object({
    $defs: { user: object({ properties: { name: string } }) },
    properties: { owner: { $ref: '#/$defs/user' } }
  }),
  'ref chain': object({
    $defs: { a: { $ref: '#/$defs/b' }, b: string },
    properties: { x: { $ref: '#/$defs/a' } }
  }),
  'recursive ref': object({
    properties: { child: { $ref: '#' } }
  }),
  'mutually recursive refs': object({
    $defs: {
      a: object({ properties: { b: { $ref: '#/$defs/b' } } }),
      b: object({ properties: { a: { $ref: '#/$defs/a' } } })
    },
    properties: { a: { $ref: '#/$defs/a' } }
  }),
  'remote ref': object({
    properties: { a: { $ref: 'https://example.com/other.json' } }
  }),
  'missing ref': object({ properties: { a: { $ref: '#/$defs/missing' } } }),
  'missing ref at the root': { $ref: '#/$defs/missing' },
  'missing ref in items': {
    type: 'array',
    items: { $ref: '#/$defs/missing' }
  },
  'missing ref in unreferenced $defs': object({
    $defs: { x: { $ref: '#/$defs/missing' } }
  }),
  'missing anchor ref': object({ properties: { a: { $ref: '#missing' } } }),
  'ref to a property schema': object({
    properties: { a: string, b: { $ref: '#/properties/a' } }
  }),
  'ref with an escaped pointer': object({
    $defs: { 'a/b': string, 'c d': string },
    properties: {
      a: { $ref: '#/$defs/a~1b' },
      b: { $ref: '#/$defs/c%20d' }
    }
  }),
  'ref into a prefixItems entry': object({
    $defs: {
      pair: { type: 'array', prefixItems: [string], minItems: 1, maxItems: 1 }
    },
    properties: { a: { $ref: '#/$defs/pair/prefixItems/0' } }
  }),
  'strict error inside a ref target': object({
    $defs: { x: { type: 'string', minimum: 1 } },
    properties: { a: { $ref: '#/$defs/x' } }
  }),
  'ref with sibling keywords': object({
    $defs: { x: string },
    properties: { a: { $ref: '#/$defs/x', type: 'string', minLength: 1 } }
  }),
  "ref target that needs the referring schema's type": object({
    properties: { n: { type: 'number', $ref: '#/$defs/min' } },
    $defs: { min: { minimum: 0 } }
  }),
  'ref to an embedded $id': object({
    $defs: { x: { $id: 'https://example.com/x', type: 'string' } },
    properties: { a: { $ref: 'https://example.com/x' } }
  }),
  'relative ref to an embedded $id under a root $id': object({
    $id: 'https://example.com/root',
    $defs: { x: { $id: 'https://example.com/x', type: 'string' } },
    properties: { a: { $ref: 'x' }, b: { $ref: '/x' } }
  }),
  'ref to a relative embedded $id under a root $id': object({
    $id: 'https://example.com/root',
    $defs: { x: { $id: 'x', type: 'string' } },
    properties: { a: { $ref: 'https://example.com/x' }, b: { $ref: 'x' } }
  }),
  'relative ref to a relative embedded $id without a root $id': object({
    $defs: { x: { $id: 'x', type: 'string' } },
    properties: { a: { $ref: 'x' } }
  }),
  'ref through definitions': object({
    definitions: {
      x: object({ properties: { y: { $ref: '#/definitions/z' } } }),
      z: string
    },
    properties: { a: { $ref: '#/definitions/x' } }
  }),
  'dynamic anchor and ref': object({
    $dynamicAnchor: 'node',
    properties: { child: { $dynamicRef: '#node' } }
  }),
  '$dynamicRef without a target': object({
    properties: { a: { $dynamicRef: '#missing' } }
  }),
  '$dynamicRef to a target with a strictTypes error': object({
    $defs: { n: { $dynamicAnchor: 'node', type: 'string', minimum: 1 } },
    properties: { a: { $dynamicRef: '#node' } }
  }),
  '$dynamicRef that is not a fragment': object({
    $dynamicAnchor: 'node',
    properties: { a: { $dynamicRef: 'https://example.com/other#node' } }
  }),
  $recursiveRef: object({
    $recursiveAnchor: true,
    properties: { child: { $recursiveRef: '#' } }
  }),
  'anchor ref': object({
    $defs: { x: { $anchor: 'x', type: 'string' } },
    properties: { a: { $ref: '#x' } }
  }),
  'enum and const without type': object({
    properties: { a: { enum: [1, 'a'] }, b: { const: null } }
  }),
  'invalid pattern': { type: 'string', pattern: '(' },
  'pattern valid only without the unicode flag': {
    type: 'string',
    pattern: '\\-'
  },
  'invalid pattern in patternProperties': object({
    patternProperties: { '(': string }
  }),
  'additionalProperties schema': object({
    additionalProperties: { type: 'number', minimum: 0 }
  }),
  'dependencies with a schema': object({
    properties: { a: string, b: string },
    dependencies: { a: { required: ['b'] } }
  }),
  'nested arrays': {
    type: 'array',
    items: { type: 'array', items: { type: 'string', maxItems: 1 } }
  },
  'propertyNames with a string keyword': object({
    propertyNames: { maxLength: 3 }
  }),
  'propertyNames with another type': object({
    propertyNames: { type: 'number' }
  }),
  'subschema with extra keywords only': object({
    properties: { a: { label: 'A' }, b: { hidden: 'yes' } }
  })
};

const precedence = {
  'missing ref beside an unknown keyword sibling': object({
    properties: { a: { $ref: '#/missing' }, b: { bad: 1 } }
  }),
  'strictTypes error beside an unknown keyword sibling': object({
    properties: { a: { type: 'string', minimum: 1 }, b: { bad: 1 } }
  }),
  'missing ref beside a strictTypes sibling': object({
    properties: { a: { $ref: '#/missing' }, b: { type: 'string', minimum: 1 } }
  }),
  'strictTypes error beside an unknown format': object({
    properties: { a: { type: 'string', format: 'nope', minimum: 1 } }
  }),
  'strictTypes error beside an unknown keyword in anyOf': object({
    anyOf: [{ type: 'string', minimum: 1 }, { bad: 1 }]
  }),
  'nested missing ref beside a nested unknown keyword': object({
    properties: {
      a: object({ properties: { deep: { $ref: '#/missing' } } }),
      b: object({ properties: { deep: { bad: 1 } } })
    }
  }),
  'strict error in a ref target that holds a ref': object({
    $defs: {
      x: object({ properties: { y: { $ref: '#/$defs/z' } } }),
      z: { type: 'string', minimum: 1 }
    },
    properties: { a: { $ref: '#/$defs/x' } }
  }),
  'strictTypes error under a root $id': object({
    $id: 'https://example.com/root',
    properties: { a: { type: 'string', minimum: 1 } }
  }),
  'missing ref under a root $id': object({
    $id: 'https://example.com/root',
    properties: { b: { $ref: '#/missing' } }
  }),
  'strictTypes error at an escaped property path': object({
    properties: { 'a/b': { type: 'string', minimum: 1 } }
  }),
  'strictRequired error at an escaped property path': object({
    properties: { 'a b~c': object({ required: ['x'] }) }
  }),
  'open tuple beside an unknown keyword': {
    type: 'array',
    prefixItems: [{ bad: 1 }]
  },
  'undefined required property beside an unknown format': object({
    required: ['a'],
    properties: { b: { type: 'string', format: 'nope' } }
  }),
  'unknown format beside an invalid pattern': {
    type: 'string',
    format: 'nope',
    pattern: '('
  },
  'ref to a relative $id nested in a relative $id': object({
    $id: 'https://example.com/root',
    properties: {
      child: object({
        $id: 'child/',
        $defs: { leaf: { $id: 'leaf', type: 'string' } },
        properties: { value: { $ref: 'leaf' } }
      })
    }
  }),
  'ref to a relative $id nested in a relative $id without a root $id': object({
    properties: { value: { $ref: 'child/leaf' } },
    $defs: {
      bundle: {
        $id: 'child/',
        $defs: { leaf: { $id: 'leaf', type: 'string' } }
      }
    }
  }),
  'ref to a .. $id by its resolved name under a relative root $id': object({
    $id: 'child/',
    properties: { value: { $ref: 'x' } },
    $defs: { x: { $id: '../x', type: 'string' } }
  }),
  'ref to a .. $id by the same .. path under a relative root $id': object({
    $id: 'child/',
    properties: { value: { $ref: '../x' } },
    $defs: { x: { $id: '../x', type: 'string' } }
  }),
  'ref to a .. $id nested in a relative $id without a root $id': object({
    properties: { value: { $ref: 'a/c' } },
    $defs: {
      bundle: {
        $id: 'a/b/',
        $defs: { leaf: { $id: '../c', type: 'string' } }
      }
    }
  }),
  'ref to a .. $id that climbs above a relative root $id': object({
    $id: 'child/',
    properties: { value: { $ref: '../../x' } },
    $defs: { x: { $id: '../../x', type: 'string' } }
  }),
  'ref to a relative root $id by its last segment': object({
    $id: 'schemas/root.json',
    properties: { value: { $ref: 'root.json#/$defs/leaf' } },
    $defs: { leaf: string }
  }),
  'two schemas with the same $id': object({
    properties: { value: { $ref: 'urn:example:shared' } },
    $defs: {
      first: { $id: 'urn:example:shared', type: 'string' },
      second: { $id: 'urn:example:shared', type: 'number' }
    }
  }),
  'nested $id equal to the root $id': object({
    $id: 'https://example.com/root',
    $defs: { first: { $id: 'root', type: 'string' } }
  }),
  'two anchors with the same name in one schema resource': object({
    $id: 'https://example.com/root',
    $defs: {
      first: { $dynamicAnchor: 'node', type: 'string' },
      second: { $dynamicAnchor: 'node', type: 'number' }
    }
  }),
  '$anchor and $dynamicAnchor with the same name on one schema': object({
    $defs: {
      first: { $anchor: 'node', $dynamicAnchor: 'node', type: 'string' }
    }
  }),
  'the same anchor name in two schema resources': object({
    $defs: {
      first: { $dynamicAnchor: 'node', type: 'string' },
      second: {
        $id: 'urn:example:second',
        $dynamicAnchor: 'node',
        type: 'number'
      }
    }
  })
};

const orderForm = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://example.com/order-form',
  title: 'Order',
  type: 'object',
  label: 'Order form',
  hints: ['customer', 'lines', 'shipping'],
  layout: { columns: 2 },
  required: ['customer', 'lines'],
  properties: {
    customer: {
      type: ['string', 'null'],
      hidden: false,
      title: 'Customer',
      description: 'Customer name',
      minLength: 1,
      maxLength: 50,
      pattern: '^[a-z]+$'
    },
    total: { type: ['number', 'null'], minimum: 0, maximum: 1e6, default: 0 },
    placed: { type: ['string', 'null'], format: 'date', unit: 'day' },
    lines: {
      type: ['array', 'null'],
      items: { $ref: '#/$defs/line' },
      minItems: 1,
      maxItems: 50,
      uniqueItems: true
    },
    shipping: { $ref: '#/$defs/address' },
    payment: {
      oneOf: [
        object({
          properties: { kind: { const: 'card' }, last4: string },
          required: ['kind', 'last4']
        }),
        object({
          properties: { kind: { const: 'invoice' } },
          required: ['kind']
        })
      ]
    }
  },
  if: { properties: { total: { type: 'number', minimum: 100 } } },
  then: { properties: { placed: { type: 'string' } }, required: ['placed'] },
  additionalProperties: false,
  $defs: {
    line: object({
      properties: {
        sku: { type: 'string', sample: 'A-1' },
        quantity: { type: 'integer', minimum: 1 },
        tags: { type: 'array', items: { type: 'string', enum: ['a', 'b'] } }
      },
      required: ['sku', 'quantity'],
      additionalProperties: false
    }),
    address: object({
      hidden: true,
      properties: {
        street: string,
        country: { type: 'string', minLength: 2, maxLength: 2 },
        postcode: { type: 'string', weight: 1 }
      },
      required: ['street', 'country']
    })
  }
};

const root = 'https://example.com/root';
const typeError = { type: 'string', minimum: 1 };
// Holds a `$ref`, so a reference to it is not checked in place.
const withRef = extra => ({ not: { $ref: '#' }, ...extra });

const order = {
  '$id with a space': object({ $id: 'https://example.com/a b' }),
  '$ref with a space': { $ref: 'a b' },
  '$schema with a trailing hash': object({
    $schema: 'https://json-schema.org/draft/2020-12/schema#'
  }),
  '$schema that is not a string': object({ $schema: 1 }),
  '$schema of another draft in a subschema': object({
    properties: {
      a: { $schema: 'http://json-schema.org/draft-07/schema#', type: 'string' }
    }
  }),
  '$recursiveAnchor that is a string': object({ $recursiveAnchor: 'node' }),
  'not that accepts everything': { type: 'string', not: { title: 'x' } },
  'unknown keyword after an anyOf branch that accepts everything': {
    anyOf: [{}, { bad: 1 }]
  },
  'strictTypes error before an anyOf branch that accepts everything': {
    anyOf: [typeError, {}, { bad: 1 }]
  },
  'unknown keyword in a later oneOf branch': {
    oneOf: [typeError, { bad: 1 }]
  },
  'invalid pattern in patternProperties beside properties': object({
    properties: { a: {} },
    patternProperties: { '(': string }
  }),
  'invalid pattern in patternProperties beside additionalProperties': object({
    patternProperties: { '(': {} },
    additionalProperties: typeError
  }),
  'matching property with patterns that accept everything': object({
    properties: { foo: {} },
    patternProperties: { '.*': {} }
  }),
  'matching property with patterns that accept everything, beside additionalProperties':
    object({
      properties: { foo: {} },
      patternProperties: { '.*': {} },
      additionalProperties: true
    }),
  'mistyped nullable beside a strictTypes error': {
    type: 'string',
    nullable: 'yes',
    minimum: 1
  },
  'unknown format beside a missing ref': {
    type: 'string',
    format: 'nope',
    $ref: '#/missing'
  },
  'missing ref beside an invalid pattern': {
    type: 'string',
    pattern: '(',
    $ref: '#/missing'
  },
  'empty enum beside a missing ref': { enum: [], $ref: '#/missing' },
  'id keyword beside a missing ref': { id: 'x', $ref: '#/missing' },
  'mistyped extra keyword beside a missing ref': {
    type: 'string',
    hidden: 'x',
    $ref: '#/missing'
  },
  'mistyped extra keyword beside an unknown keyword under items': {
    type: 'array',
    hidden: 'x',
    items: { bad: 1 }
  },
  'unevaluatedProperties beside additionalProperties': object({
    additionalProperties: true,
    unevaluatedProperties: typeError
  }),
  'unevaluatedProperties alone': object({ unevaluatedProperties: typeError }),
  'unevaluatedItems beside items': {
    type: 'array',
    items: true,
    unevaluatedItems: typeError
  },
  'unevaluatedItems alone': { type: 'array', unevaluatedItems: typeError },
  'contains that accepts everything with minContains zero': {
    type: 'array',
    contains: { bad: 1 },
    minContains: 0
  },
  'then alone with an unknown keyword': { then: { bad: 1 } },
  'unknown keyword under if': { if: { bad: 1 }, then: string },
  'unknown keyword under if beside a then that accepts everything': object({
    if: { bad: 1 },
    then: {}
  }),
  'empty prefixItems': {
    type: 'array',
    prefixItems: [],
    minItems: 0,
    maxItems: 0
  },
  'required with several duplicates': object({
    properties: { a: string, b: string },
    required: ['a', 'b', 'a', 'a']
  }),
  'duplicate among three types': { type: ['string', 'number', 'string'] },
  'strictTypes error at a property named with a dollar sign': object({
    properties: { $x: typeError }
  }),
  'dependencies and dependentRequired naming undefined properties': object({
    dependencies: { a: ['b'] },
    dependentRequired: { a: ['b'] }
  }),
  'type beside a $ref to another type': object({
    properties: { a: { type: 'string', $ref: '#/$defs/n' } },
    $defs: { n: { type: 'number' } }
  }),
  '$ref beside an annotation': {
    $ref: '#/$defs/a',
    title: 'x',
    $defs: { a: typeError }
  },
  '$ref beside an unknown keyword': {
    $ref: '#/$defs/a',
    bad: 1,
    $defs: { a: string }
  },
  '$ref "#/" at the root': object({ properties: { a: { $ref: '#/' } } }),
  '$ref "#" inside a nested $id': object({
    properties: {
      a: object({
        $id: 'https://example.com/sub',
        properties: { b: { $ref: '#' } }
      })
    }
  }),
  '$ref to a boolean schema': object({
    $defs: { t: true, f: false },
    properties: { a: { $ref: '#/$defs/t' }, b: { $ref: '#/$defs/f' } }
  }),
  '$ref to an array': object({
    properties: { a: { $ref: '#/required' } },
    required: ['a']
  }),
  '$ref to a number': object({
    properties: { a: { $ref: '#/minProperties' } },
    minProperties: 0
  }),
  '$ref into enum': object({
    properties: { a: { $ref: '#/$defs/e/enum/0' } },
    $defs: { e: { enum: [typeError] } }
  }),
  '$ref into const': object({
    properties: { a: { $ref: '#/$defs/e/const' } },
    $defs: { e: { const: { bad: 1 } } }
  }),
  '$ref into examples': object({
    properties: { a: { $ref: '#/examples/0' } },
    examples: [string]
  }),
  '$ref to an $id inside const': object({
    properties: { a: { $ref: 'https://example.com/x' } },
    $defs: { e: { const: { $id: 'https://example.com/x', type: 'string' } } }
  }),
  '$ref to an $id inside default': object({
    properties: { a: { $ref: 'https://example.com/x' } },
    default: { $id: 'https://example.com/x', type: 'string' }
  }),
  '$ref to an $id inside examples': object({
    properties: { a: { $ref: 'https://example.com/x' } },
    examples: [{ $id: 'https://example.com/x', type: 'string' }]
  }),
  '$ref to an $id inside contentSchema': object({
    properties: { a: { $ref: 'https://example.com/x' } },
    $defs: {
      c: {
        type: 'string',
        contentSchema: { $id: 'https://example.com/x', type: 'string' }
      }
    }
  }),
  '$ref to an $id inside prefixItems': object({
    properties: { a: { $ref: 'https://example.com/x' } },
    $defs: {
      c: {
        type: 'array',
        prefixItems: [{ $id: 'https://example.com/x', type: 'string' }],
        minItems: 1,
        maxItems: 1
      }
    }
  }),
  '$ref to an $id inside dependentSchemas': object({
    properties: { a: { $ref: 'https://example.com/x' } },
    dependentSchemas: { b: { $id: 'https://example.com/x', type: 'object' } }
  }),
  '$ref to an $id inside unevaluatedProperties': object({
    properties: { a: { $ref: 'https://example.com/x' } },
    unevaluatedProperties: { $id: 'https://example.com/x', type: 'string' }
  }),
  '$ref to an $id inside if': object({
    properties: { a: { $ref: 'https://example.com/x' } },
    if: { $id: 'https://example.com/x', type: 'object' },
    then: { minProperties: 1 }
  }),
  '$ref inside an $id under prefixItems': {
    type: 'array',
    prefixItems: [
      object({
        $id: 'https://example.com/x',
        $defs: { s: string },
        properties: { a: { $ref: '#/$defs/s' } }
      })
    ],
    minItems: 1,
    maxItems: 1
  },
  'the same $id inside enum and $defs': object({
    $defs: {
      a: { $id: 'https://example.com/x', type: 'string' },
      e: { enum: [{ $id: 'https://example.com/x' }] }
    }
  }),
  'the same $id inside items and $defs': object({
    $defs: {
      a: { $id: 'https://example.com/x', type: 'string' },
      b: { type: 'array', items: { $id: 'https://example.com/x' } }
    }
  }),
  '$ref to an anchor inside enum': object({
    properties: { a: { $ref: '#node' } },
    $defs: { e: { enum: [{ $dynamicAnchor: 'node' }] } }
  }),
  '$ref to an anchor at the root': object({
    $dynamicAnchor: 'node',
    properties: { a: { $ref: '#node' } }
  }),
  '$ref to a $dynamicAnchor': object({
    $defs: { n: { $dynamicAnchor: 'node', type: 'string' } },
    properties: { a: { $ref: '#node' } }
  }),
  '$ref to a $dynamicAnchor in another resource': object({
    $defs: {
      n: object({
        $id: 'https://example.com/x',
        $defs: { m: { $dynamicAnchor: 'node', type: 'string' } }
      })
    },
    properties: {
      a: { $ref: 'https://example.com/x#node' },
      b: { $ref: '#node' }
    }
  }),
  '$dynamicRef "#"': object({ properties: { a: { $dynamicRef: '#' } } }),
  '$dynamicRef with a pointer': object({
    $defs: { n: typeError },
    properties: { a: { $dynamicRef: '#/$defs/n' } }
  }),
  '$recursiveRef without an anchor': object({
    properties: { a: { $recursiveRef: '#' } }
  }),
  '$recursiveRef that is not "#"': object({
    properties: { a: { $recursiveRef: '#/missing' } }
  }),
  '$dynamicAnchor at the root with a strictTypes error': {
    $dynamicAnchor: 'x',
    ...typeError
  },
  '$dynamicAnchor on a property with a strictTypes error': object({
    properties: { a: { $dynamicAnchor: 'x', ...typeError } }
  }),
  '$dynamicAnchor on a referenced schema with a strictTypes error': object({
    $defs: { n: { $dynamicAnchor: 'node', ...typeError } },
    properties: { a: { $ref: '#/$defs/n' } }
  }),
  '$dynamicAnchor on an allOf branch that needs the type of its parent': {
    type: 'number',
    allOf: [{ $dynamicAnchor: 'x', minimum: 1 }]
  },
  '$dynamicAnchor on an allOf branch that needs the type of its parent, under a root $id':
    {
      $id: root,
      type: 'number',
      allOf: [{ $dynamicAnchor: 'x', minimum: 1 }]
    },
  '$dynamicAnchor on an allOf branch with a type its parent does not allow': {
    type: 'number',
    allOf: [{ $dynamicAnchor: 'x', type: 'object' }]
  },
  '$dynamicAnchor on an allOf branch that requires a property of its parent':
    object({
      properties: { a: string },
      allOf: [{ $dynamicAnchor: 'x', type: 'object', required: ['a'] }]
    }),
  '$dynamicAnchor on a schema referenced twice': object({
    $defs: { n: object({ $dynamicAnchor: 'node', required: ['a'] }) },
    properties: { a: { $ref: '#/$defs/n' }, b: { $ref: '#/$defs/n' } }
  }),
  'nested $dynamicAnchor schemas': object({
    properties: {
      a: object({
        $dynamicAnchor: 'outer',
        properties: {
          b: object({
            $dynamicAnchor: 'inner',
            properties: { c: { $dynamicRef: '#outer' } }
          })
        }
      })
    }
  }),
  'strictTypes error at a ref target that holds a ref': object({
    $defs: { x: withRef(typeError) },
    properties: { a: { $ref: '#/$defs/x' } }
  }),
  'strictTypes error at a ref target that holds a ref, under a root $id':
    object({
      $id: root,
      $defs: { x: withRef(typeError) },
      properties: { a: { $ref: '#/$defs/x' } }
    }),
  'strictTypes error inside a ref target that holds a ref': object({
    $defs: { x: withRef(object({ properties: { q: typeError } })) },
    properties: { a: { $ref: '#/$defs/x' } }
  }),
  'strictTypes error inside a ref target that holds a ref, under a root $id':
    object({
      $id: root,
      $defs: { x: withRef(object({ properties: { q: typeError } })) },
      properties: { a: { $ref: '#/$defs/x' } }
    }),
  'strictRequired error at a ref target that holds a ref': object({
    $defs: { x: withRef(object({ required: ['a'] })) },
    properties: { a: { $ref: '#/$defs/x' } }
  }),
  'ref target that holds a ref and needs the type of the referring schema':
    object({
      $defs: { x: withRef({ minimum: 1 }) },
      properties: { a: { type: 'number', $ref: '#/$defs/x' } }
    }),
  'required key defined by a ref target that holds a ref': object({
    $defs: { x: withRef(object({ properties: { a: string } })) },
    properties: { p: object({ $ref: '#/$defs/x', required: ['a'] }) }
  }),
  'required key defined by the root through a $ref': object({
    properties: { a: string, c: object({ $ref: '#', required: ['a'] }) }
  }),
  'strictTypes error at a ref target under a root $id': object({
    $id: root,
    $defs: { x: typeError },
    properties: { a: { $ref: '#/$defs/x' } }
  }),
  'strictTypes error inside a ref target under a root $id': object({
    $id: root,
    $defs: { x: object({ properties: { q: typeError } }) },
    properties: { a: { $ref: '#/$defs/x' } }
  }),
  'strictTypes error at a ref target with its own $id': object({
    $id: root,
    $defs: { x: { $id: 'x', ...typeError } },
    properties: { a: { $ref: 'x' } }
  }),
  'strictTypes error inside a ref target with its own $id': object({
    $id: root,
    $defs: { x: object({ $id: 'x', properties: { q: typeError } }) },
    properties: { a: { $ref: 'x' } }
  }),
  'strictTypes error inside a ref target with its own $id that holds a ref':
    object({
      $id: root,
      $defs: {
        x: withRef(object({ $id: 'x', properties: { q: typeError } }))
      },
      properties: { a: { $ref: 'x' } }
    }),
  'strictTypes error inside a property with its own $id': object({
    $id: root,
    properties: { a: object({ $id: 'x', properties: { q: typeError } }) }
  }),
  'strictTypes error inside a property with its own $id, without a root $id':
    object({
      properties: { a: object({ $id: 'x', properties: { q: typeError } }) }
    })
};

// A strict mode restriction beside a mistake that a compile without strict
// mode also reports.
const missing = { $ref: '#/missing' };
const badPattern = { type: 'string', pattern: '(' };
const beside = {
  'keyword from the options beside an unresolved $ref': object({
    label: false,
    required: ['b'],
    properties: { b: string, a: missing }
  }),
  'unknown keyword beside an unresolved $ref': object({
    invalidKw: 1,
    required: ['b'],
    properties: { b: string, a: missing }
  }),
  'undefined required property beside an unresolved $ref': object({
    required: ['b', 'c'],
    properties: { b: string, a: missing }
  }),
  'properties without type beside an unresolved $ref': {
    required: ['b'],
    properties: { b: string, a: missing }
  },
  'unknown keyword beside an invalid pattern': object({
    invalidKw: 1,
    required: ['b'],
    properties: { b: string, a: badPattern }
  }),
  'keyword from the options, alone': object({
    label: false,
    required: ['b'],
    properties: { b: string }
  }),
  'unknown keyword, alone': object({
    invalidKw: 1,
    required: ['b'],
    properties: { b: string }
  }),
  'undefined required property, alone': object({
    required: ['b', 'c'],
    properties: { b: string }
  }),
  'properties without type, alone': {
    required: ['b'],
    properties: { b: string }
  },
  'unknown keyword beside a $ref that resolves': object({
    invalidKw: 1,
    properties: { a: { $ref: '#/$defs/a' } },
    $defs: { a: string }
  }),
  'unknown format beside an unresolved $ref': object({
    properties: { b: { type: 'string', format: 'nope' }, a: missing }
  }),
  'union type beside an unresolved $ref': object({
    properties: { b: { type: ['string', 'number'] }, a: missing }
  }),
  'open tuple beside an unresolved $ref': object({
    properties: {
      b: { type: 'array', prefixItems: [string] },
      a: missing
    }
  }),
  'if without then beside an unresolved $ref': object({
    if: { required: ['b'] },
    properties: { a: missing }
  }),
  'minContains without contains beside an invalid pattern': object({
    properties: { b: { type: 'array', minContains: 1 }, a: badPattern }
  }),
  'property matching a pattern beside an unresolved $ref': object({
    properties: { ab: string, a: missing },
    patternProperties: { '^a': string }
  }),
  'unknown keyword above a nested unresolved $ref': object({
    invalidKw: 1,
    properties: {
      b: object({
        properties: { c: { type: 'array', items: { $ref: '#/$defs/none' } } }
      })
    }
  }),
  'unknown keyword in a nested schema above an unresolved $ref': object({
    properties: {
      b: object({ invalidKw: 1, properties: { c: missing } })
    }
  }),
  'unknown keyword beside an unresolved $ref inside a referenced $defs schema':
    object({
      properties: { a: { $ref: '#/$defs/a' } },
      $defs: { a: object({ invalidKw: 1, properties: { c: missing } }) }
    }),
  'unknown keyword beside an invalid pattern inside a referenced $defs schema':
    object({
      properties: { a: { $ref: '#/$defs/a' } },
      $defs: { a: object({ invalidKw: 1, properties: { c: badPattern } }) }
    }),
  'unresolved $ref inside a $defs schema that nothing references': object({
    invalidKw: 1,
    $defs: { a: object({ properties: { c: missing } }) }
  }),
  'invalid pattern inside a $defs schema that nothing references': object({
    invalidKw: 1,
    $defs: { a: badPattern }
  }),
  'unknown keyword beside an invalid patternProperties pattern': object({
    invalidKw: 1,
    patternProperties: { '(': string }
  }),
  'unknown keyword beside an unresolved $ref in a combinator': object({
    invalidKw: 1,
    anyOf: [object({ properties: { a: missing } })],
    allOf: [{ invalidKw: 2 }]
  }),
  'strictTypes error beside an unresolved $ref': {
    type: 'string',
    minimum: 1,
    allOf: [missing]
  },
  'unknown keyword beside a meta-schema error': object({
    invalidKw: 1,
    properties: { a: { type: 'nope' } }
  }),
  'unknown keyword beside an unresolved anchor': object({
    invalidKw: 1,
    properties: { a: { $ref: '#none' } }
  }),
  'unknown keyword beside a $ref to another document': object({
    invalidKw: 1,
    properties: { a: { $ref: 'https://example.com/other' } }
  }),
  'schema with only an unknown keyword': { invalidKw: 1 },
  'unresolved $ref beside only an unknown keyword': {
    invalidKw: 1,
    $ref: '#/missing'
  }
};

// Schemas where the meta-schema verdict differs from the verdict of a compile:
// see `expectedMetaSchema` in the fixtures.
const metaSchema = {
  'invalid $anchor in a definition': {
    $defs: { child: { $anchor: 'not valid' } }
  },
  'invalid type beside a duplicate $id': {
    type: 'nope',
    $defs: { first: { $id: 'urn:shared' }, second: { $id: 'urn:shared' } }
  },
  'duplicate $id in a valid schema': {
    $defs: { first: { $id: 'urn:shared' }, second: { $id: 'urn:shared' } }
  },
  '$ref to another document': {
    type: 'object',
    properties: { a: { $ref: 'https://example.com/other' } }
  },
  'pattern that is not a regular expression': {
    type: 'string',
    pattern: '('
  },
  'empty enum': { enum: [] },
  'nested keyword of the wrong type': {
    type: 'object',
    properties: { a: { type: 'string', minLength: '1' } }
  }
};

// A lone surrogate is a string that is not well-formed Unicode: `encodeURI`
// and `encodeURIComponent` throw for it.
const loneSurrogates = {
  'lone surrogate as a property name': {
    type: 'object',
    properties: { '\ud800': { type: 'string' } }
  },
  'lone surrogate as a definition name': {
    type: 'object',
    $defs: { '\ud800': { type: 'string' } }
  },
  'lone surrogate as a dependentRequired key': {
    type: 'object',
    dependentRequired: { '\ud800': ['b'] }
  },
  'lone surrogate as a dependentSchemas key': {
    type: 'object',
    dependentSchemas: { '\ud800': { required: ['b'] } }
  },
  'lone surrogate in required': {
    type: 'object',
    required: ['\ud800']
  },
  'lone surrogate in an enum': { enum: ['\ud800'] },
  'lone surrogate in a keyword of the wrong type': {
    type: 'object',
    properties: { '\udfff': { type: 'string', minLength: '1' } }
  },
  '$ref to a definition named by a lone surrogate': {
    type: 'object',
    $defs: { '\ud800': { type: 'string' } },
    properties: { a: { $ref: '#/$defs/%ED%A0%80' } }
  }
};

// URI references that a URI parser refuses.
const malformedUris = {
  'malformed root $id': {
    $id: 'http://[',
    type: 'object',
    properties: { a: { type: 'number' } }
  },
  'malformed $id of a definition': {
    type: 'object',
    properties: { a: { $ref: '#/$defs/n' } },
    $defs: { n: { $id: 'http://[', type: 'number' } }
  },
  'malformed $id of a definition that nothing references': {
    type: 'object',
    $defs: { n: { $id: 'http://[', type: 'number' } }
  },
  '$ref to a malformed URI': {
    type: 'object',
    properties: { a: { $ref: 'http://[' } }
  },
  '$ref to a malformed URI that is also an $id': {
    type: 'object',
    properties: { a: { $ref: 'http://[' } },
    $defs: { n: { $id: 'http://[', type: 'number' } }
  },
  '$ref to a malformed URI in a definition that nothing references': {
    type: 'object',
    $defs: { n: { $ref: 'http://[' } }
  },
  '$ref inside a definition with a malformed $id': {
    type: 'object',
    properties: { a: { $ref: '#/$defs/s' } },
    $defs: {
      s: {
        $id: 'http://[',
        type: 'object',
        properties: { b: { $ref: '#/$defs/n' } },
        $defs: { n: { type: 'number' } }
      }
    }
  },
  '$ref with a space in the host': {
    type: 'object',
    properties: { a: { $ref: 'http://exa mple.com/x' } }
  },
  '$id with a space in the host': {
    type: 'object',
    $defs: { n: { $id: 'http://exa mple.com/x', type: 'number' } }
  },
  '$ref with an incomplete percent-encoding in its fragment': {
    type: 'object',
    properties: { a: { $ref: '#/%zz' } }
  },
  '$ref with an incomplete percent-encoding in its path': {
    type: 'object',
    properties: { a: { $ref: 'http://example.com/%zz' } }
  },
  '$id with an incomplete percent-encoding': {
    type: 'object',
    $defs: { n: { $id: 'http://example.com/%zz', type: 'number' } }
  },
  '$id with a port that is not a number': {
    type: 'object',
    $defs: { n: { $id: 'http://example.com:port/x', type: 'number' } }
  },
  '$ref to a relative path with spaces': {
    type: 'object',
    properties: { a: { $ref: 'other schema.json' } }
  }
};

// References that lead back to themselves through schemas that hold nothing
// but a `$ref`, and references that only look like it.
const refCycles = {
  '$ref cycle between two definitions': {
    type: 'object',
    properties: { a: { $ref: '#/$defs/a' } },
    $defs: { a: { $ref: '#/$defs/b' }, b: { $ref: '#/$defs/a' } }
  },
  '$ref cycle between three definitions': {
    type: 'object',
    properties: { a: { $ref: '#/$defs/a' } },
    $defs: {
      a: { $ref: '#/$defs/b' },
      b: { $ref: '#/$defs/c' },
      c: { $ref: '#/$defs/a' }
    }
  },
  '$ref cycle at the root': {
    $ref: '#/$defs/a',
    $defs: { a: { $ref: '#/$defs/b' }, b: { $ref: '#/$defs/a' } }
  },
  '$ref of a definition to itself': {
    type: 'object',
    properties: { a: { $ref: '#/$defs/a' } },
    $defs: { a: { $ref: '#/$defs/a' } }
  },
  '$ref of a definition with a description to itself': {
    type: 'object',
    properties: { a: { $ref: '#/$defs/a' } },
    $defs: { a: { description: 'a', $ref: '#/$defs/a' } }
  },
  '$ref of a property to itself': {
    type: 'object',
    properties: { a: { $ref: '#/properties/a' } }
  },
  '$ref cycle between two properties': {
    type: 'object',
    properties: {
      a: { $ref: '#/properties/b' },
      b: { $ref: '#/properties/a' }
    }
  },
  '$ref of items to itself': {
    type: 'array',
    items: { $ref: '#/items' }
  },
  '$ref of a definition to its own $id': {
    type: 'object',
    properties: { a: { $ref: 'http://example.com/a' } },
    $defs: { a: { $id: 'http://example.com/a', $ref: 'http://example.com/a' } }
  },
  '$ref cycle through an unknown keyword': {
    type: 'object',
    properties: { a: { $ref: '#/x-part' } },
    'x-part': { $ref: '#/x-part' }
  },
  '$ref cycle that nothing refers to': {
    type: 'object',
    $defs: { a: { $ref: '#/$defs/b' }, b: { $ref: '#/$defs/a' } }
  },
  '$ref cycle through a typed definition': {
    type: 'object',
    properties: { a: { $ref: '#/$defs/a' } },
    $defs: { a: { type: 'object', $ref: '#/$defs/a' } }
  },
  '$ref cycle through allOf': {
    type: 'object',
    properties: { a: { $ref: '#/$defs/a' } },
    $defs: { a: { allOf: [{ $ref: '#/$defs/a' }] } }
  },
  '$ref cycle through the root': {
    type: 'object',
    properties: { a: { $ref: '#/$defs/a' } },
    $defs: { a: { $ref: '#' } }
  },
  '$ref of an anchored definition to itself': {
    type: 'object',
    properties: { a: { $ref: '#a' } },
    $defs: { a: { $anchor: 'a', $ref: '#a' } }
  },
  '$ref chain that ends': {
    type: 'object',
    properties: { a: { $ref: '#/$defs/a' } },
    $defs: {
      a: { $ref: '#/$defs/b' },
      b: { $ref: '#/$defs/c' },
      c: { type: 'number' }
    }
  },
  'recursive $ref through properties': {
    type: 'object',
    properties: { a: { $ref: '#/$defs/a' } },
    $defs: { a: { type: 'object', properties: { a: { $ref: '#/$defs/a' } } } }
  }
};

export const cases = {
  ...annotations,
  ...keywords,
  ...formats,
  ...unions,
  ...strict,
  ...structure,
  ...traversal,
  ...precedence,
  ...order,
  ...beside,
  ...metaSchema,
  ...loneSurrogates,
  ...malformedUris,
  ...refCycles,
  'order form': orderForm,
  'order form with a mistyped extra keyword': { ...orderForm, hidden: 'true' },
  'order form with a missing definition': {
    ...orderForm,
    $defs: { line: orderForm.$defs.line }
  }
};
