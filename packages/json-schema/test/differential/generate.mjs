// Regenerates fixtures.json and disagreements.json. See README.md.
//
//   npm run differential:generate
//
// Runs offline, in Node. The test bundle only replays the committed fixtures.

import Ajv2020 from 'ajv/dist/2020.js';
import fc from 'fast-check';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { instancesFor } from './instances.mjs';
import { document } from './schemas.mjs';

const SEED = 202012;
const SCHEMAS = 1000;
const MAX_SCHEMA_BYTES = 900;
const JSONSCHEMA_VERSION = '4.26.0';
const PYTHON_VERSION = '3.13';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

// 1. Schemas and instances.
const samples = fc.sample(
  fc.tuple(
    document.filter(s => JSON.stringify(s).length <= MAX_SCHEMA_BYTES),
    fc.integer({ min: 0, max: 0x7fffffff })
  ),
  { seed: SEED, numRuns: SCHEMAS }
);
// Round-trip through JSON so that every implementation sees the same text.
const groups = JSON.parse(
  JSON.stringify(
    samples.map(([schema, seed]) => ({
      schema,
      tests: instancesFor(schema, seed)
    }))
  )
);

// 2. Oracle: Python jsonschema.
const python = spawnSync(
  'uv',
  [
    'run',
    '--no-project',
    '--python',
    PYTHON_VERSION,
    '--with',
    `jsonschema==${JSONSCHEMA_VERSION}`,
    'python',
    join(here, 'oracle.py')
  ],
  { input: JSON.stringify(groups), encoding: 'utf8', maxBuffer: 1 << 28 }
);
if (python.status !== 0) {
  throw new Error(`Python oracle failed:\n${python.stderr}`);
}
const pythonOutput = JSON.parse(python.stdout);

// 3. Oracle: ajv.
function ajvVerdict(schema, data, options = {}) {
  try {
    const ajv = new Ajv2020({
      strict: false,
      validateFormats: false,
      ...options
    });
    return ajv.compile(structuredClone(schema))(structuredClone(data)) === true;
  } catch {
    return 'error';
  }
}

// 4. The library, only to tell agreeing cases from disagreeing ones.
const { Validator } = await import('../../dist/esm/index.js');
function libraryVerdict(schema, data) {
  try {
    const validator = new Validator(structuredClone(schema), '2020-12');
    return validator.validate(structuredClone(data)).valid;
  } catch {
    return 'error';
  }
}

const cases = [];
groups.forEach((group, g) => {
  group.tests.forEach((data, t) => {
    cases.push({
      group: g,
      schema: group.schema,
      data,
      python: pythonOutput.results[g][t],
      decimal: pythonOutput.decimal[g][t],
      ajv: ajvVerdict(group.schema, data),
      library: libraryVerdict(group.schema, data)
    });
  });
});

// 5. Explain every disagreement.

/** True when `test` holds for the schema or anything nested in it. */
function mentions(schema, test) {
  if (Array.isArray(schema)) {
    return schema.some(item => mentions(item, test));
  }
  if (typeof schema !== 'object' || schema === null) {
    return false;
  }
  return (
    test(schema) || Object.values(schema).some(item => mentions(item, test))
  );
}

function mapDeep(value, key, leaf) {
  if (Array.isArray(value)) {
    return value.map(item => mapDeep(item, key, leaf));
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).flatMap(([k, v]) => {
        const renamed = key(k);
        return renamed === undefined ? [] : [[renamed, mapDeep(v, key, leaf)]];
      })
    );
  }
  return leaf(value);
}

// Names of the same length that no pattern in schemas.mjs tells apart.
const prototypeNames = new Map([
  ['__proto__', '__qroto__'],
  ['constructor', 'qonstructor'],
  ['toString', 'toZtring']
]);
const renamePrototypeNames = value =>
  mapDeep(
    value,
    k => prototypeNames.get(k) ?? k,
    v => (typeof v === 'string' ? (prototypeNames.get(v) ?? v) : v)
  );

const without = (schema, keyword) =>
  mapDeep(
    schema,
    k => (k === keyword ? undefined : k),
    v => v
  );

