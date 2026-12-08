// fast-check arbitraries for draft 2020-12 schemas.
//
// Everything here is kept inside what Python `re` and ECMAScript regular
// expressions agree on, so that a verdict difference points at the validator
// and not at the regular expression dialect.

import fc from 'fast-check';

/** Property names. Repeats raise the odds that sibling subschemas share keys. */
export const KEYS = [
  'a',
  'a',
  'b',
  'b',
  'c',
  'foo',
  'foo',
  'bar',
  'abc',
  'x-1',
  'b1',
  'é',
  'constructor',
  'toString',
  '__proto__'
];

/** Each pattern comes with strings that match it and strings that do not. */
export const PATTERNS = {
  '^a': { yes: ['a', 'abc', 'a1'], no: ['ba', '', 'foo'] },
  o$: { yes: ['foo', 'o'], no: ['of', 'bar', ''] },
  '^[a-c]+$': { yes: ['abc', 'b', 'a'], no: ['abd', '', 'b1'] },
  '[0-9]': { yes: ['a1', '7', 'b1', 'x-1'], no: ['ab', ''] },
  '^x-': { yes: ['x-1', 'x-'], no: ['x1', 'ax-'] },
  // Counts code points: '💩é' matches, and 'a' does not.
  '^.{2,3}$': { yes: ['ab', '💩é', 'foo'], no: ['a', 'abcd', ''] },
  '^(foo|bar)$': { yes: ['foo', 'bar'], no: ['foobar', 'fo'] }
};

export const FORMATS = {
  email: { yes: ['a@b.co'], no: ['not an email'] },
  date: { yes: ['2020-02-29'], no: ['2020-13-45'] },
  ipv4: { yes: ['127.0.0.1'], no: ['999.1.1.1'] },
  uuid: { yes: ['123e4567-e89b-12d3-a456-426614174000'], no: ['123e4567'] }
};

export const STRINGS = [
  '',
  'a',
  'b',
  'ab',
  'abc',
  'abcd',
  'foo',
  'bar',
  'x-1',
  'b1',
  '7',
  'é',
  '💩',
  '💩é',
  'foobar'
];

export const NUMBERS = [
  -3, -1, 0, 0, 1, 1, 2, 3, 4, 5, 6, 7, 10, 12, 0.5, 1.5, 2.5, 0.1, 0.3, 0.7,
  1.1, 4.35, 0.07, 19.99, -0.5
];

const TYPES = [
  'null',
  'boolean',
  'integer',
  'number',
  'string',
  'array',
  'object'
];

/** Definition names. Three of them need escaping in a JSON Pointer fragment. */
const DEF_NAMES = ['d0', 'd/1', 'd~2', 'd 3'];

