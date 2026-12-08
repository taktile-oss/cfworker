import { expect } from 'chai';
import { StrictValidator } from '../src/strict.js';
import { Schema, ValidatorOptions } from '../src/types.js';
import { Validator } from '../src/validator.js';
import fixtures from './ajv-compat/fixtures.json';

const instances = fixtures.instances as unknown[];
const cases = fixtures.cases as {
  name: string;
  schema: Schema;
  expected: boolean[];
}[];

const ajvOptions: ValidatorOptions = { nullable: true, dynamicRef: 'ajv' };

function valid(
  schema: Schema,
  instance: unknown,
  options?: ValidatorOptions,
  shortCircuit = true
): boolean {
  return new Validator(schema, '2020-12', shortCircuit, options).validate(
    instance
  ).valid;
}

describe('Validator options', () => {
  // The expected verdicts come from Ajv without strict mode: see
  // ./ajv-compat/generate-fixtures.mjs.
  describe(`nullable and dynamicRef: 'ajv' against ajv ${fixtures.ajv}`, () => {
    for (const { name, schema, expected } of cases) {
      for (const shortCircuit of [true, false]) {
        it(`${name}${shortCircuit ? '' : ' (all errors)'}`, () => {
          const actual = instances.map(instance =>
            valid(schema, instance, ajvOptions, shortCircuit)
          );
          expect(actual).to.deep.equal(expected);
        });
      }
    }

    it('gives the same verdicts when a validator is used again', () => {
      for (const { schema, expected } of cases) {
        const validator = new Validator(schema, '2020-12', true, ajvOptions);
        const once = instances.map(i => validator.validate(i).valid);
        const again = instances.map(i => validator.validate(i).valid);
        expect(once).to.deep.equal(expected);
        expect(again).to.deep.equal(expected);
      }
    });
  });

  describe('nullable', () => {
    const schema: Schema = { type: 'string', nullable: true };

    it('has no effect by default', () => {
      expect(valid(schema, null)).to.equal(false);
      expect(valid(schema, null, {})).to.equal(false);
      expect(valid(schema, null, { nullable: false })).to.equal(false);
      expect(valid(schema, 'a')).to.equal(true);
    });

    it('accepts null for a typed schema when on', () => {
      expect(valid(schema, null, { nullable: true })).to.equal(true);
      expect(valid(schema, 1, { nullable: true })).to.equal(false);
    });

    it('does not accept null for nullable: false', () => {
      expect(
        valid({ type: 'string', nullable: false }, null, { nullable: true })
      ).to.equal(false);
    });

    it('still applies enum and const to the null', () => {
      const options = { nullable: true };
      expect(
        valid({ type: 'string', nullable: true, enum: ['a'] }, null, options)
      ).to.equal(false);
      expect(
        valid({ type: 'string', nullable: true, const: null }, null, options)
      ).to.equal(true);
    });

    it('works in drafts other than 2020-12', () => {
      for (const draft of ['4', '7', '2019-09'] as const) {
        const validator = new Validator(schema, draft, true, {
          nullable: true
        });
        expect(validator.validate(null).valid).to.equal(true);
        expect(new Validator(schema, draft).validate(null).valid).to.equal(
          false
        );
      }
    });

    it('is passed on by StrictValidator', () => {
      expect(new StrictValidator(schema).validate(null).valid).to.equal(false);
      expect(
        new StrictValidator(schema, {}, true, { nullable: true }).validate(null)
          .valid
      ).to.equal(true);
    });
  });

  describe('dynamicRef', () => {
    const unanchored: Schema = {
      type: 'object',
      properties: { child: { $dynamicRef: '#node' } }
    };
    const anchoredInDefs: Schema = {
      ...unanchored,
      $defs: { node: { $dynamicAnchor: 'node', type: 'string' } }
    };

    it('follows the specification by default', () => {
      expect(valid(anchoredInDefs, { child: 'a' })).to.equal(true);
      expect(valid(anchoredInDefs, { child: {} })).to.equal(false);
      expect(
        valid(anchoredInDefs, { child: 'a' }, { dynamicRef: '2020-12' })
      ).to.equal(true);
      expect(() => valid(unanchored, { child: {} })).to.throw(
        'Unresolved $dynamicRef'
      );
    });

    it("goes to the root of the schema under 'ajv' when no anchor was entered", () => {
      const options: ValidatorOptions = { dynamicRef: 'ajv' };
      expect(valid(anchoredInDefs, { child: 'a' }, options)).to.equal(false);
      expect(valid(anchoredInDefs, { child: {} }, options)).to.equal(true);
      expect(valid(unanchored, { child: {} }, options)).to.equal(true);
      expect(valid(unanchored, { child: { child: 1 } }, options)).to.equal(
        false
      );
    });

    it("leaves no state behind under 'ajv'", () => {
      const options: ValidatorOptions = { dynamicRef: 'ajv' };
      const entersAnchor: Schema = {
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
      };
      expect(valid(entersAnchor, { child: { a: 1 } }, options)).to.equal(false);
      // The anchor entered above must not be known to the next validation.
      expect(valid(unanchored, { child: { a: 1 } }, options)).to.equal(true);
      // Nor may the option leak into a validator that does not set it.
      expect(valid(anchoredInDefs, { child: 'a' })).to.equal(true);
    });

    it('applies to draft 2020-12 only', () => {
      const validator = new Validator(anchoredInDefs, '2019-09', true, {
        dynamicRef: 'ajv'
      });
      expect(validator.validate({ child: 5 }).valid).to.equal(true);
    });

    it('is passed on by StrictValidator', () => {
      const validator = new StrictValidator(anchoredInDefs, {}, true, {
        dynamicRef: 'ajv'
      });
      expect(validator.validate({ child: {} }).valid).to.equal(true);
      expect(
        new StrictValidator(anchoredInDefs).validate({ child: {} }).valid
      ).to.equal(false);
    });
  });
});
