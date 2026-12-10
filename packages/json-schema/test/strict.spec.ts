import { expect } from 'chai';
import {
  assertSchemaStrict,
  checkMetaSchema,
  checkSchema,
  checkSchemaStrict,
  strictFormats,
  StrictModeError,
  StrictValidator,
  StrictOptions,
  strictKeywords
} from '../src/strict.js';
import { Schema } from '../src/types.js';
import { Validator } from '../src/validator.js';
import fixtures from './strict/fixtures.json';

interface Verdict {
  valid: boolean;
  message?: string;
}

const variants = fixtures.variants as {
  name: string;
  options: StrictOptions;
}[];
const cases = fixtures.cases as {
  name: string;
  schema: unknown;
  expected: Verdict[];
  expectedNonStrict: Verdict[];
  expectedMetaSchema: Verdict;
}[];

const NON_STRICT_KINDS = ['schema', 'ref', 'compile'];

describe('checkSchema', () => {
  // The expected verdicts come from Ajv without strict mode: see
  // ./strict/generate-fixtures.mjs.
  describe(`fixtures of ajv ${fixtures.ajv}`, () => {
    variants.forEach(({ name: variant, options }, index) => {
      describe(variant, () => {
        for (const { name, schema, expectedNonStrict } of cases) {
          const { valid, message } = expectedNonStrict[index]!;
          it(name, () => {
            const error = checkSchema(schema, options);
            if (valid) {
              expect(error).to.equal(null);
              return;
            }
            expect(error).not.to.equal(null);
            expect(NON_STRICT_KINDS).to.include(error!.kind);
            if (message!.startsWith('schema is invalid: ')) {
              // Ajv lists every meta-schema error; only the first is reported.
              expect(error!.kind).to.equal('schema');
              expect(`${message},`.startsWith(`${error!.message},`)).to.equal(
                true,
                `"${error!.message}" does not start "${message}"`
              );
            } else {
              expect(error!.message).to.equal(message);
            }
          });
        }
      });
    });
  });

  it('reports the kind of each error and where it is', () => {
    const unknown = { type: 'object', tpye: 'string', required: ['z'] };
    const errors: [unknown, string, string][] = [
      [
        { ...unknown, properties: { a: { $ref: '#/missing' } } },
        'ref',
        '#/properties/a/$ref'
      ],
      [
        { ...unknown, properties: { a: { type: 'string', pattern: '(' } } },
        'compile',
        '#/properties/a/pattern'
      ],
      [
        { ...unknown, properties: { a: { type: 'nope' } } },
        'schema',
        '#/properties/a/type'
      ]
    ];
    for (const [schema, kind, path] of errors) {
      const error = checkSchema(schema);
      expect(error?.kind).to.equal(kind);
      expect(error?.path).to.equal(path);
    }
    expect(checkSchema(unknown)).to.equal(null);
  });
});

describe('checkMetaSchema', () => {
  // The expected verdicts come from Ajv's `validateSchema`: see
  // ./strict/generate-fixtures.mjs.
  describe(`fixtures of ajv ${fixtures.ajv}`, () => {
    for (const { name, schema, expectedMetaSchema } of cases) {
      const { valid, message } = expectedMetaSchema;
      it(name, () => {
        const error = checkMetaSchema(schema);
        if (valid) {
          expect(error).to.equal(null);
          return;
        }
        expect(error?.kind).to.equal('schema');
        if (message!.startsWith('schema is invalid: ')) {
          // Ajv lists every meta-schema error; only the first is reported.
          expect(`${message},`.startsWith(`${error!.message},`)).to.equal(
            true,
            `"${error!.message}" does not start "${message}"`
          );
        } else {
          expect(error!.message).to.equal(message);
        }
      });
    }
  });

  it('does not read references, anchors or regular expressions', () => {
    const schemas = [
      { $ref: '#/missing' },
      { $ref: 'https://example.com/other' },
      { type: 'string', pattern: '(' },
      { $defs: { a: { $id: 'urn:same' }, b: { $id: 'urn:same' } } }
    ];
    for (const schema of schemas) {
      expect(checkMetaSchema(schema)).to.equal(null);
      expect(checkSchema(schema)).not.to.equal(null);
    }
  });

  it('reports where the schema is invalid', () => {
    expect(
      checkMetaSchema({
        type: 'nope',
        $defs: { a: { $id: 'urn:same' }, b: { $id: 'urn:same' } }
      })
    ).to.deep.include({
      kind: 'schema',
      message:
        'schema is invalid: data/type must be equal to one of the allowed values',
      path: '#/type'
    });
    expect(checkMetaSchema(true)).to.equal(null);
    expect(checkMetaSchema(7)?.message).to.equal(
      'schema is invalid: data must be object,boolean'
    );
  });
});

