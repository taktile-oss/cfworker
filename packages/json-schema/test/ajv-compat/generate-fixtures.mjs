// Records Ajv's verdict for every schema and instance in `cases.mjs` and
// `value-cases.mjs`, and Ajv's first error for those in `error-cases.mjs`.
// Run from the package directory: `node test/ajv-compat/generate-fixtures.mjs`.

import addFormats from 'ajv-formats';
import Ajv2020 from 'ajv/dist/2020.js';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';
import { cases as strictCases } from '../strict/cases.mjs';
import { cases, instances } from './cases.mjs';
import {
  cases as errorCases,
  instances as errorInstances,
  metaSchemas
} from './error-cases.mjs';
import { groups } from './value-cases.mjs';

// ajv-formats orders a time without an offset in the local time zone. The
// tests run in UTC.
process.env.TZ = 'UTC';

const require = createRequire(import.meta.url);
const target = fileURLToPath(new URL('./fixtures.json', import.meta.url));

function verdicts(schema) {
  // A new instance per schema: ajv remembers every `$id` it has compiled.
  const validate = new Ajv2020.default({
    strict: false,
    logger: false
  }).compile(structuredClone(schema));
  return instances.map(instance => validate(structuredClone(instance)));
}

const fixtures = {
  ajv: require('ajv/package.json').version,
  instances,
  // `expected` holds one verdict per instance, in the order of `instances`.
  cases: Object.entries(cases).map(([name, schema]) => ({
    name,
    schema,
    expected: verdicts(schema)
  }))
};

// One letter per instance: T when Ajv, with ajv-formats, accepts it.
function valueVerdicts(schema, groupInstances) {
  const ajv = new Ajv2020.default({ strict: false, logger: false });
  addFormats.default(ajv);
  const validate = ajv.compile(structuredClone(schema));
  return groupInstances
    .map(instance => (validate(structuredClone(instance)) ? 'T' : 'F'))
    .join('');
}

const valueTarget = fileURLToPath(
  new URL('./value-fixtures.json', import.meta.url)
);
const valueFixtures = {
  ajv: require('ajv/package.json').version,
  ajvFormats: require('ajv-formats/package.json').version,
  groups: groups.map(group => ({
    name: group.name,
    instances: group.instances,
    cases: Object.entries(group.cases).map(([name, schema]) => ({
      name,
      schema,
      expected: valueVerdicts(schema, group.instances)
    }))
  }))
};

function pick(error) {
  const { instancePath, schemaPath, keyword, message } = error;
  return { instancePath, schemaPath, keyword, message };
}

// The first error for each instance that Ajv rejects. Instances with the
// same error share an entry, which lists their indexes in `instances`.
function firstErrors(schema) {
  const ajv = new Ajv2020.default({ strict: false, logger: false });
  addFormats.default(ajv);
  const validate = ajv.compile(structuredClone(schema));
  const errors = new Map();
  errorInstances.forEach((instance, index) => {
    if (validate(structuredClone(instance))) {
      return;
    }
    const error = pick(validate.errors[0]);
    const key = JSON.stringify(error);
    if (!errors.has(key)) {
      errors.set(key, { ...error, instances: [] });
    }
    errors.get(key).instances.push(index);
  });
  return [...errors.values()];
}

// The first error of `validateSchema`, which is the same with and without
// `allErrors`; `null` for a schema that is valid against the meta-schema, and
// for one whose `$schema` makes `validateSchema` throw.
function metaSchemaError(schema) {
  const [first, all] = [false, true].map(allErrors => {
    const ajv = new Ajv2020.default({ allErrors, logger: false });
    try {
      return ajv.validateSchema(structuredClone(schema))
        ? null
        : pick(ajv.errors[0]);
    } catch {
      return null;
    }
  });
  if (JSON.stringify(first) !== JSON.stringify(all)) {
    throw new Error(
      `allErrors changes the first error for ${JSON.stringify(schema)}`
    );
  }
  return first;
}

const errorTarget = fileURLToPath(
  new URL('./error-fixtures.json', import.meta.url)
);
const errorFixtures = {
  ajv: require('ajv/package.json').version,
  ajvFormats: require('ajv-formats/package.json').version,
  instances: errorInstances,
  cases: Object.entries(errorCases).map(([name, schema]) => ({
    name,
    schema,
    errors: firstErrors(schema)
  })),
  metaSchemaCases: [...metaSchemas, ...Object.values(strictCases)]
    .map(schema => ({ schema, error: metaSchemaError(schema) }))
    // The schemas that are valid against the meta-schema are in the fixtures
    // of the strict mode tests.
    .filter(({ error }) => error !== null)
};

const options = await prettier.resolveConfig(target);
await writeFile(
  target,
  await prettier.format(JSON.stringify(fixtures), {
    ...options,
    parser: 'json'
  })
);
await writeFile(
  valueTarget,
  await prettier.format(JSON.stringify(valueFixtures), {
    ...options,
    parser: 'json'
  })
);
await writeFile(
  errorTarget,
  await prettier.format(JSON.stringify(errorFixtures), {
    ...options,
    parser: 'json'
  })
);
console.log(
  `${errorFixtures.cases.length} schemas with first errors, ${errorFixtures.metaSchemaCases.length} schemas with a meta-schema error`
);
const written = JSON.parse(await readFile(target, 'utf8'));
console.log(
  `${written.cases.length} schemas, ${written.instances.length} instances each`
);
