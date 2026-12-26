// Schemas and instances for `Validator.ajvError` and for the
// `metaSchemaError` of the schema checks. The first error Ajv reports for
// each, with ajv-formats added, is recorded by generate-fixtures.mjs.

export const instances = [
  null,
  true,
  0,
  1,
  1.5,
  3,
  10,
  '',
  'a',
  'abc',
  '2020-01-01',
  '2019-06-01',
  [],
  [1],
  [1, 2],
  [1, 1],
  ['a', 'a'],
  [1, 'a', null],
  [[1]],
  [{ a: 1 }],
  [1, 2, 3, 4],
  {},
  { a: 1 },
  { a: 'x' },
  { b: 1 },
  { a: 1, b: 2 },
  { a: 'x', b: 'y' },
  { a: 1, b: 2, c: 3 },
  { a: { a: 1 } },
  { a: { b: 'x' } },
  { a: [1] },
  { a: null },
  { abcd: 1 },
  { 'a/b': 1, 'c~d': 2, 'x y': 3, '': 4 }
];

const number = { type: 'number' };
const string = { type: 'string' };

const schemas = [
  false,
  // type
  string,
  number,
  { type: 'integer' },
  { type: 'object' },
  { type: 'array' },
  { type: 'null' },
  { type: 'boolean' },
  { type: ['string', 'null'] },
  { type: ['number', 'object'] },
  { type: 'string', nullable: true },
  { type: ['string', 'number'], nullable: true },
  { type: 'object', nullable: true, required: ['a'] },
  // a type and keywords for another type, or for every type
  { type: 'number', enum: ['a'] },
  { type: 'object', properties: { a: number }, enum: [1] },
  { type: 'object', properties: { a: {} }, minimum: 5 },
  { type: 'string', minLength: 1, minimum: 5 },
  { type: 'array', items: number, const: 3 },
  { type: 'integer', minimum: 2 },
  { type: ['number', 'string'], minimum: 5, minLength: 2 },
  { type: 'boolean', not: {} },
  // const and enum
  { const: 1 },
  { const: { a: 1 } },
  { enum: [1, 'a', null] },
  { enum: [[1], { a: 1 }] },
  // numbers
  { minimum: 2 },
  { maximum: 1 },
  { exclusiveMinimum: 1 },
  { exclusiveMaximum: 1 },
  { multipleOf: 2 },
  { multipleOf: 0.1 },
  { minimum: 2, maximum: 1 },
  { type: 'number', format: 'int32' },
  // strings
  { minLength: 2 },
  { maxLength: 1 },
  { minLength: 2, maxLength: 1 },
  { pattern: '^a' },
  { pattern: 'a"b\\d' },
  { format: 'date' },
  { format: 'email' },
  { format: 'date', formatMinimum: '2020-01-01' },
  {
    format: 'date',
    formatExclusiveMaximum: '2020-01-01',
    formatMaximum: '2000-01-01'
  },
  { type: 'string', formatMinimum: '2020-01-01', format: 'date' },
  // arrays
  { minItems: 2 },
  { maxItems: 1 },
  { uniqueItems: true },
  { items: number, uniqueItems: true },
  { items: { type: ['number', 'string'] }, uniqueItems: true },
  { items: number },
  { items: false },
  { prefixItems: [number] },
  { prefixItems: [number, string], items: false },
  { prefixItems: [true], items: string },
  { contains: number },
  { contains: number, minContains: 2 },
  { contains: number, maxContains: 1 },
  { contains: number, minContains: 0 },
  { contains: number, minContains: 0, maxContains: 1 },
  { contains: number, minContains: 2, maxContains: 1 },
  { contains: true, minContains: 2 },
  { contains: false },
  { type: 'array', minContains: 1 },
  { prefixItems: [true], unevaluatedItems: false },
  { prefixItems: [true], unevaluatedItems: string },
  { unevaluatedItems: false },
  { allOf: [{ prefixItems: [true, true] }], unevaluatedItems: false },
  { items: number, unevaluatedItems: false },
  // objects
  { minProperties: 2 },
  { maxProperties: 1 },
  { required: ['a'] },
  { required: ['a', 'b'] },
  { required: ["a'b"] },
  { propertyNames: { maxLength: 2 } },
  { propertyNames: { pattern: '^a' } },
  { propertyNames: false },
  { propertyNames: number },
  { additionalProperties: false },
  { additionalProperties: number },
  { properties: { a: number }, additionalProperties: false },
  { properties: { a: string }, additionalProperties: number },
  { patternProperties: { '^a': number }, additionalProperties: false },
  { patternProperties: { '^a': number, b: string } },
  { properties: { a: number, b: string } },
  { properties: { a: false } },
  {
    properties: { a: { properties: { a: number }, required: ['a'] } }
  },
  {
    properties: { 'a/b': string, 'c~d': string, 'x y': string, '': string }
  },
  { dependencies: { a: ['b'] } },
  { dependencies: { a: ['b', 'c'] } },
  { dependencies: { a: { required: ['b'] } } },
  { dependencies: { a: { required: ['c'] }, b: ['c'] } },
  { dependentRequired: { a: ['b'] } },
  { dependentRequired: { a: ['b', 'c'], b: ['c'] } },
  { dependentSchemas: { a: { required: ['b'] } } },
  { dependentSchemas: { a: false } },
  { properties: { a: true }, unevaluatedProperties: false },
  { properties: { a: true }, unevaluatedProperties: number },
  { allOf: [{ properties: { a: true } }], unevaluatedProperties: false },
  {
    anyOf: [{ properties: { a: number } }, { properties: { b: true } }],
    unevaluatedProperties: false
  },
  { patternProperties: { '^a': true }, unevaluatedProperties: false },
  {
    $ref: '#/$defs/x',
    unevaluatedProperties: false,
    $defs: { x: { properties: { a: true } } }
  },
  // not, anyOf, oneOf, allOf, if
  { not: string },
  { not: {} },
  { not: false },
  { not: { not: number } },
  { anyOf: [string, number] },
  { anyOf: [{ minimum: 5 }, { required: ['z'] }, false] },
  { anyOf: [true, string] },
  {
    anyOf: [
      { type: 'string', minLength: 3 },
      { type: 'object', required: ['a'] }
    ]
  },
  { oneOf: [string, number, { minimum: 0 }] },
  { oneOf: [{ minimum: 0 }, number, string] },
  { oneOf: [string, { maxLength: 5 }, number] },
  { oneOf: [true, true] },
  { oneOf: [false, number] },
  { allOf: [number, { minimum: 2 }] },
  { allOf: [{ minimum: 2 }, string] },
  { allOf: [true, false] },
  { if: number, then: { minimum: 10 } },
  { if: number, else: { minLength: 3 } },
  { if: number, then: { minimum: 10 }, else: string },
  { if: number },
  { if: number, then: false },
  { if: number, then: true, else: false },
  { then: number },
  // references
  { $ref: '#/$defs/n', $defs: { n: number } },
  { $ref: '#/$defs/n', minimum: 3, $defs: { n: number } },
  {
    properties: { a: { $ref: '#/$defs/n' } },
    $defs: { n: { type: 'number', minimum: 2 } }
  },
  {
    properties: { a: { $ref: '#/$defs/m' } },
    $defs: { m: { $ref: '#/$defs/n' }, n: number }
  },
  {
    properties: { a: { $ref: '#/$defs/m' } },
    $defs: { m: { $ref: '#/$defs/n', minimum: 3 }, n: number }
  },
  {
    properties: { a: { $ref: '#/$defs/m' } },
    $defs: { m: { properties: { a: { $ref: '#/$defs/n' } } }, n: number }
  },
  { properties: { a: { $ref: '#' } }, additionalProperties: false },
  { type: 'object', properties: { a: { $ref: '#' }, b: string } },
  {
    anyOf: [
      number,
      {
        type: 'object',
        properties: { a: { $ref: '#' } },
        additionalProperties: false
      }
    ]
  },
  { $defs: { n: false }, properties: { a: { $ref: '#/$defs/n' } } },
  {
    $defs: { t: { $anchor: 'x', type: 'string' } },
    properties: { a: { $ref: '#x' } }
  },
  {
    $id: 'http://example.com/root',
    $defs: { t: { $id: 'sub', type: 'string' } },
    properties: { a: { $ref: 'sub' } }
  },
  {
    $dynamicAnchor: 'n',
    type: 'object',
    properties: { a: { $dynamicRef: '#n' }, b: number }
  },
  {
    allOf: [{ $ref: '#/$defs/x' }],
    properties: { a: { $dynamicRef: '#n' } },
    $defs: { x: { $dynamicAnchor: 'n', type: ['number', 'object'] } }
  },
  { type: 'object', properties: { a: { $recursiveRef: '#' } } },
  // keywords inside keywords
  { anyOf: [{ contains: number }, string] },
  { not: { anyOf: [string, { required: ['a'] }] } },
  {
    anyOf: [{ not: { type: 'object' } }, { propertyNames: { maxLength: 1 } }]
  },
  {
    oneOf: [{ anyOf: [number, string] }, { allOf: [number, { minimum: 2 }] }]
  },
  { anyOf: [{ if: number, then: { minimum: 5 } }, false] },
  {
    anyOf: [{ $ref: '#/$defs/n' }, { $ref: '#/$defs/r' }],
    $defs: {
      n: number,
      r: { properties: { a: { $ref: '#/$defs/n' } }, required: ['a'] }
    }
  },
  { items: { anyOf: [number, { type: 'string', minLength: 2 }] } },
  {
    properties: {
      a: { oneOf: [number, { type: 'object', required: ['a'] }] }
    }
  },
  { additionalProperties: { contains: number } },
  { patternProperties: { '.': { not: number } } },
  // unevaluated keywords in a subschema, beside a keyword with annotations
  ...[
    { anyOf: [{ unevaluatedProperties: false }] },
    { allOf: [{ unevaluatedProperties: false }] },
    { oneOf: [{ unevaluatedProperties: false }] },
    { if: true, then: { unevaluatedProperties: false } },
    { if: false, else: { unevaluatedProperties: false } },
    { dependentSchemas: { a: { unevaluatedProperties: false } } }
  ].flatMap(schema => [
    { $ref: '#/$defs/x', ...schema, $defs: { x: { properties: { a: true } } } },
    { allOf: [{ properties: { a: true } }], ...schema },
    { properties: { a: true }, ...schema }
  ]),
  { if: { properties: { a: true } }, then: { unevaluatedProperties: false } },
  {
    $ref: '#/$defs/x',
    anyOf: [{ unevaluatedItems: false }],
    $defs: { x: { prefixItems: [true] } }
  },
  { if: { prefixItems: [true] }, then: { unevaluatedItems: false } },
  { prefixItems: [true], if: true, then: { unevaluatedItems: false } },
  // annotations of a subschema, read by the keyword beside it
  {
    if: true,
    then: { properties: { a: true } },
    unevaluatedProperties: false
  },
  {
    if: false,
    else: { properties: { a: true } },
    unevaluatedProperties: false
  },
  {
    dependentSchemas: { a: { properties: { a: true } } },
    unevaluatedProperties: false
  },
  { if: true, then: { prefixItems: [true] }, unevaluatedItems: false },
  {
    type: 'object',
    properties: {
      a: { type: 'string', format: 'date', formatMinimum: '2020-01-01' },
      b: {
        type: 'array',
        items: { type: 'integer', minimum: 0 },
        minItems: 1
      }
    },
    required: ['a'],
    additionalProperties: false
  }
];