export function pointerFragment(name) {
  return encodeURIComponent(name.replace(/~/g, '~0').replace(/\//g, '~1'));
}

const SKIP = Symbol('skip');

/** A record in which each key appears with its own probability (percent). */
function optional(spec) {
  const keys = Object.keys(spec);
  return fc
    .tuple(
      ...keys.map(key => {
        const [percent, arbitrary] = spec[key];
        return fc.oneof(
          { weight: 100 - percent, arbitrary: fc.constant(SKIP) },
          { weight: percent, arbitrary }
        );
      })
    )
    .map(values => {
      const record = {};
      values.forEach((value, i) => {
        if (value !== SKIP) {
          record[keys[i]] = value;
        }
      });
      return record;
    });
}

/** Builds a map without assigning through `__proto__`. */
function mapOf(key, value, maxLength) {
  return fc
    .uniqueArray(fc.tuple(key, value), {
      selector: entry => entry[0],
      minLength: 1,
      maxLength
    })
    .map(entries => Object.fromEntries(entries));
}

const key = fc.constantFrom(...KEYS);
const pattern = fc.constantFrom(...Object.keys(PATTERNS));
const number = fc.constantFrom(...NUMBERS);
const string = fc.constantFrom(...STRINGS);
const count = fc.constantFrom(0, 1, 1, 2, 2, 3);

const scalar = fc.oneof(
  { weight: 1, arbitrary: fc.constant(null) },
  { weight: 2, arbitrary: fc.boolean() },
  { weight: 5, arbitrary: number },
  { weight: 5, arbitrary: string }
);

/** A small JSON value, used by `const` and `enum`. */
export const value = fc.oneof(
  { weight: 8, arbitrary: scalar },
  { weight: 1, arbitrary: fc.array(scalar, { maxLength: 2 }) },
  { weight: 1, arbitrary: mapOf(key, scalar, 2) },
  { weight: 1, arbitrary: fc.constant({}) }
);

function canonical(v) {
  return JSON.stringify(v);
}

const typeFor = {
  scalar: fc.oneof(
    { weight: 6, arbitrary: fc.constantFrom(...TYPES) },
    {
      weight: 2,
      arbitrary: fc.uniqueArray(fc.constantFrom(...TYPES), {
        minLength: 1,
        maxLength: 3
      })
    }
  ),
  object: fc.constantFrom('object', 'object', 'object', ['object', 'null']),
  array: fc.constantFrom('array', 'array', 'array', ['array', 'string'])
};

const numeric = fc
  .tuple(
    number,
    fc.constantFrom(0, 1, 2, 5, 10),
    optional({
      type: [40, fc.constantFrom('number', 'integer')],
      lower: [60, fc.constantFrom('minimum', 'exclusiveMinimum')],
      upper: [50, fc.constantFrom('maximum', 'exclusiveMaximum')],
      multipleOf: [35, fc.constantFrom(2, 3, 5, 0.5, 1.5, 0.1, 0.1, 0.01, 0.01)]
    })
  )
  .map(([low, span, { type, lower, upper, multipleOf }]) => {
    const fragment = {};
    if (type) fragment.type = type;
    if (lower) fragment[lower] = low;
    if (upper) fragment[upper] = Number((low + span).toFixed(2));
    if (multipleOf) fragment.multipleOf = multipleOf;
    return fragment;
  });

const text = fc
  .tuple(
    fc.constantFrom(0, 1, 2, 3),
    fc.constantFrom(0, 1, 2, 4),
    optional({
      type: [40, fc.constant('string')],
      minLength: [45, fc.constant(true)],
      maxLength: [45, fc.constant(true)],
      pattern: [45, pattern]
    })
  )
  .map(([low, span, { type, minLength, maxLength, pattern }]) => {
    const fragment = {};
    if (type) fragment.type = type;
    if (minLength) fragment.minLength = low;
    if (maxLength) fragment.maxLength = low + span;
    if (pattern) fragment.pattern = pattern;
    return fragment;
  });

const format = fc.constantFrom(...Object.keys(FORMATS)).map(name => ({
  type: 'string',
  format: name
}));

const constant = value.map(v => ({ const: v }));
const enumeration = fc
  .uniqueArray(value, { selector: canonical, minLength: 1, maxLength: 4 })
  .map(values => ({ enum: values }));

/** Schemas for the leaves, where nesting stops. */
const tiny = fc.oneof(
  { weight: 2, arbitrary: fc.constant(true) },
  { weight: 1, arbitrary: fc.constant(false) },
  { weight: 1, arbitrary: fc.constant({}) },
  { weight: 6, arbitrary: typeFor.scalar.map(type => ({ type })) },
  { weight: 2, arbitrary: constant },
  { weight: 2, arbitrary: numeric },
  { weight: 2, arbitrary: text }
);

/**
 * Schema arbitraries for one document.
 *
 * `defs` lists the entries of the root `$defs` and which anchors they carry.
 * A reference may sit in an "unguarded" place, where it applies to the same
 * instance as its parent, or in a "guarded" one, below a keyword that descends
 * into the instance. Unguarded references only point at earlier definitions,
 * so every chain of references ends. Guarded ones may point anywhere,
 * including the root, because each step consumes a level of the instance.
 */
export function documentArbitraries(defs) {
  const memo = new Map();

  function references(index, guarded) {
    const targets = [];
    defs.forEach((def, i) => {
      if (!guarded && i >= index) {
        return;
      }
      targets.push({ $ref: `#/$defs/${pointerFragment(def.name)}` });
      if (def.anchor) {
        targets.push({ $ref: `#${def.anchor}` });
      }
      if (def.dynamicAnchor) {
        targets.push({ $dynamicRef: `#${def.dynamicAnchor}` });
        targets.push({ $dynamicRef: `#${def.dynamicAnchor}` });
        targets.push({ $ref: `#${def.dynamicAnchor}` });
      }
    });
    if (guarded) {
      targets.push({ $ref: '#' });
    }
    return targets;
  }

  function schema(depth, index, guarded, bias = 'any') {
    if (depth < 0) {
      return tiny;
    }
    const memoKey = `${depth}|${index}|${guarded}|${bias}`;
    let arbitrary = memo.get(memoKey);
    if (!arbitrary) {
      arbitrary =
        bias === 'any'
          ? fc.oneof(
              { weight: 5, arbitrary: build(depth, index, guarded, 'scalar') },
              { weight: 4, arbitrary: build(depth, index, guarded, 'object') },
              { weight: 3, arbitrary: build(depth, index, guarded, 'array') }
            )
          : build(depth, index, guarded, bias);
      memo.set(memoKey, arbitrary);
    }
    return arbitrary;
  }

  function build(depth, index, guarded, bias) {
    // Applies to the same instance as its parent.
    const same = schema(depth - 1, index, guarded, bias);
    // Applies to a child of the instance.
    const child = schema(depth - 1, index, true, 'any');
    const childOrBoolean = fc.oneof(
      { weight: 5, arbitrary: child },
      { weight: 1, arbitrary: fc.boolean() }
    );

    const combinator = fc.oneof(
      {
        weight: 3,
        arbitrary: fc
          .array(same, { minLength: 1, maxLength: 3 })
          .map(allOf => ({ allOf }))
      },
      {
        weight: 3,
        arbitrary: fc
          .array(same, { minLength: 1, maxLength: 3 })
          .map(anyOf => ({ anyOf }))
      },
      {
        weight: 3,
        arbitrary: fc
          .array(same, { minLength: 1, maxLength: 3 })
          .map(oneOf => ({ oneOf }))
      },
      { weight: 2, arbitrary: same.map(not => ({ not })) }
    );

    const conditional = optional({
      if: [90, same],
      then: [70, same],
      else: [60, same]
    });

    const object = optional({
      type: [45, typeFor.object],
      properties: [70, mapOf(key, childOrBoolean, 3)],
      patternProperties: [25, mapOf(pattern, childOrBoolean, 2)],
      additionalProperties: [30, childOrBoolean],
      propertyNames: [
        12,
        fc.oneof(
          { weight: 3, arbitrary: text },
          { weight: 1, arbitrary: child }
        )
      ],
      required: [35, fc.uniqueArray(key, { minLength: 1, maxLength: 2 })],
      minProperties: [12, count],
      maxProperties: [12, count],
      dependentRequired: [
        12,
        mapOf(key, fc.uniqueArray(key, { minLength: 1, maxLength: 2 }), 2)
      ],
      dependentSchemas: [15, mapOf(key, same, 2)],
      unevaluatedProperties: [22, childOrBoolean],
      // Not a 2020-12 keyword. A 2020-12 validator must ignore it.
      dependencies: [
        4,
        mapOf(key, fc.uniqueArray(key, { minLength: 1, maxLength: 2 }), 1)
      ]
    });

    const array = optional({
      type: [45, typeFor.array],
      prefixItems: [
        45,
        fc.array(childOrBoolean, { minLength: 1, maxLength: 3 })
      ],
      items: [45, childOrBoolean],
      contains: [30, child],
      minContains: [15, count],
      maxContains: [15, count],
      minItems: [15, count],
      maxItems: [15, count],
      uniqueItems: [20, fc.boolean()],
      unevaluatedItems: [22, childOrBoolean]
    });

    const targets = references(index, guarded);
    const reference =
      targets.length > 0
        ? fc.constantFrom(...targets)
        : typeFor.scalar.map(type => ({ type }));

    const fragments = {
      scalar: [
        { weight: 6, arbitrary: typeFor.scalar.map(type => ({ type })) },
        { weight: 2, arbitrary: constant },
        { weight: 2, arbitrary: enumeration },
        { weight: 5, arbitrary: numeric },
        { weight: 5, arbitrary: text },
        { weight: 1, arbitrary: format },
        { weight: 4, arbitrary: combinator },
        { weight: 2, arbitrary: conditional },
        { weight: 3, arbitrary: reference }
      ],
      object: [
        { weight: 12, arbitrary: object },
        { weight: 5, arbitrary: combinator },
        { weight: 3, arbitrary: conditional },
        { weight: 3, arbitrary: reference }
      ],
      array: [
        { weight: 12, arbitrary: array },
        { weight: 5, arbitrary: combinator },
        { weight: 3, arbitrary: conditional },
        { weight: 3, arbitrary: reference }
      ]
    }[bias];

    const fragment = fc.oneof(...fragments);
    const merged = fc
      .array(fragment, { minLength: 1, maxLength: 3 })
      .map(parts => Object.assign({}, ...parts));

    return fc.oneof(
      { weight: 30, arbitrary: merged },
      { weight: 1, arbitrary: fc.boolean() }
    );
  }

  return schema;
}

function asObject(schema) {
  if (schema === true) return {};
  if (schema === false) return { not: {} };
  return schema;
}

/** A single-resource document: a root schema plus `$defs` it can reference. */
const plainDocument = fc
  .array(
    fc.constantFrom('none', 'none', 'anchor', 'dynamicAnchor', 'dynamicAnchor'),
    { maxLength: DEF_NAMES.length }
  )
  .chain(kinds => {
    const defs = kinds.map((kind, i) => ({
      name: DEF_NAMES[i],
      anchor: kind === 'anchor' ? `anchor${i}` : undefined,
      dynamicAnchor: kind === 'dynamicAnchor' ? `dynamic${i}` : undefined
    }));
    const schema = documentArbitraries(defs);
    return fc
      .tuple(
        schema(2, defs.length, false),
        fc.tuple(...defs.map((_, i) => schema(1, i, false))),
        fc.constantFrom(false, false, false, true)
      )
      .map(([root, bodies, declareDialect]) => {
        if (defs.length === 0) {
          return root;
        }
        const $defs = Object.fromEntries(
          defs.map((def, i) => {
            const body = { ...asObject(bodies[i]) };
            if (def.anchor) body.$anchor = def.anchor;
            if (def.dynamicAnchor) body.$dynamicAnchor = def.dynamicAnchor;
            return [def.name, body];
          })
        );
        return {
          ...(declareDialect
            ? { $schema: 'https://json-schema.org/draft/2020-12/schema' }
            : {}),
          ...asObject(root),
          $defs
        };
      });
  });

/** Schemas without references, used as the building blocks below. */
const standalone = documentArbitraries([]);
const block = standalone(1, 0, false).map(asObject);
const leaf = standalone(0, 0, false).map(asObject);

/** Places a `$dynamicRef` can sit in. */
const wrap = fc.constantFrom(
  ref => ref,
  ref => ({ type: 'array', items: ref }),
  ref => ({ prefixItems: [ref] }),
  ref => ({ contains: ref }),
  ref => ({ type: 'object', additionalProperties: ref }),
  ref => ({ properties: { a: ref }, required: ['a'] }),
  ref => ({ allOf: [ref] }),
  ref => ({ properties: { a: ref }, unevaluatedProperties: false })
);

const anchorKind = fc.constantFrom(
  '$dynamicAnchor',
  '$dynamicAnchor',
  '$dynamicAnchor',
  '$anchor'
);

/**
 * A container resource refers to `#T` with `$dynamicRef` and declares a
 * default. The root, which is first in the dynamic scope, may override it.
 * A plain `$anchor` on either side turns the override off.
 */
const overrideDocument = fc
  .tuple(
    wrap,
    block,
    block,
    block,
    anchorKind,
    anchorKind,
    fc.constantFrom('override', 'override', 'none'),
    fc.boolean()
  )
  .map(
    ([place, replacement, fallback, decoy, outer, inner, mode, withDecoy]) => ({
      $id: 'https://example.test/root',
      $ref: 'container',
      $defs: {
        ...(mode === 'override'
          ? { replacement: { ...replacement, [outer]: 'T' } }
          : {}),
        // A resource that declares the anchor but is never entered.
        ...(withDecoy
          ? { decoy: { $id: 'decoy', ...decoy, $dynamicAnchor: 'T' } }
          : {}),
        container: {
          $id: 'container',
          ...place({ $dynamicRef: '#T' }),
          $defs: { fallback: { ...fallback, [inner]: 'T' } }
        }
      }
    })
  );

/** A recursive tree that the root resource extends, as in the specification. */
const treeDocument = fc
  .tuple(
    leaf,
    leaf,
    fc.boolean(),
    fc.constantFrom('closed', 'closed', 'open', 'data'),
    fc.boolean()
  )
  .map(([data, extra, extend, mode, asArray]) => ({
    $id: 'https://example.test/strict-tree',
    ...(extend ? { $dynamicAnchor: 'node' } : {}),
    $ref: 'tree',
    ...(mode === 'closed' ? { unevaluatedProperties: false } : {}),
    ...(mode === 'data' ? { properties: { data: extra } } : {}),
    $defs: {
      tree: {
        $id: 'tree',
        $dynamicAnchor: 'node',
        type: 'object',
        properties: {
          data,
          children: asArray
            ? { type: 'array', items: { $dynamicRef: '#node' } }
            : { additionalProperties: { $dynamicRef: '#node' } }
        }
      }
    }
  }));

/**
 * Three resources on the evaluation path. The outermost one that declares the
 * dynamic anchor wins.
 */
const chainDocument = fc
  .tuple(wrap, leaf, leaf, leaf, fc.boolean(), fc.boolean(), fc.boolean())
  .map(([place, outer, middle, inner, onRoot, onMiddle, absolute]) => ({
    $id: 'https://example.test/outer',
    $ref: 'middle',
    $defs: {
      ...(onRoot ? { own: { ...outer, $dynamicAnchor: 'T' } } : {}),
      middle: {
        $id: 'middle',
        $ref: 'inner',
        $defs: onMiddle ? { own: { ...middle, $dynamicAnchor: 'T' } } : {}
      },
      inner: {
        $id: 'inner',
        ...place({ $dynamicRef: absolute ? 'inner#T' : '#T' }),
        $defs: { own: { ...inner, $dynamicAnchor: 'T' } }
      }
    }
  }));

/** Decimal fractions, where binary floating point division goes wrong. */
const decimalDocument = fc
  .tuple(
    fc.constantFrom(0.1, 0.01),
    optional({
      type: [50, fc.constant('number')],
      minimum: [30, fc.constantFrom(-1, 0, 0.5)],
      maximum: [30, fc.constantFrom(2, 20)]
    })
  )
  .map(([multipleOf, rest]) => ({ ...rest, multipleOf }));

export const document = fc.oneof(
  { weight: 80, arbitrary: plainDocument },
  { weight: 3, arbitrary: decimalDocument },
  { weight: 8, arbitrary: overrideDocument },
  { weight: 6, arbitrary: treeDocument },
  { weight: 6, arbitrary: chainDocument }
);