describe('a schema key with a lone surrogate', () => {
  const key = '\ud800';

  it('is a compile error where Ajv builds a schema path from it', () => {
    const schema = {
      type: 'object',
      properties: { [key]: { type: 'string' } }
    };
    const expected = {
      kind: 'compile',
      message: 'URI malformed',
      path: '#/properties/%ED%A0%80'
    };

    expect(checkSchema(schema)).to.deep.equal(expected);
    expect(checkSchemaStrict(schema)).to.deep.equal(expected);
    expect(() => new StrictValidator(schema as Schema)).to.throw(
      StrictModeError,
      'URI malformed'
    );
  });

  it('does not make a check throw anything but its own error', () => {
    const schemas = [
      { type: 'object', $defs: { [key]: { type: 'string' } } },
      { type: 'object', dependentRequired: { [key]: ['b'] } },
      { type: 'object', dependentSchemas: { [key]: { required: ['b'] } } },
      { type: 'object', patternProperties: { [key]: { type: 'string' } } },
      { type: 'object', properties: { [key]: { type: 'nope' } } },
      { type: 'object', properties: { a: { $ref: '#/$defs/%ED%A0%80' } } },
      { [key]: 1 },
      { enum: [key], const: key, required: [key] }
    ];
    for (const schema of schemas) {
      expect(() => checkSchema(schema)).not.to.throw();
      expect(() => checkSchemaStrict(schema)).not.to.throw();
      expect(() => checkMetaSchema(schema)).not.to.throw();
    }
    expect(checkMetaSchema(schemas[4])).to.deep.include({
      kind: 'schema',
      message:
        'schema is invalid: data/properties/\ud800/type must be equal to one of the allowed values',
      path: '#/properties/%ED%A0%80/type'
    });
  });
});

describe('a reference that is not a URI reference', () => {
  it('is a compile error where Ajv resolves it', () => {
    const malformedRef = {
      type: 'object',
      properties: { score: { $ref: 'http://[' } },
      $defs: { s: { $id: 'http://[', type: 'number' } }
    };
    const malformedTargetId = {
      type: 'object',
      properties: { score: { $ref: '#/$defs/s' } },
      $defs: { s: { $id: 'http://[', type: 'number' } }
    };
    for (const schema of [malformedRef, malformedTargetId]) {
      const expected = {
        kind: 'compile',
        message: 'URI host is malformed.',
        path: '#/properties/score/$ref'
      };
      expect(checkSchema(schema)).to.deep.equal(expected);
      expect(checkSchemaStrict(schema)).to.deep.equal(expected);
      expect(checkMetaSchema(schema)).to.equal(null);
    }
  });

  it('is accepted where nothing refers to it', () => {
    const schema = {
      type: 'object',
      $defs: { s: { $id: 'http://[', type: 'number' } }
    };
    expect(checkSchema(schema)).to.equal(null);
    expect(checkSchemaStrict(schema)).to.equal(null);
  });
});