const legacyDependencies = {
  id: 'legacy-dependencies-keyword',
  correct: 'python',
  justification:
    'Python is right on a strict reading. Draft 2020-12 has no "dependencies" keyword ("dependentRequired" and "dependentSchemas" replaced it in 2019-09), and a keyword a dialect does not define is not an assertion (Core, section 4.3.1). The library and ajv still apply it, which the official test suite covers as an optional compatibility behaviour (optional/dependencies-compatibility). With "dependencies" removed from the schema both agree with Python on every case here.'
};

/** Moves "contains" out of any schema object that also has "prefixItems". */
function separateContains(schema) {
  if (Array.isArray(schema)) {
    return schema.map(separateContains);
  }
  if (typeof schema !== 'object' || schema === null) {
    return schema;
  }
  const mapped = Object.fromEntries(
    Object.entries(schema).map(([k, v]) => [k, separateContains(v)])
  );
  if (mapped.prefixItems === undefined || mapped.contains === undefined) {
    return mapped;
  }
  const { contains, minContains, maxContains, allOf = [], ...rest } = mapped;
  const moved = { contains };
  if (minContains !== undefined) moved.minContains = minContains;
  if (maxContains !== undefined) moved.maxContains = maxContains;
  return { ...rest, allOf: [...allOf, moved] };
}

/**
 * A disagreement must match one group of its list. The first match wins. Each
 * `matches` is an experiment where one exists: change one thing and see the
 * disagreement go away. The generator stops when a case matches no group, so
 * a new kind of disagreement is read by a person before it reaches a fixture.
 */
const libraryVsPython = [
  {
    id: 'format-is-asserted',
    correct: 'python',
    justification:
      'Python is right. Draft 2020-12 treats "format" as an annotation unless the format-assertion vocabulary is required (Validation, section 7.2.1). The library always asserts the formats it knows and has no switch to turn that off. With "format" removed from the schema the library agrees with Python on every case here.',
    matches: c =>
      libraryVerdict(without(c.schema, 'format'), c.data) === c.python
  },
  {
    ...legacyDependencies,
    matches: c =>
      libraryVerdict(without(c.schema, 'dependencies'), c.data) === c.python
  },
  {
    id: 'multipleOf-decimal-fraction',
    correct: 'library',
    justification:
      'The library is right. "multipleOf" holds when the instance divided by the keyword value is an integer (Validation, section 6.2.1), and for example 1.2 / 0.1 is 12. Python and ajv divide binary floats and get 11.999999999999998. Python agrees with the library on every case here once it parses numbers as decimal.Decimal.',
    matches: c =>
      c.library === c.decimal &&
      mentions(c.schema, s => !Number.isInteger(s.multipleOf ?? 1))
  }
];

const ajvVsPython = [
  {
    id: 'prototype-property-names',
    correct: 'python and library',
    justification:
      'Python and the library are right. A JSON object has only the members written in it (RFC 8259, section 4). The code ajv generates reads "constructor", "toString" and "__proto__" through the prototype chain, so it finds them on every object (its "ownProperties" option is off by default), and its deep equality throws on a member named "toString". With these three names replaced by ordinary ones ajv agrees with Python on every case here.',
    matches: c =>
      ajvVerdict(
        renamePrototypeNames(c.schema),
        renamePrototypeNames(c.data)
      ) === c.python
  },
  {
    id: 'contains-skipped-after-prefixItems',
    correct: 'python and library',
    justification:
      'Python and the library are right. Without "minContains", "contains" needs at least one matching item (Core, section 10.3.1.3), so an empty array fails. ajv skips "contains" when the array is shorter than the "prefixItems" of the same schema object. With "contains" moved into an "allOf" branch of that object, which means the same, ajv agrees with Python on every case here.',
    matches: c => ajvVerdict(separateContains(c.schema), c.data) === c.python
  },
  {
    ...legacyDependencies,
    matches: c =>
      ajvVerdict(without(c.schema, 'dependencies'), c.data) === c.python
  },
  {
    id: 'dynamicRef',
    correct: 'python and library',
    justification:
      'Python and the library are right. "$dynamicRef" first resolves like "$ref"; if that lands on a "$dynamicAnchor", the outermost schema resource in the dynamic scope that declares the same anchor replaces the target (Core, section 8.2.3.2). ajv overflows the stack on some of these schemas, refuses a "$dynamicRef" whose URI is more than a fragment, and returns a different verdict on others. Every schema here uses "$dynamicRef"; no experiment isolates the cause further.',
    matches: c => mentions(c.schema, s => s.$dynamicRef !== undefined)
  }
];

