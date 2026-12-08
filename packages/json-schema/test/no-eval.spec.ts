import { expect } from 'chai';
import { Schema, SchemaDraft, validate, Validator } from '../src/index.js';
import fixturesJson from './differential/fixtures.json';

// The Workers runtime these tests run in already forbids `eval` and
// `new Function`. Replacing them here keeps the check explicit, and keeps it
// when the tests run somewhere that allows both.

const fixtures = fixturesJson as unknown as {
  groups: {
    schema: Schema | boolean;
    tests: { data: unknown; python: boolean }[];
  }[];
};

const draft2020 = 'https://json-schema.org/draft/2020-12/schema';

const cases: {
  draft: SchemaDraft;
  schema: Schema;
  valid: unknown[];
  invalid: unknown[];
}[] = [
  {
    draft: '2020-12',
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string', minLength: 1, pattern: '^[a-z]+$' },
        age: { type: 'integer', minimum: 0, multipleOf: 1 },
        tags: {
          type: 'array',
          prefixItems: [{ const: 'first' }],
          items: { type: 'string' },
          contains: { enum: ['x', 'y'] },
          uniqueItems: true
        }
      },
      patternProperties: { '^x-': { type: 'boolean' } },
      additionalProperties: false,
      required: ['name'],
      dependentRequired: { age: ['tags'] }
    },
    valid: [{ name: 'ab', age: 3, tags: ['first', 'x'], 'x-on': true }],
    invalid: [{ name: 'Ab' }, { name: 'ab', age: 3 }, { name: 'ab', other: 1 }]
  },
  {
    draft: '2020-12',
    schema: {
      allOf: [{ $ref: '#/$defs/base' }, { $ref: '#named' }],
      if: { properties: { kind: { const: 'a' } }, required: ['kind'] },
      then: { required: ['a'] },
      else: { not: { required: ['a'] } },
      unevaluatedProperties: false,
      $defs: {
        base: { type: 'object', properties: { kind: { type: 'string' } } },
        named: {
          $anchor: 'named',
          anyOf: [
            { properties: { a: { type: 'number' } } },
            { properties: { b: { format: 'email' } }, required: ['b'] }
          ]
        }
      }
    },
    valid: [
      { kind: 'a', a: 1 },
      { kind: 'b', b: 'a@example.com' }
    ],
    invalid: [{ kind: 'a' }, { kind: 'b', a: 1 }, { kind: 'a', a: 1, c: 1 }]
  },
  {
    // The root resource overrides the item type of a generic list.
    draft: '2020-12',
    schema: {
      $schema: draft2020,
      $id: 'https://example.com/strings',
      $ref: 'list',
      $defs: {
        item: { $dynamicAnchor: 'T', type: 'string' },
        list: {
          $id: 'list',
          type: 'array',
          items: { $dynamicRef: '#T' },
          $defs: { anything: { $dynamicAnchor: 'T' } }
        }
      }
    },
    valid: [[], ['a', 'b']],
    invalid: [['a', 1], 'a']
  },
  {
    // A recursive tree that the root resource closes at every level.
    draft: '2020-12',
    schema: {
      $schema: draft2020,
      $id: 'https://example.com/strict-tree',
      $dynamicAnchor: 'node',
      $ref: 'tree',
      unevaluatedProperties: false,
      $defs: {
        tree: {
          $id: 'tree',
          $dynamicAnchor: 'node',
          type: 'object',
          properties: {
            data: true,
            children: { type: 'array', items: { $dynamicRef: '#node' } }
          }
        }
      }
    },
    valid: [{ data: 1, children: [{ children: [{ data: null }] }] }],
    invalid: [{ children: [{ daat: 1 }] }, { children: [1] }]
  },
  {
    draft: '2019-09',
    schema: {
      $recursiveAnchor: true,
      type: 'object',
      properties: { next: { $recursiveRef: '#' }, value: { type: 'number' } },
      unevaluatedProperties: false
    },
    valid: [{ value: 1, next: { value: 2, next: {} } }],
    invalid: [{ next: { value: 'x' } }, { next: { other: 1 } }]
  },
  {
    draft: '7',
    schema: {
      definitions: { id: { type: 'string', format: 'uuid' } },
      type: 'array',
      items: [{ $ref: '#/definitions/id' }],
      additionalItems: {
        oneOf: [{ type: 'null' }, { type: 'number', maximum: 3 }]
      }
    },
    valid: [['123e4567-e89b-12d3-a456-426614174000', 1, null]],
    invalid: [['nope'], ['123e4567-e89b-12d3-a456-426614174000', 4]]
  }
];

describe('no eval', () => {
  it('validates without eval or the Function constructor', () => {
    const global = globalThis as unknown as Record<string, unknown>;
    const functionPrototype = Function.prototype as { constructor: unknown };
    const original = {
      eval: global['eval'],
      Function: global['Function'],
      constructor: functionPrototype.constructor
    };

    let blockedCalls = 0;
    const block = (name: string) => {
      const blocked = function () {
        blockedCalls++;
        throw new EvalError(`${name} is not available.`);
      };
      // Keep `instanceof Function` true for ordinary functions.
      blocked.prototype = functionPrototype;
      return blocked;
    };

    let probes = 0;
    let probeCalls = 0;
    const results: { name: string; expected: boolean; actual: boolean }[] = [];
    const record = (name: string, expected: boolean, actual: boolean) =>
      results.push({ name, expected, actual });

    global['eval'] = block('eval');
    global['Function'] = block('Function');
    functionPrototype.constructor = block('Function.prototype.constructor');
    try {
      // The replacements are the ones a caller reaches.
      for (const probe of [
        () => (0, eval)('1'),
        () => new Function('return 1'),
        () => (() => 1).constructor('return 1')
      ]) {
        try {
          probe();
        } catch {
          probes++;
        }
      }
      probeCalls = blockedCalls;
      blockedCalls = 0;

      cases.forEach(({ draft, schema, valid, invalid }, i) => {
        const validator = new Validator(schema, draft, false);
        valid.forEach(data => {
          record(`case ${i}, Validator`, true, validator.validate(data).valid);
          record(
            `case ${i}, validate`,
            true,
            validate(data, schema, draft).valid
          );
        });
        invalid.forEach(data => {
          record(`case ${i}, Validator`, false, validator.validate(data).valid);
          record(
            `case ${i}, validate`,
            false,
            validate(data, schema, draft).valid
          );
        });
      });

      // A slice of the generated cases, which use every keyword.
      fixtures.groups.slice(0, 200).forEach(({ schema, tests }, i) => {
        const validator = new Validator(schema, '2020-12');
        for (const { data, python } of tests) {
          record(`fixture ${i}`, python, validator.validate(data).valid);
        }
      });
    } finally {
      global['eval'] = original.eval;
      global['Function'] = original.Function;
      functionPrototype.constructor = original.constructor;
    }

    expect(probes).to.equal(3);
    expect(probeCalls).to.equal(3);
    expect(blockedCalls, 'calls to eval or Function').to.equal(0);
    expect(results.length).to.be.greaterThan(500);
    expect(results.filter(r => r.actual !== r.expected)).to.deep.equal([]);
  });
});
