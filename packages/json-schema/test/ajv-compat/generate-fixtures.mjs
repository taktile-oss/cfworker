// Records Ajv's verdict for every schema and instance in `cases.mjs` and
// `value-cases.mjs`.
// Run from the package directory: `node test/ajv-compat/generate-fixtures.mjs`.

import addFormats from 'ajv-formats';
import Ajv2020 from 'ajv/dist/2020.js';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';
import { cases, instances } from './cases.mjs';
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
const written = JSON.parse(await readFile(target, 'utf8'));
console.log(
  `${written.cases.length} schemas, ${written.instances.length} instances each`
);
