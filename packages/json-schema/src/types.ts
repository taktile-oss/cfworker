export type SchemaDraft = '4' | '7' | '2019-09' | '2020-12';

export const enum OutputFormat {
  Flag = 1 << 0,
  Basic = 1 << 1,
  Detailed = 1 << 2
}

export type InstanceType =
  'array' | 'boolean' | 'integer' | 'null' | 'number' | 'object' | 'string';

export interface Schema {
  $id?: string;
  $anchor?: string;
  $recursiveAnchor?: boolean;
  $ref?: string;
  $recursiveRef?: '#';
  $dynamicRef?: string;
  $dynamicAnchor?: string;
  $schema?: string;
  $comment?: string;
  $defs?: any;
  $vocabulary?: Record<string, boolean>;

  type?: InstanceType | InstanceType[];
  const?: any;
  enum?: any[];
  required?: string[];
  not?: Schema;
  anyOf?: Schema[];
  allOf?: Schema[];
  oneOf?: Schema[];
  if?: Schema;
  then?: Schema;
  else?: Schema;

  format?: string;

  properties?: Record<string | number, Schema | boolean>;
  patternProperties?: Record<string, Schema | boolean>;
  additionalProperties?: Schema | boolean;
  unevaluatedProperties?: Schema | boolean;
  minProperties?: number;
  maxProperties?: number;
  propertyNames?: Schema;
  dependentRequired?: Record<string, string[]>;
  dependentSchemas?: Record<string, Schema>;
  dependencies?: Record<string, Schema | string[]>;

  prefixItems?: Array<Schema | boolean>;
  items?: Schema | boolean | Array<Schema | boolean>;
  additionalItems?: Schema | boolean;
  unevaluatedItems?: Schema | boolean;
  contains?: Schema | boolean;
  minContains?: number;
  maxContains?: number;
  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;

  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number | boolean;
  exclusiveMaximum?: number | boolean;
  multipleOf?: number;

  minLength?: number;
  maxLength?: number;
  pattern?: string;

  __absolute_ref__?: string;
  __absolute_recursive_ref__?: string;
  __absolute_dynamic_ref__?: string;
  __absolute_uri__?: string;
  __base_uri__?: string;

  [key: string]: any;
}

/** Options of a {@link Validator}. All are off by default. */
export interface ValidatorOptions {
  /**
   * Evaluate the `nullable` keyword of OpenAPI 3.0 as Ajv does: a schema with
   * `nullable: true` and a `type` also accepts `null`. The other keywords of
   * the schema, such as `enum` and `const`, still apply to the `null`.
   * Default `false`: `nullable` is an unknown keyword and has no effect.
   */
  nullable?: boolean;
  /**
   * How a draft 2020-12 `$dynamicRef` is resolved.
   *
   * - `'2020-12'` (default): as the specification says.
   * - `'ajv'`: as Ajv 8 does. The reference goes to the first schema with
   *   that `$dynamicAnchor` that the evaluation has entered so far. When there
   *   is none, it goes to the root of the schema being evaluated: the
   *   document root, or the target of the innermost `$ref`. A static
   *   `$anchor`, or a `$dynamicAnchor` that the evaluation has not entered,
   *   is not used, and a reference with no anchor is not an error. Like Ajv
   *   without `allErrors`, the evaluation stops at the first failing keyword
   *   of a schema, whatever `shortCircuit` says, and `if` without `then` and
   *   `else` is not evaluated: what has been entered depends on both.
   */
  dynamicRef?: '2020-12' | 'ajv';
}

export interface OutputUnit {
  keyword: string;
  keywordLocation: string;
  instanceLocation: string;
  error: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: OutputUnit[];
}