// Places a schema where Ajv handles an error differently: under a keyword
// that collects errors, behind a reference, in a property or an item.
const wrappers = {
  'in properties': schema => ({ properties: { a: schema } }),
  'in items': schema => ({ items: schema }),
  'in anyOf': schema => ({ anyOf: [schema, false] }),
  'in oneOf': schema => ({ oneOf: [schema, { const: 1 }] }),
  'in not not': schema => ({ not: { not: schema } }),
  'in then': schema => ({ if: true, then: schema }),
  'behind $ref': schema => ({ $ref: '#/$defs/x', $defs: { x: schema } }),
  'in contains': schema => ({ contains: schema }),
  'in additionalProperties': schema => ({ additionalProperties: schema })
};

const wrapped = [
  number,
  { type: 'integer', minimum: 2 },
  { type: 'object', properties: { a: number }, enum: [1] },
  { required: ['a', 'b'] },
  { contains: number },
  { contains: number, minContains: 2, maxContains: 1 },
  { propertyNames: { maxLength: 2 } },
  { properties: { a: number }, additionalProperties: false },
  { oneOf: [string, number, { minimum: 0 }] },
  { if: number, then: { minimum: 10 }, else: string },
  { not: string },
  { uniqueItems: true },
  { dependentRequired: { a: ['b', 'c'] } },
  { properties: { a: true }, unevaluatedProperties: false }
];