describe('checkSchemaStrict', () => {
  // The expected verdicts come from Ajv: see ./strict/generate-fixtures.mjs.
  describe(`fixtures of ajv ${fixtures.ajv}`, () => {
    variants.forEach(({ name: variant, options }, index) => {
      describe(variant, () => {
        for (const { name, schema, expected } of cases) {
          const { valid, message } = expected[index]!;
          it(name, () => {
            const error = checkSchemaStrict(schema, options);
            if (valid) {
              expect(error).to.equal(null);
              return;
            }
            expect(error).not.to.equal(null);
            if (message!.startsWith('schema is invalid: ')) {
              // Ajv lists every meta-schema error; only the first is reported.
              expect(error!.kind).to.equal('schema');
              expect(`${message},`.startsWith(`${error!.message},`)).to.equal(
                true,
                `"${error!.message}" does not start "${message}"`
              );
            } else {
              expect(error!.message).to.equal(message);
            }
          });
        }
      });
    });

    it('knows the same keywords', () => {
      expect([...strictKeywords].sort()).to.deep.equal(fixtures.keywords);
    });

    it('knows the same formats', () => {
      expect([...strictFormats].sort()).to.deep.equal(fixtures.formats);
    });
  });

  it('accepts a schema that follows the restrictions', () => {
    const schema = {
      type: 'object',
      properties: {
        name: { type: 'string', minLength: 1 },
        tags: { type: 'array', items: { type: 'string' }, uniqueItems: true },
        owner: { $ref: '#/$defs/owner' }
      },
      required: ['name'],
      additionalProperties: false,
      $defs: { owner: { type: ['string', 'null'], format: 'email' } }
    };

    expect(checkSchemaStrict(schema)).to.equal(null);
  });

  it('reports the kind of each error and where it is', () => {
    const errors: [unknown, string, string][] = [
      [{ type: 'nope' }, 'schema', '#/type'],
      [
        { type: 'object', properties: { 'a/b': { minLength: '1' } } },
        'schema',
        '#/properties/a~1b/minLength'
      ],
      [1, 'schema', '#'],
      [
        { $schema: 'http://json-schema.org/draft-07/schema#' },
        'schema',
        '#/$schema'
      ],
      [
        { type: 'object', properties: { a: { tpye: 'string' } } },
        'unknownKeyword',
        '#/properties/a/tpye'
      ],
      [
        { type: 'array', items: { type: 'string', format: 'nope' } },
        'unknownFormat',
        '#/items/format'
      ],
      [{ type: 'string', if: { minLength: 1 } }, 'ignoredKeyword', '#/if'],
      [{ type: 'array', minContains: 1 }, 'ignoredKeyword', '#/minContains'],
      [{ type: 'string', minimum: 1 }, 'strictTypes', '#/minimum'],
      [{ type: ['string', 'number'] }, 'strictTypes', '#/type'],
      [
        { type: 'string', anyOf: [{ type: 'number' }] },
        'strictTypes',
        '#/anyOf/0/type'
      ],
      [{ type: 'object', required: ['a'] }, 'strictRequired', '#/required'],
      [
        { type: 'array', prefixItems: [{ type: 'string' }] },
        'strictTuples',
        '#/prefixItems'
      ],
      [
        {
          type: 'object',
          properties: { ab: {} },
          patternProperties: { '^a': { type: 'string' } }
        },
        'strictSchema',
        '#/patternProperties/%5Ea'
      ],
      [
        { type: 'object', properties: { a: { $ref: '#/$defs/a' } } },
        'ref',
        '#/properties/a/$ref'
      ],
      [
        { $defs: { a: { $id: 'urn:a:b' }, b: { $id: 'urn:a:b' } } },
        'ref',
        '#/$defs/b/$id'
      ],
      [{ type: 'string', pattern: '(' }, 'compile', '#/pattern'],
      [{ nullable: true }, 'compile', '#/nullable'],
      [{ enum: [] }, 'compile', '#/enum']
    ];

    for (const [schema, kind, path] of errors) {
      const error = checkSchemaStrict(schema);
      expect(error, JSON.stringify(schema)).to.deep.include({ kind, path });
    }
  });

  it('locates an error in the target of a reference', () => {
    const error = checkSchemaStrict({
      $id: 'https://example.com/root',
      type: 'object',
      properties: { a: { $ref: '#/$defs/a' } },
      $defs: { a: { type: 'string', minimum: 1 } }
    });

    expect(error).to.deep.equal({
      kind: 'strictTypes',
      message:
        'strict mode: missing type "number" for keyword "minimum" at "https://example.com/root#/$defs/a" (strictTypes)',
      path: '#/$defs/a/minimum'
    });
  });

  it('rejects a schema that is null', () => {
    expect(checkSchemaStrict(null)).to.deep.equal({
      kind: 'schema',
      message: 'schema must be object or boolean',
      path: '#'
    });
  });

  it('treats an undefined value as an unknown keyword only when the keyword is unknown', () => {
    expect(checkSchemaStrict({ type: 'string', title: undefined })).to.equal(
      null
    );
    expect(
      checkSchemaStrict({ type: 'string', bad: undefined })?.kind
    ).to.equal('unknownKeyword');
  });

  it('does not change the schema', () => {
    const schema = {
      $id: 'https://example.com/root',
      type: 'object',
      properties: { a: { $ref: '#/$defs/a' } },
      $defs: { a: { type: 'string' } }
    };
    const before = JSON.stringify(schema);

    checkSchemaStrict(schema);

    expect(JSON.stringify(schema)).to.equal(before);
    expect(Object.getOwnPropertyNames(schema.properties.a)).to.deep.equal([
      '$ref'
    ]);
  });

  describe('options', () => {
    it('allows union types', () => {
      const schema = { type: ['string', 'number'] };

      expect(checkSchemaStrict(schema)?.kind).to.equal('strictTypes');
      expect(checkSchemaStrict(schema, { allowUnionTypes: true })).to.equal(
        null
      );
    });

    it('accepts extra keywords and checks the type of their values', () => {
      const options: StrictOptions = {
        keywords: {
          label: true,
          hidden: 'boolean',
          weight: ['number', 'string']
        }
      };

      expect(
        checkSchemaStrict(
          { type: 'string', label: 1, hidden: true, weight: 'x' },
          options
        )
      ).to.equal(null);
      expect(
        checkSchemaStrict({ type: 'string', hidden: 'yes' }, options)
      ).to.deep.equal({
        kind: 'compile',
        message: 'hidden value must be ["boolean"]',
        path: '#/hidden'
      });
      expect(
        checkSchemaStrict({ type: 'string', weight: true }, options)?.message
      ).to.equal('weight value must be ["number","string"]');
    });

    it('accepts extra formats', () => {
      const schema = { type: 'string', format: 'ticket-id' };

      expect(checkSchemaStrict(schema)?.kind).to.equal('unknownFormat');
      expect(checkSchemaStrict(schema, { formats: ['ticket-id'] })).to.equal(
        null
      );
    });
  });
});

