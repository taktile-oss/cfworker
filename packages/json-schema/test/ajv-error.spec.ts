import { expect } from 'chai';
import { AjvError } from '../src/ajv-error.js';
import {
  checkMetaSchema,
  checkSchema,
  checkSchemaStrict,
  StrictModeError,
  StrictValidator
} from '../src/strict.js';
import { Schema, ValidatorOptions } from '../src/types.js';
import { Validator } from '../src/validator.js';
import fixtures from './ajv-compat/error-fixtures.json';

const instances = fixtures.instances as unknown[];
const cases = fixtures.cases as unknown as {
  name: string;
  schema: Schema | boolean;
  errors: (AjvError & { instances: number[] })[];
}[];
const metaSchemaCases = fixtures.metaSchemaCases as {
  schema: unknown;
  error: AjvError;
}[];

const ajvOptions: ValidatorOptions = {
  nullable: true,
  dynamicRef: 'ajv',
  formats: 'ajv',
  multipleOf: 'ajv',
  inheritedProperties: true
};

describe('Errors of Ajv', () => {
  // The expected errors come from Ajv: see ./ajv-compat/generate-fixtures.mjs.
  describe(`Validator.ajvError against ajv ${fixtures.ajv} with ajv-formats ${fixtures.ajvFormats}`, () => {
    for (const { name, schema, errors } of cases) {
      it(name, () => {
        const validator = new Validator(schema, '2020-12', true, ajvOptions);
        const expected = instances.map((_, index) => {
          const error = errors.find(error => error.instances.includes(index));
          if (!error) {
            return null;
          }
          const { instancePath, schemaPath, keyword, message } = error;
          return { instancePath, schemaPath, keyword, message };
        });
        const actual = instances.map(instance => validator.ajvError(instance));
        expect(actual).to.deep.equal(expected);
      });
    }

    it('gives the same error when a validator is used again', () => {
      const validator = new Validator(
        {
          $dynamicAnchor: 'node',
          type: 'object',
          properties: { child: { $dynamicRef: '#node' } }
        },
        '2020-12',
        true,
        ajvOptions
      );
      const first = validator.ajvError({ child: { child: 1 } });
      expect(first).to.deep.equal({
        instancePath: '/child/child',
        schemaPath: '#/type',
        keyword: 'type',
        message: 'must be object'
      });
      expect(validator.ajvError({ child: {} })).to.equal(null);
      expect(validator.ajvError({ child: { child: 1 } })).to.deep.equal(first);
    });

    it('agrees with validate on the verdict', () => {
      const validator = new Validator(
        { type: 'string', nullable: true, format: 'date' },
        '2020-12',
        true,
        ajvOptions
      );
      for (const instance of [null, '2020-01-01', '2020-13-01', 1]) {
        expect(validator.ajvError(instance) === null).to.equal(
          validator.validate(instance).valid
        );
      }
    });

    it('reads the keywords as the options say', () => {
      const schema: Schema = { type: 'string', nullable: true };
      expect(new Validator(schema, '2020-12').ajvError(null)).to.deep.equal({
        instancePath: '',
        schemaPath: '#/type',
        keyword: 'type',
        message: 'must be string'
      });
      expect(
        new Validator(schema, '2020-12', true, ajvOptions).ajvError(null)
      ).to.equal(null);
    });

    it("falls back to this library's error where Ajv has none", () => {
      // Ajv does not compile a draft 2020-12 schema with a list in `items`.
      const validator = new Validator(
        { items: [{ type: 'number' }] } as Schema,
        '2020-12',
        true,
        ajvOptions
      );
      expect(validator.ajvError(['a'])).to.deep.equal({
        instancePath: '/0',
        schemaPath: '#/items/0/type',
        keyword: 'type',
        message: 'Instance type "string" is invalid. Expected "number".'
      });
    });

    it('is available on a StrictValidator', () => {
      const validator = new StrictValidator(
        { type: 'object', properties: { a: { type: 'number' } } },
        {},
        true,
        ajvOptions
      );
      expect(validator.ajvError({ a: 'x' })).to.deep.equal({
        instancePath: '/a',
        schemaPath: '#/properties/a/type',
        keyword: 'type',
        message: 'must be number'
      });
    });
  });

  describe(`metaSchemaError against validateSchema of ajv ${fixtures.ajv}`, () => {
    for (const { schema, error } of metaSchemaCases) {
      it(JSON.stringify(schema), () => {
        expect(checkMetaSchema(schema)?.metaSchemaError).to.deep.equal(error);
      });
    }

    it('is absent for an error that is not from the meta-schema', () => {
      const error = checkSchemaStrict({ $ref: '#/$defs/missing' });
      expect(error?.kind).to.equal('ref');
      expect(error).not.to.have.property('metaSchemaError');
    });

    it('is given by checkSchema, checkSchemaStrict and StrictModeError', () => {
      const schema = { type: 'nope' };
      const expected = {
        instancePath: '/type',
        schemaPath: '#/$defs/simpleTypes/enum',
        keyword: 'enum',
        message: 'must be equal to one of the allowed values'
      };
      expect(checkSchema(schema)?.metaSchemaError).to.deep.equal(expected);
      expect(checkSchemaStrict(schema)?.metaSchemaError).to.deep.equal(
        expected
      );
      let thrown: unknown;
      try {
        new StrictValidator(schema as unknown as Schema);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).to.be.instanceOf(StrictModeError);
      expect((thrown as StrictModeError).metaSchemaError).to.deep.equal(
        expected
      );
    });
  });
});
