// Schemas and instances for the `nullable` and `dynamicRef: 'ajv'` options of
// Validator. Ajv's verdict for each is recorded by generate-fixtures.mjs.

const tree = {
  type: 'object',
  properties: { child: { $dynamicRef: '#node' } }
};

const instances = [
  null,
  1,
  1.5,
  'a',
  true,
  [],
  {},
  { a: null },
  { a: 'x' },
  { a: 1 },
  { child: {} },
  { child: 'a' },
  { child: 1 },
  { child: { child: {} } },
  { child: { child: 'a' } },
  { children: [{}] },
  { children: [{ extra: 1 }] },
  { children: ['a'] },
  [null],
  [{}],
  ['a']
];

export const cases = {
  // nullable
  'nullable string': { type: 'string', nullable: true },
  'nullable: false': { type: 'string', nullable: false },
  'nullable integer': { type: 'integer', nullable: true },
  'nullable with a list of types': {
    type: ['string', 'number'],
    nullable: true
  },
  'nullable with an enum that has null': {
    type: 'string',
    nullable: true,
    enum: ['a', null]
  },
  'nullable with an enum that has no null': {
    type: 'string',
    nullable: true,
    enum: ['a']
  },
  'nullable with a const': { type: 'string', nullable: true, const: 'a' },
  'nullable with a keyword of the type': {
    type: 'string',
    nullable: true,
    minLength: 2
  },
  'nullable object': {
    type: 'object',
    nullable: true,
    properties: { a: { type: 'number' } },
    required: ['a']
  },
  'nullable property': {
    type: 'object',
    properties: { a: { type: 'string', nullable: true } }
  },
  'nullable items': {
    type: 'array',
    items: { type: 'object', nullable: true }
  },
  'nullable behind a $ref': {
    type: 'object',
    properties: { a: { $ref: '#/$defs/name' } },
    $defs: { name: { type: 'string', nullable: true } }
  },
  'nullable in anyOf': {
    anyOf: [
      { type: 'number', nullable: true },
      { type: 'object', required: ['a'] }
    ]
  },
  'nullable under not': { not: { type: 'string', nullable: true } },

  // $dynamicRef
  '$dynamicRef with no anchor of that name': tree,
  '$dynamicRef with no anchor, at the root of a typed schema': {
    type: 'object',
    properties: { child: { $dynamicRef: '#node' }, a: { type: 'string' } },
    additionalProperties: false
  },
  '$dynamicRef to a name that only an $anchor has': {
    ...tree,
    $defs: { node: { $anchor: 'node', type: 'string' } }
  },
  '$dynamicRef to a $dynamicAnchor that is only under $defs': {
    ...tree,
    $defs: { node: { $dynamicAnchor: 'node', type: 'string' } }
  },
  '$dynamicRef to a $dynamicAnchor in another schema resource': {
    ...tree,
    $defs: {
      other: {
        $id: 'https://example.com/other',
        $dynamicAnchor: 'node',
        type: 'string'
      }
    }
  },
  '$dynamicRef with no anchor inside a nested $id': {
    type: 'object',
    properties: {
      inner: {
        $id: 'urn:inner',
        type: 'array',
        items: { $dynamicRef: '#node' }
      }
    }
  },
  '$dynamicRef to the $dynamicAnchor of the root': {
    $dynamicAnchor: 'node',
    ...tree
  },
  '$dynamicRef to a $dynamicAnchor reached through $ref': {
    type: 'object',
    properties: {
      child: { $ref: '#/$defs/node' },
      children: { type: 'array', items: { $dynamicRef: '#node' } }
    },
    $defs: { node: { $dynamicAnchor: 'node', type: 'string' } }
  },
  '$dynamicRef after its $dynamicAnchor in allOf': {
    allOf: [
      { $ref: '#/$defs/node' },
      { properties: { child: { $dynamicRef: '#node' } } }
    ],
    $defs: {
      node: {
        $dynamicAnchor: 'node',
        type: 'object',
        properties: { a: { type: 'string' } }
      }
    }
  },
  '$dynamicRef before its $dynamicAnchor in allOf': {
    allOf: [
      { properties: { child: { $dynamicRef: '#node' } } },
      { $ref: '#/$defs/node' }
    ],
    $defs: {
      node: {
        $dynamicAnchor: 'node',
        type: 'object',
        properties: { a: { type: 'string' } }
      }
    }
  },
  '$dynamicRef inside the target of a $ref': {
    type: 'object',
    properties: { child: { $ref: '#/$defs/list' } },
    $defs: {
      list: {
        type: 'object',
        properties: {
          children: { type: 'array', items: { $dynamicRef: '#node' } }
        },
        additionalProperties: false
      }
    }
  },
  'a $dynamicAnchor that a nested schema resource declares again': {
    $id: 'https://example.com/strict-tree',
    $dynamicAnchor: 'node',
    $ref: 'https://example.com/tree',
    unevaluatedProperties: false,
    $defs: {
      tree: {
        $id: 'https://example.com/tree',
        $dynamicAnchor: 'node',
        type: 'object',
        properties: {
          children: { type: 'array', items: { $dynamicRef: '#node' } }
        }
      }
    }
  },
  'a $dynamicAnchor in a schema whose type fails': {
    anyOf: [
      { type: 'string', $dynamicAnchor: 'node' },
      { type: 'object', properties: { child: { $dynamicRef: '#node' } } }
    ]
  },
  'a $dynamicAnchor in a schema whose type fails after its keywords': {
    anyOf: [
      { type: 'string', minLength: 1, $dynamicAnchor: 'node' },
      { type: 'object', properties: { child: { $dynamicRef: '#node' } } }
    ]
  },
  '$dynamicRef in an if without then and else': {
    type: 'object',
    if: { $dynamicRef: '#node' },
    properties: { a: { type: 'string' } }
  },
  '$dynamicRef in an if with then': {
    type: 'object',
    properties: {
      child: {
        if: { type: 'object' },
        then: { $dynamicRef: '#node' },
        else: { type: 'string' }
      }
    }
  },
  '$dynamicRef together with nullable': {
    type: 'object',
    nullable: true,
    properties: { child: { $dynamicRef: '#node' } }
  },

  // $ref with a JSON pointer to a place that no keyword gives a schema
  '$ref to a schema inside an enum': {
    type: 'object',
    properties: { a: { $ref: '#/$defs/e/enum/0' } },
    $defs: { e: { enum: [{ type: 'string', minLength: 2 }] } }
  },
  '$ref to a schema inside examples': {
    type: 'object',
    properties: { a: { $ref: '#/examples/0' } },
    examples: [{ type: 'string' }]
  },
  '$ref to a schema inside a const, which holds a $ref': {
    type: 'object',
    properties: { a: { $ref: '#/$defs/c/const' } },
    $defs: {
      c: {
        const: { type: 'object', properties: { a: { $ref: '#/$defs/n' } } }
      },
      n: { type: 'number' }
    }
  },
  '$ref to a schema inside an unknown keyword': {
    type: 'object',
    properties: { a: { $ref: '#/x-parts/name' } },
    'x-parts': { name: { type: 'string' } }
  },
  '$ref to an array': {
    type: 'object',
    properties: { a: { $ref: '#/required' } },
    required: ['a']
  },
  '$ref to a number': {
    type: 'object',
    properties: { a: { $ref: '#/minProperties' } },
    minProperties: 0
  },
  '$ref to a string': {
    type: 'object',
    properties: { a: { $ref: '#/title' } },
    title: 'a title'
  },
  '$ref to a boolean inside an enum': {
    type: 'object',
    properties: { a: { $ref: '#/$defs/e/enum/0' } },
    $defs: { e: { enum: [false] } }
  },
  '$ref "#/" at the root': {
    type: 'object',
    properties: { a: { $ref: '#/' } }
  },
  // $recursiveRef, which Ajv reads as a $dynamicRef
  '$recursiveRef "#" without an anchor': {
    type: 'object',
    properties: { child: { $recursiveRef: '#' } }
  },
  '$recursiveRef to a $dynamicAnchor': {
    type: 'object',
    properties: { child: { $ref: '#/$defs/node' } },
    $defs: {
      node: {
        $dynamicAnchor: 'node',
        type: 'object',
        properties: { child: { $recursiveRef: '#node' } },
        required: ['child']
      }
    }
  },
  '$recursiveRef with a name after "#"': {
    type: 'object',
    properties: { child: { $recursiveRef: '#/missing' } }
  }
};

export { instances };