describe('assertSchemaStrict', () => {
  it('throws the error', () => {
    let thrown: unknown;
    try {
      assertSchemaStrict({ type: 'string', bad: 1 });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).to.be.instanceOf(StrictModeError);
    expect(thrown).to.be.instanceOf(Error);
    expect(thrown).to.include({
      name: 'StrictModeError',
      kind: 'unknownKeyword',
      message: 'strict mode: unknown keyword: "bad"',
      path: '#/bad'
    });
  });

  it('returns for a schema that passes', () => {
    assertSchemaStrict({ type: 'string' });
  });
});

describe('StrictValidator', () => {
  const unknownKeyword: Schema = { type: 'string', bad: 1 };

  it('throws for a schema that strict mode rejects', () => {
    expect(() => new StrictValidator(unknownKeyword)).to.throw(
      StrictModeError,
      'strict mode: unknown keyword: "bad"'
    );
  });

  it('validates with a schema that strict mode accepts', () => {
    const validator = new StrictValidator({
      type: 'object',
      $dynamicAnchor: 'node',
      properties: {
        name: { type: 'string' },
        children: { type: 'array', items: { $dynamicRef: '#node' } }
      },
      required: ['name']
    });

    expect(validator).to.be.instanceOf(Validator);
    expect(
      validator.validate({ name: 'a', children: [{ name: 'b' }] }).valid
    ).to.equal(true);
    expect(validator.validate({ name: 'a', children: [{}] }).valid).to.equal(
      false
    );
  });

  it('takes strict mode options', () => {
    const schema: Schema = { type: ['string', 'number'], label: 'x' };

    expect(() => new StrictValidator(schema as Schema)).to.throw(
      StrictModeError
    );
    const validator = new StrictValidator(schema, {
      allowUnionTypes: true,
      keywords: { label: 'string' }
    });
    expect(validator.validate(1).valid).to.equal(true);
    expect(validator.validate(true).valid).to.equal(false);
  });

  it('accepts a boolean schema', () => {
    expect(new StrictValidator(false).validate(1).valid).to.equal(false);
  });

  it('stops at the first error unless told otherwise', () => {
    const schema: Schema = {
      type: 'object',
      properties: { a: { type: 'string' }, b: { type: 'string' } }
    };
    const instance = { a: 1, b: 2 };
    const count = (validator: Validator) =>
      validator.validate(instance).errors.filter(e => e.keyword === 'type')
        .length;

    expect(count(new StrictValidator(schema))).to.equal(1);
    expect(count(new StrictValidator(schema, {}, false))).to.equal(2);
  });

  it('leaves Validator as it was', () => {
    const validator = new Validator(unknownKeyword, '2020-12');

    expect(validator.validate('a').valid).to.equal(true);
  });
});
