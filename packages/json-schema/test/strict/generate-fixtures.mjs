// Records what ajv says about every schema in `cases.mjs`: compiled with and
// without strict mode, and checked against the meta-schema alone.
// Run from the package directory: `node test/strict/generate-fixtures.mjs`.

import addFormats from 'ajv-formats';
import Ajv2020 from 'ajv/dist/2020.js';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';
import { cases, variants } from './cases.mjs';

const require = createRequire(import.meta.url);
const target = fileURLToPath(new URL('./fixtures.json', import.meta.url));

function createAjv(
  { allowUnionTypes = false, keywords = {}, formats = [] },
  strict = true
) {
  const ajv = new Ajv2020.default({
    strict,
    allowUnionTypes,
    logger: false
  });
  addFormats.default(ajv);
  for (const format of formats) {
    ajv.addFormat(format, true);
  }
  for (const [keyword, schemaType] of Object.entries(keywords)) {
    if (schemaType === true) {
      ajv.addKeyword(keyword);
    } else {
      ajv.addKeyword({ keyword, schemaType });
    }
  }
  return ajv;
}

function verdict(schema, options, strict) {
  try {
    // A new instance per schema: ajv remembers every `$id` it has compiled.
    createAjv(options, strict).compile(schema);
    return { valid: true };
  } catch (err) {
    return { valid: false, message: err.message };
  }
}

// What `validateSchema` says: the meta-schema alone, nothing compiled.
function metaSchemaVerdict(schema) {
  const ajv = new Ajv2020.default({ logger: false });
  try {
    if (ajv.validateSchema(schema)) {
      return { valid: true };
    }
    return {
      valid: false,
      message: `schema is invalid: ${ajv.errorsText()}`
    };
  } catch (err) {
    return { valid: false, message: err.message };
  }
}

const reference = createAjv({});

const fixtures = {
  ajv: require('ajv/package.json').version,
  ajvFormats: require('ajv-formats/package.json').version,
  keywords: Object.keys(reference.RULES.keywords).sort(),
  formats: Object.keys(reference.formats).sort(),
  variants,
  // `expected` holds one verdict per variant, in the order of `variants`.
  cases: Object.entries(cases).map(([name, schema]) => ({
    name,
    schema,
    expected: variants.map(({ options }) => verdict(schema, options, true)),
    // The same without strict mode.
    expectedNonStrict: variants.map(({ options }) =>
      verdict(schema, options, false)
    ),
    // The meta-schema alone. It does not depend on the variant.
    expectedMetaSchema: metaSchemaVerdict(schema)
  }))
};

const config = await prettier.resolveConfig(target);
await writeFile(
  target,
  await prettier.format(JSON.stringify(fixtures), {
    ...config,
    filepath: target
  })
);

const written = JSON.parse(await readFile(target, 'utf8'));
console.log(
  `${written.cases.length} schemas in ${written.variants.length} variants written to ${target}`
);