function classify(list, pair) {
  const buckets = list.map(group => ({ ...group, cases: [] }));
  const unclassified = [];
  for (const c of cases.filter(pair)) {
    const bucket = buckets.find(b => b.matches(c));
    (bucket ? bucket.cases : unclassified).push(c);
  }
  return { buckets: buckets.filter(b => b.cases.length > 0), unclassified };
}

const library = classify(libraryVsPython, c => c.library !== c.python);
const ajv = classify(ajvVsPython, c => c.ajv !== c.python);
const unclassified = [...library.unclassified, ...ajv.unclassified];
if (unclassified.length > 0) {
  console.error(
    unclassified
      .slice(0, 10)
      .map(({ group, ...rest }) => JSON.stringify(rest))
      .join('\n')
  );
  throw new Error(
    `${unclassified.length} disagreements match no group in generate.mjs.`
  );
}

// 6. Write the fixtures.
const version = name =>
  JSON.parse(
    readFileSync(
      join(dirname(require.resolve(`${name}/package.json`)), 'package.json'),
      'utf8'
    )
  ).version;

const agree = c => c.python === c.ajv && c.python === c.library;
const agreeing = cases.filter(agree);
const meta = {
  seed: SEED,
  schemas: SCHEMAS,
  generated: cases.length,
  oracles: {
    python: pythonOutput.versions.python,
    jsonschema: pythonOutput.versions.jsonschema,
    referencing: pythonOutput.versions.referencing,
    ajv: version('ajv')
  },
  generator: { 'fast-check': version('fast-check') }
};

// One schema per line keeps the files small and the diffs readable.
function bySchema(list, fields) {
  const lines = [];
  groups.forEach((group, g) => {
    const tests = list.filter(c => c.group === g).map(fields);
    if (tests.length > 0) {
      lines.push(JSON.stringify({ schema: group.schema, tests }));
    }
  });
  return `[\n${lines.join(',\n')}\n]`;
}

function section(buckets) {
  return `[\n${buckets
    .map(
      b =>
        `{"id":${JSON.stringify(b.id)},"correct":${JSON.stringify(
          b.correct
        )},"cases":${b.cases.length},"justification":${JSON.stringify(
          b.justification
        )},\n"groups":${bySchema(b.cases, c => ({
          data: c.data,
          python: c.python,
          ajv: c.ajv,
          library: c.library
        }))}}`
    )
    .join(',\n')}\n]`;
}

const count = (list, verdict) => list.filter(c => c.python === verdict).length;

const fixturesMeta = {
  description: 'Cases on which Python jsonschema, ajv and the library agree.',
  ...meta,
  cases: agreeing.length,
  valid: count(agreeing, true),
  invalid: count(agreeing, false)
};
writeFileSync(
  join(here, 'fixtures.json'),
  `{"meta":${JSON.stringify(fixturesMeta)},\n"groups":${bySchema(
    agreeing,
    c => ({ data: c.data, python: c.python, ajv: c.ajv })
  )}}\n`
);

const disagreementsMeta = {
  description:
    'Cases on which the implementations disagree, grouped by cause. A case that differs from Python in both the library and ajv is listed in both sections.',
  ...meta,
  cases: cases.length - agreeing.length,
  libraryVsPython: cases.filter(c => c.library !== c.python).length,
  ajvVsPython: cases.filter(c => c.ajv !== c.python).length
};
writeFileSync(
  join(here, 'disagreements.json'),
  `{"meta":${JSON.stringify(disagreementsMeta)},\n"libraryVsPython":${section(
    library.buckets
  )},\n"ajvVsPython":${section(ajv.buckets)}}\n`
);

console.log(
  JSON.stringify(
    {
      ...meta,
      python: { valid: count(cases, true), invalid: count(cases, false) },
      agreeing: {
        cases: agreeing.length,
        valid: count(agreeing, true),
        invalid: count(agreeing, false)
      },
      libraryVsPython: Object.fromEntries(
        library.buckets.map(b => [b.id, b.cases.length])
      ),
      ajvVsPython: Object.fromEntries(
        ajv.buckets.map(b => [b.id, b.cases.length])
      )
    },
    null,
    2
  )
);