export const cases = Object.fromEntries([
  ...schemas.map(schema => [JSON.stringify(schema), schema]),
  ...Object.entries(wrappers).flatMap(([name, wrap]) =>
    wrapped.map(schema => [`${name}: ${JSON.stringify(schema)}`, wrap(schema)])
  )
]);

const values = [5, 'x', null, true, [], {}, ['a', 'a'], { a: 1 }, -1];

const keywords = [
  'type',
  'properties',
  'items',
  'required',
  'enum',
  'minimum',
  'maxLength',
  'pattern',
  'format',
  'additionalProperties',
  'patternProperties',
  'anyOf',
  'not',
  'if',
  '$ref',
  '$id',
  '$defs',
  'dependentRequired',
  'dependentSchemas',
  'propertyNames',
  'prefixItems',
  'minContains',
  'uniqueItems',
  'multipleOf',
  'title',
  'default',
  'deprecated',
  'examples',
  '$anchor',
  '$dynamicRef',
  '$vocabulary',
  'unevaluatedProperties',
  'exclusiveMinimum',
  'contentSchema',
  'unknownKeyword'
];

// Schemas to check against the meta-schema: each keyword with a value of
// each kind, at the root and in a subschema.
export const metaSchemas = [
  // Ajv's `validateSchema` throws for `null`.
  ...values.filter(value => value !== null),
  ...keywords.flatMap(keyword =>
    values.flatMap(value => [
      { [keyword]: value },
      { type: 'object', properties: { 'a/b': { [keyword]: value } } }
    ])
  ),
  { type: 'nope', required: 5 },
  { required: 5, type: 'nope' },
  { items: { anyOf: [{ type: 5 }] } },
  { $defs: { a: { properties: { b: { minLength: -1 } } } } }
];
