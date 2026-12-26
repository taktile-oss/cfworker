import { AjvError, ajvError } from './ajv-error.js';
import { dereference } from './dereference.js';
import { SchemaLookup } from './schema-lookup.js';
import {
  Schema,
  SchemaDraft,
  ValidationResult,
  ValidatorOptions
} from './types.js';
import { validateWithOptions } from './validate.js';

export class Validator {
  private readonly lookup: SchemaLookup;

  constructor(
    private readonly schema: Schema | boolean,
    private readonly draft: SchemaDraft = '2019-09',
    private readonly shortCircuit = true,
    private readonly options: ValidatorOptions = {}
  ) {
    this.lookup = dereference(schema);
  }

  public validate(instance: any): ValidationResult {
    return validateWithOptions(
      instance,
      this.schema,
      this.draft,
      this.lookup,
      this.shortCircuit,
      this.options
    );
  }

  /**
   * Validates a value and returns the error that Ajv 8 reports first for it:
   * `validate.errors[0]` of an `Ajv2020` instance with default options, so
   * without `allErrors`. Returns `null` for a valid value.
   *
   * The verdict is the one of {@link validate}. The error is found by reading
   * the draft 2020-12 keywords in the order of Ajv's generated code, with
   * Ajv's rules for which error it keeps. It is meant for a `Validator` with
   * the options that follow Ajv (`nullable`, `dynamicRef: 'ajv'`,
   * `formats: 'ajv'`, `multipleOf: 'ajv'`, `inheritedProperties`): where this
   * validator and Ajv disagree on the verdict of a subschema, the error can
   * differ from Ajv's.
   */
  public ajvError(instance: any): AjvError | null {
    return ajvError(
      instance,
      this.schema,
      this.draft,
      this.lookup,
      this.options
    );
  }

  public addSchema(schema: Schema, id?: string): void {
    if (id) {
      schema = { ...schema, $id: id };
    }
    dereference(schema, this.lookup);
  }
}
