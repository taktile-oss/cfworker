import { deepCompareStrict } from './deep-compare-strict.js';
import { dereference } from './dereference.js';
import { ajvFormatLimits, ajvFormats } from './format-ajv.js';
import { format } from './format.js';
import { decodeURIComponentTotal, encodePointer } from './pointer.js';
import { hasDynamicRef, SchemaLookup } from './schema-lookup.js';
import {
  InstanceType,
  OutputUnit,
  Schema,
  SchemaDraft,
  ValidationResult,
  ValidatorOptions
} from './types.js';
import { ucs2length } from './ucs2-length.js';

export type Evaluated = Record<string | number, boolean>;

function hasOwnProperty(instance: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(instance, key);
}

function decimalInteger(
  value: number
): [coefficient: bigint, exponent: number] {
  const coefficientAndExponent = Math.abs(value).toString().split('e');
  const coefficient = coefficientAndExponent[0]!;
  const exponent = coefficientAndExponent[1] ?? '0';
  const point = coefficient.indexOf('.');
  const fractionLength = point === -1 ? 0 : coefficient.length - point - 1;
  return [
    BigInt(coefficient.replace('.', '')),
    Number(exponent) - fractionLength
  ];
}

function isMultipleOf(instance: number, divisor: number): boolean {
  if (!Number.isFinite(instance) || !Number.isFinite(divisor) || divisor <= 0) {
    return false;
  }

  const [instanceCoefficient, instanceExponent] = decimalInteger(instance);
  const [divisorCoefficient, divisorExponent] = decimalInteger(divisor);
  const exponentDifference = instanceExponent - divisorExponent;

  if (exponentDifference >= 0) {
    return (
      (instanceCoefficient * 10n ** BigInt(exponentDifference)) %
        divisorCoefficient ===
      0n
    );
  }

  return (
    instanceCoefficient %
      (divisorCoefficient * 10n ** BigInt(-exponentDifference)) ===
    0n
  );
}

/**
 * Ajv's `multipleOf`: the quotient, computed in floating point, is an
 * integer whose decimal form has no exponent. So 0.3 is not a multiple of
 * 0.1, and no number is a multiple once the quotient reaches 1e21.
 */
function isAjvMultipleOf(instance: number, divisor: number): boolean {
  if (divisor === 0) {
    return false;
  }
  const quotient = instance / divisor;
  return quotient === parseInt(quotient as unknown as string);
}

/** Whether `nullable: true` lets a typed schema accept `null`. */
let nullableKeyword = false;

/** Whether `format` is checked with the formats of ajv-formats. */
let ajvFormatKeyword = false;

/** Whether `multipleOf` divides in floating point, as Ajv does. */
let ajvMultipleOf = false;

/** Whether an inherited property counts as present, as in Ajv. */
let inheritedProperties = false;

/**
 * Ajv's test for a present property: the value is not `undefined`, so a
 * member of `Object.prototype`, such as `constructor`, is always present.
 */
export function hasProperty(instance: object, key: string): boolean {
  return inheritedProperties
    ? (instance as Record<string, unknown>)[key] !== undefined
    : hasOwnProperty(instance, key);
}

/**
 * Whether a property that a keyword requires is missing. Ajv's generated
 * code never reports the property with the empty name as missing, unless
 * `required` is long enough to be checked in a loop.
 */
export function isMissing(instance: object, key: string, count = 0): boolean {
  return (
    !hasProperty(instance, key) &&
    !(inheritedProperties && key === '' && count < AJV_LOOP_REQUIRED)
  );
}

/**
 * Whether a number is a multiple of a divisor, as the `multipleOf` option of
 * the running validation divides.
 */
export function isMultiple(instance: number, divisor: number): boolean {
  return ajvMultipleOf
    ? isAjvMultipleOf(instance, divisor)
    : isMultipleOf(instance, divisor);
}

/** The options of the running validation that change how a keyword reads. */
export function runningOptions(): {
  nullable: boolean;
  ajvFormats: boolean;
  inheritedProperties: boolean;
} {
  return {
    nullable: nullableKeyword,
    ajvFormats: ajvFormatKeyword,
    inheritedProperties
  };
}

/** Ajv's default for its `loopRequired` option. */
const AJV_LOOP_REQUIRED = 200;

/**
 * State of Ajv's `$dynamicRef` resolution, `null` when the specification's
 * resolution is used. Ajv keeps one table of dynamic anchors for a whole
 * validation, fills it as schemas with a `$dynamicAnchor` are evaluated, and
 * never replaces or removes an entry. A `$dynamicRef` with no entry calls the
 * validation function it was compiled in, which belongs to the document root
 * or to the target of a `$ref`.
 */
let ajvDynamic: {
  anchors: Record<string, Schema>;
  root: Schema | boolean;
  /**
   * Whether the schema is evaluated for `not`, `anyOf`, `oneOf`, `if`,
   * `contains` or `propertyNames` without a `$ref` in between. There Ajv
   * records a failing `type` and goes on, where elsewhere it returns.
   */
  composite: boolean;
} | null = null;

// Keywords that make Ajv check `type` together with the keywords of that
// type, after the keywords that apply to every type.
const ajvTypeKeywords: Record<string, readonly string[]> = {
  number: [
    'maximum',
    'minimum',
    'exclusiveMaximum',
    'exclusiveMinimum',
    'multipleOf',
    'format'
  ],
  string: ['maxLength', 'minLength', 'pattern', 'format'],
  array: [
    'maxItems',
    'minItems',
    'items',
    'prefixItems',
    'contains',
    'uniqueItems',
    'unevaluatedItems'
  ],
  object: [
    'maxProperties',
    'minProperties',
    'required',
    'dependentRequired',
    'dependencies',
    'propertyNames',
    'additionalProperties',
    'properties',
    'patternProperties',
    'dependentSchemas',
    'unevaluatedProperties'
  ]
};

/**
 * Whether Ajv evaluates the keywords of a schema for this instance. When
 * `type` fails, it stops before them, unless `type` names one type and the
 * schema has a keyword for that type: then it reports the type after the
 * keywords that apply to every type.
 */
function ajvEntersSchema(
  schema: Schema,
  instanceType: string,
  instance: any
): boolean {
  const type = schema.type;
  if (type === undefined) {
    return true;
  }
  const types = Array.isArray(type) ? type : [type];
  const nullable = nullableKeyword && schema['nullable'] === true;
  if (
    types.includes(instanceType as InstanceType) ||
    (instanceType === 'number' &&
      types.includes('integer') &&
      instance % 1 === 0) ||
    (instanceType === 'null' && nullable)
  ) {
    return true;
  }
  if (types.length !== 1 || nullable) {
    return false;
  }
  const group = types[0] === 'integer' ? 'number' : types[0]!;
  const keywords = ajvTypeKeywords[group];
  return (
    keywords !== undefined && keywords.some(key => schema[key] !== undefined)
  );
}

/**
 * Resolves a reference with a JSON pointer to a place that `dereference` did
 * not register, because no keyword gives a schema there: an item of `enum`,
 * the value of `const` or of an unknown keyword. A value that is not a schema,
 * such as an array or a number, validates everything.
 */
export function resolveByPointer(
  uri: string,
  lookup: Record<string, Schema | boolean>
): Schema | boolean | undefined {
  const hashIndex = uri.indexOf('#');
  const base = hashIndex === -1 ? uri : uri.slice(0, hashIndex);
  const pointer = hashIndex === -1 ? '' : uri.slice(hashIndex + 1);
  const resource = lookup[base];
  if (typeof resource !== 'object' || !pointer.startsWith('/')) {
    return undefined;
  }
  // `#/` names the property with an empty name. Without one it is read as
  // `#`, as Ajv reads it.
  if (pointer === '/' && !Object.hasOwn(resource, '')) {
    return resource;
  }
  let target: unknown = resource;
  for (const part of pointer.slice(1).split('/')) {
    const key = (decodeURIComponentTotal(part) ?? part)
      .replace(/~1/g, '/')
      .replace(/~0/g, '~');
    if (
      typeof target !== 'object' ||
      target === null ||
      !Object.hasOwn(target, key)
    ) {
      return undefined;
    }
    target = (target as Record<string, unknown>)[key];
  }
  let schema: Schema | boolean = true;
  if (typeof target === 'boolean') {
    schema = target;
  } else if (
    typeof target === 'object' &&
    target !== null &&
    !Array.isArray(target)
  ) {
    schema = target as Schema;
    try {
      dereference(schema, lookup, new URL(base), pointer);
    } catch {
      return undefined;
    }
  }
  lookup[uri] = schema;
  return schema;
}

/**
 * Runs a function with the options of a `Validator` in force, and restores
 * the options of the validation that was running before.
 */
export function runWithOptions<T>(
  schema: Schema | boolean,
  draft: SchemaDraft,
  options: ValidatorOptions,
  run: () => T
): T {
  const previousNullable = nullableKeyword;
  const previousDynamic = ajvDynamic;
  const previousFormat = ajvFormatKeyword;
  const previousMultipleOf = ajvMultipleOf;
  const previousInherited = inheritedProperties;
  nullableKeyword = options.nullable === true;
  ajvFormatKeyword = options.formats === 'ajv';
  ajvMultipleOf = options.multipleOf === 'ajv';
  inheritedProperties = options.inheritedProperties === true;
  ajvDynamic =
    options.dynamicRef === 'ajv' && draft === '2020-12'
      ? { anchors: Object.create(null), root: schema, composite: false }
      : null;
  try {
    return run();
  } finally {
    nullableKeyword = previousNullable;
    ajvDynamic = previousDynamic;
    ajvFormatKeyword = previousFormat;
    ajvMultipleOf = previousMultipleOf;
    inheritedProperties = previousInherited;
  }
}

/**
 * Like {@link validate}, with the options of a `Validator`. Options are read
 * for the draft they belong to and ignored for the others.
 */
export function validateWithOptions(
  instance: any,
  schema: Schema | boolean,
  draft: SchemaDraft,
  lookup: SchemaLookup,
  shortCircuit: boolean,
  options: ValidatorOptions
): ValidationResult {
  // Ajv's resolution depends on where the evaluation stops, so every
  // keyword stops at its first error.
  return runWithOptions(schema, draft, options, () =>
    validate(
      instance,
      schema,
      draft,
      lookup,
      shortCircuit || ajvDynamic !== null,
      null,
      '#',
      '#',
      undefined,
      draft === '2020-12' && lookup[hasDynamicRef] ? [] : null
    )
  );
}

const validateComposite: typeof validate = (...args) => {
  const scope = ajvDynamic;
  if (scope === null || scope.composite) {
    return validate(...args);
  }
  scope.composite = true;
  try {
    return validate(...args);
  } finally {
    scope.composite = false;
  }
};

export function validate(
  instance: any,
  schema: Schema | boolean,
  draft: SchemaDraft = '2019-09',
  lookup: Record<string, Schema | boolean> = dereference(schema),
  shortCircuit = true,
  recursiveAnchor: Schema | null = null,
  instanceLocation = '#',
  schemaLocation = '#',
  evaluated: Evaluated = Object.create(null),
  dynamicScope: string[] | null = draft === '2020-12' ? [] : null
): ValidationResult {
  // Track the schema resources on this validation path, outermost first.
  // `validateSchema` returns early in Ajv mode, so the entry is removed here.
  let enteredResource = false;
  if (
    dynamicScope !== null &&
    typeof schema === 'object' &&
    schema !== null &&
    schema.__absolute_uri__ !== undefined
  ) {
    const uri = schema.__absolute_uri__;
    const hash = uri.indexOf('#');
    const resource = hash === -1 ? uri : uri.slice(0, hash);
    if (dynamicScope[dynamicScope.length - 1] !== resource) {
      dynamicScope.push(resource);
      enteredResource = true;
    }
  }
  const result = validateSchema(
    instance,
    schema,
    draft,
    lookup,
    shortCircuit,
    recursiveAnchor,
    instanceLocation,
    schemaLocation,
    evaluated,
    dynamicScope
  );
  if (enteredResource) {
    dynamicScope!.pop();
  }
  return result;
}

function validateSchema(
  instance: any,
  schema: Schema | boolean,
  draft: SchemaDraft,
  lookup: Record<string, Schema | boolean>,
  shortCircuit: boolean,
  recursiveAnchor: Schema | null,
  instanceLocation: string,
  schemaLocation: string,
  evaluated: Evaluated,
  dynamicScope: string[] | null
): ValidationResult {
  if (schema === true) {
    return { valid: true, errors: [] };
  }

  if (schema === false) {
    return {
      valid: false,
      errors: [
        {
          instanceLocation,
          keyword: 'false',
          keywordLocation: instanceLocation,
          error: 'False boolean schema.'
        }
      ]
    };
  }

  const rawInstanceType = typeof instance;
  let instanceType: Exclude<InstanceType, 'integer'>;
  switch (rawInstanceType) {
    case 'boolean':
    case 'number':
    case 'string':
      instanceType = rawInstanceType;
      break;
    case 'object':
      if (instance === null) {
        instanceType = 'null';
      } else if (Array.isArray(instance)) {
        instanceType = 'array';
      } else {
        instanceType = 'object';
      }
      break;
    default:
      // undefined, bigint, function, symbol
      throw new Error(
        `Instances of "${rawInstanceType}" type are not supported.`
      );
  }

  const {
    $ref,
    $recursiveRef,
    $recursiveAnchor,
    $dynamicRef,
    type: $type,
    const: $const,
    enum: $enum,
    required: $required,
    not: $not,
    anyOf: $anyOf,
    allOf: $allOf,
    oneOf: $oneOf,
    if: $if,
    then: $then,
    else: $else,

    format: $format,

    properties: $properties,
    patternProperties: $patternProperties,
    additionalProperties: $additionalProperties,
    unevaluatedProperties: $unevaluatedProperties,
    minProperties: $minProperties,
    maxProperties: $maxProperties,
    propertyNames: $propertyNames,
    dependentRequired: $dependentRequired,
    dependentSchemas: $dependentSchemas,
    dependencies: $dependencies,

    prefixItems: $prefixItems,
    items: $items,
    additionalItems: $additionalItems,
    unevaluatedItems: $unevaluatedItems,
    contains: $contains,
    minContains: $minContains,
    maxContains: $maxContains,
    minItems: $minItems,
    maxItems: $maxItems,
    uniqueItems: $uniqueItems,

    minimum: $minimum,
    maximum: $maximum,
    exclusiveMinimum: $exclusiveMinimum,
    exclusiveMaximum: $exclusiveMaximum,
    multipleOf: $multipleOf,

    minLength: $minLength,
    maxLength: $maxLength,
    pattern: $pattern,

    __absolute_ref__,
    __absolute_recursive_ref__,
    __absolute_dynamic_ref__
  } = schema;

  const errors: OutputUnit[] = [];

  if ($recursiveAnchor === true && recursiveAnchor === null) {
    recursiveAnchor = schema;
  }

  if ($recursiveRef === '#' && ajvDynamic === null) {
    const refSchema =
      recursiveAnchor === null
        ? (lookup[__absolute_recursive_ref__!] as Schema)
        : recursiveAnchor;
    const keywordLocation = `${schemaLocation}/$recursiveRef`;
    const result = validate(
      instance,
      recursiveAnchor === null ? schema : recursiveAnchor,
      draft,
      lookup,
      shortCircuit,
      refSchema,
      instanceLocation,
      keywordLocation,
      evaluated,
      dynamicScope
    );
    if (!result.valid) {
      errors.push(
        {
          instanceLocation,
          keyword: '$recursiveRef',
          keywordLocation,
          error: 'A subschema had errors.'
        },
        ...result.errors
      );
    }
  }

  // Ajv stops at the first failing keyword. The order matters to its
  // $dynamicRef: a schema that is not reached does not record its
  // $dynamicAnchor, and does not follow its references.
  const failFast = ajvDynamic !== null;
  if (ajvDynamic !== null) {
    if (
      !ajvDynamic.composite &&
      !ajvEntersSchema(schema, instanceType, instance)
    ) {
      return {
        valid: false,
        errors: [
          {
            instanceLocation,
            keyword: 'type',
            keywordLocation: `${schemaLocation}/type`,
            error: `Instance type "${instanceType}" is invalid. Expected "${
              Array.isArray($type) ? $type.join('", "') : $type
            }".`
          }
        ]
      };
    }
    if (
      typeof schema.$dynamicAnchor === 'string' &&
      ajvDynamic.anchors[schema.$dynamicAnchor] === undefined
    ) {
      ajvDynamic.anchors[schema.$dynamicAnchor] = schema;
    }
  }

  if (ajvDynamic !== null) {
    // Ajv calls a validation function here: the one of the anchor, or the
    // one this schema is part of. It reads `$recursiveRef` the same way.
    const scope = ajvDynamic;
    for (const keyword of ['$dynamicRef', '$recursiveRef'] as const) {
      const reference = schema[keyword];
      if (
        typeof reference !== 'string' ||
        reference[0] !== '#' ||
        errors.length > 0
      ) {
        continue;
      }
      const previousRoot = scope.root;
      const previousComposite = scope.composite;
      const anchored = scope.anchors[reference.slice(1)];
      if (anchored !== undefined) {
        scope.root = anchored;
      }
      scope.composite = false;
      const keywordLocation = `${schemaLocation}/${keyword}`;
      let result: ValidationResult;
      try {
        result = validate(
          instance,
          scope.root,
          draft,
          lookup,
          shortCircuit,
          recursiveAnchor,
          instanceLocation,
          keywordLocation,
          evaluated,
          dynamicScope
        );
      } finally {
        scope.root = previousRoot;
        scope.composite = previousComposite;
      }
      if (!result.valid) {
        errors.push(
          {
            instanceLocation,
            keyword,
            keywordLocation,
            error: 'A subschema had errors.'
          },
          ...result.errors
        );
      }
    }
  }

  const subEvaluateds: Evaluated[] = [];

  if (
    dynamicScope !== null &&
    $dynamicRef !== undefined &&
    (ajvDynamic === null || $dynamicRef[0] !== '#')
  ) {
    const uri = __absolute_dynamic_ref__ || $dynamicRef;
    let refSchema = lookup[uri];
    if (refSchema === undefined) {
      let message = `Unresolved $dynamicRef "${$dynamicRef}".`;
      if (
        __absolute_dynamic_ref__ &&
        __absolute_dynamic_ref__ !== $dynamicRef
      ) {
        message += `  Absolute URI "${__absolute_dynamic_ref__}".`;
      }
      message += `\nKnown schemas:\n- ${Object.keys(lookup).join('\n- ')}`;
      throw new Error(message);
    }
    // When the reference first resolves to a $dynamicAnchor, the outermost
    // schema resource in the dynamic scope that declares the same
    // $dynamicAnchor replaces it. Otherwise it behaves like $ref.
    const hashIndex = uri.indexOf('#');
    const anchor = hashIndex === -1 ? '' : uri.slice(hashIndex + 1);
    if (
      anchor !== '' &&
      typeof refSchema === 'object' &&
      refSchema.$dynamicAnchor === anchor
    ) {
      for (const resource of dynamicScope) {
        const candidate = lookup[`${resource}#${anchor}`];
        if (
          typeof candidate === 'object' &&
          candidate !== null &&
          candidate.$dynamicAnchor === anchor
        ) {
          refSchema = candidate;
          break;
        }
      }
    }
    const keywordLocation = `${schemaLocation}/$dynamicRef`;
    // A sibling $ref must evaluate its own unevaluatedProperties/items
    // before we merge the successful $dynamicRef annotations into the parent.
    const subEvaluated: Evaluated =
      $ref === undefined ? evaluated : Object.create(null);
    const result = validate(
      instance,
      refSchema,
      draft,
      lookup,
      shortCircuit,
      recursiveAnchor,
      instanceLocation,
      keywordLocation,
      subEvaluated,
      dynamicScope
    );
    if (result.valid) {
      if (subEvaluated !== evaluated) subEvaluateds.push(subEvaluated);
    } else {
      errors.push(
        {
          instanceLocation,
          keyword: '$dynamicRef',
          keywordLocation,
          error: 'A subschema had errors.'
        },
        ...result.errors
      );
    }
  }

  if (failFast && errors.length > 0) {
    return { valid: false, errors };
  }

  if ($ref !== undefined) {
    const uri = __absolute_ref__ || $ref;
    const refSchema = lookup[uri] ?? resolveByPointer(uri, lookup);
    if (refSchema === undefined) {
      let message = `Unresolved $ref "${$ref}".`;
      if (__absolute_ref__ && __absolute_ref__ !== $ref) {
        message += `  Absolute URI "${__absolute_ref__}".`;
      }
      message += `\nKnown schemas:\n- ${Object.keys(lookup).join('\n- ')}`;
      throw new Error(message);
    }
    const keywordLocation = `${schemaLocation}/$ref`;
    // Ajv compiles the target of a $ref as a validation function of its own.
    const scope = ajvDynamic;
    const previousRoot = scope === null ? undefined : scope.root;
    const previousComposite = scope !== null && scope.composite;
    if (scope !== null && typeof refSchema === 'object') {
      scope.root = refSchema;
      scope.composite = false;
    }
    let result: ValidationResult;
    try {
      result = validate(
        instance,
        refSchema,
        draft,
        lookup,
        shortCircuit,
        recursiveAnchor,
        instanceLocation,
        keywordLocation,
        evaluated,
        dynamicScope
      );
    } finally {
      if (scope !== null) {
        scope.root = previousRoot!;
        scope.composite = previousComposite;
      }
    }
    if (!result.valid) {
      errors.push(
        {
          instanceLocation,
          keyword: '$ref',
          keywordLocation,
          error: 'A subschema had errors.'
        },
        ...result.errors
      );
    }
    if (draft === '4' || draft === '7') {
      return { valid: errors.length === 0, errors };
    }
  }

  if (failFast && errors.length > 0) {
    return { valid: false, errors };
  }

  const nullAllowed =
    nullableKeyword &&
    instanceType === 'null' &&
    $type !== undefined &&
    schema['nullable'] === true;

  if (Array.isArray($type)) {
    let length = $type.length;
    let valid = false;
    for (let i = 0; i < length; i++) {
      if (
        instanceType === $type[i] ||
        ($type[i] === 'integer' &&
          instanceType === 'number' &&
          instance % 1 === 0 &&
          instance === instance)
      ) {
        valid = true;
        break;
      }
    }
    if (!valid && !nullAllowed) {
      errors.push({
        instanceLocation,
        keyword: 'type',
        keywordLocation: `${schemaLocation}/type`,
        error: `Instance type "${instanceType}" is invalid. Expected "${$type.join(
          '", "'
        )}".`
      });
    }
  } else if (nullAllowed) {
    // `nullable: true` adds "null" to the types.
  } else if ($type === 'integer') {
    if (instanceType !== 'number' || instance % 1 || instance !== instance) {
      errors.push({
        instanceLocation,
        keyword: 'type',
        keywordLocation: `${schemaLocation}/type`,
        error: `Instance type "${instanceType}" is invalid. Expected "${$type}".`
      });
    }
  } else if ($type !== undefined && instanceType !== $type) {
    errors.push({
      instanceLocation,
      keyword: 'type',
      keywordLocation: `${schemaLocation}/type`,
      error: `Instance type "${instanceType}" is invalid. Expected "${$type}".`
    });
  }

  // A type error that Ajv reports after the keywords for every type.
  const typeErrors = errors.length;

  if ($const !== undefined) {
    if (instanceType === 'object' || instanceType === 'array') {
      if (!deepCompareStrict(instance, $const)) {
        errors.push({
          instanceLocation,
          keyword: 'const',
          keywordLocation: `${schemaLocation}/const`,
          error: `Instance does not match ${JSON.stringify($const)}.`
        });
      }
    } else if (instance !== $const) {
      errors.push({
        instanceLocation,
        keyword: 'const',
        keywordLocation: `${schemaLocation}/const`,
        error: `Instance does not match ${JSON.stringify($const)}.`
      });
    }
  }

  if ($enum !== undefined) {
    if (instanceType === 'object' || instanceType === 'array') {
      if (!$enum.some(value => deepCompareStrict(instance, value))) {
        errors.push({
          instanceLocation,
          keyword: 'enum',
          keywordLocation: `${schemaLocation}/enum`,
          error: `Instance does not match any of ${JSON.stringify($enum)}.`
        });
      }
    } else if (!$enum.some(value => instance === value)) {
      errors.push({
        instanceLocation,
        keyword: 'enum',
        keywordLocation: `${schemaLocation}/enum`,
        error: `Instance does not match any of ${JSON.stringify($enum)}.`
      });
    }
  }

  if (failFast && errors.length > typeErrors) {
    return { valid: false, errors };
  }

  if ($not !== undefined) {
    const keywordLocation = `${schemaLocation}/not`;
    const result = validateComposite(
      instance,
      $not,
      draft,
      lookup,
      shortCircuit,
      recursiveAnchor,
      instanceLocation,
      keywordLocation,
      undefined,
      dynamicScope
    );
    if (result.valid) {
      errors.push({
        instanceLocation,
        keyword: 'not',
        keywordLocation,
        error: 'Instance matched "not" schema.'
      });
    }
  }

  if (failFast && errors.length > typeErrors) {
    return { valid: false, errors };
  }

  if ($anyOf !== undefined) {
    const keywordLocation = `${schemaLocation}/anyOf`;
    const errorsLength = errors.length;
    let anyValid = false;
    for (const [i, subSchema] of $anyOf.entries()) {
      const subEvaluated: Evaluated = Object.create(null);
      const result = validateComposite(
        instance,
        subSchema,
        draft,
        lookup,
        shortCircuit,
        $recursiveAnchor === true ? recursiveAnchor : null,
        instanceLocation,
        `${keywordLocation}/${i}`,
        subEvaluated,
        dynamicScope
      );
      errors.push(...result.errors);
      anyValid = anyValid || result.valid;
      if (result.valid) {
        subEvaluateds.push(subEvaluated);
      }
    }
    if (anyValid) {
      errors.length = errorsLength;
    } else {
      errors.splice(errorsLength, 0, {
        instanceLocation,
        keyword: 'anyOf',
        keywordLocation,
        error: 'Instance does not match any subschemas.'
      });
    }
  }

  if (failFast && errors.length > typeErrors) {
    return { valid: false, errors };
  }

  if ($allOf !== undefined) {
    const keywordLocation = `${schemaLocation}/allOf`;
    const errorsLength = errors.length;
    let allValid = true;
    for (const [i, subSchema] of $allOf.entries()) {
      const subEvaluated: Evaluated = Object.create(null);
      const result = validate(
        instance,
        subSchema,
        draft,
        lookup,
        shortCircuit,
        $recursiveAnchor === true ? recursiveAnchor : null,
        instanceLocation,
        `${keywordLocation}/${i}`,
        subEvaluated,
        dynamicScope
      );
      errors.push(...result.errors);
      allValid = allValid && result.valid;
      if (result.valid) {
        subEvaluateds.push(subEvaluated);
      } else if (failFast) {
        break;
      }
    }
    if (allValid) {
      errors.length = errorsLength;
    } else {
      errors.splice(errorsLength, 0, {
        instanceLocation,
        keyword: 'allOf',
        keywordLocation,
        error: `Instance does not match every subschema.`
      });
    }
  }

  if (failFast && errors.length > typeErrors) {
    return { valid: false, errors };
  }

  if ($oneOf !== undefined) {
    const keywordLocation = `${schemaLocation}/oneOf`;
    const errorsLength = errors.length;
    let oneOfMatches = 0;
    const matches = $oneOf.filter((subSchema, i) => {
      // Ajv does not evaluate the subschemas after a second match.
      if (failFast && oneOfMatches > 1) {
        return false;
      }
      const subEvaluated: Evaluated = Object.create(null);
      const result = validateComposite(
        instance,
        subSchema,
        draft,
        lookup,
        shortCircuit,
        $recursiveAnchor === true ? recursiveAnchor : null,
        instanceLocation,
        `${keywordLocation}/${i}`,
        subEvaluated,
        dynamicScope
      );
      errors.push(...result.errors);
      if (result.valid) {
        subEvaluateds.push(subEvaluated);
        oneOfMatches++;
      }
      return result.valid;
    }).length;
    if (matches === 1) {
      errors.length = errorsLength;
    } else {
      errors.splice(errorsLength, 0, {
        instanceLocation,
        keyword: 'oneOf',
        keywordLocation,
        error: `Instance does not match exactly one subschema (${matches} matches).`
      });
    }
  }

  if (failFast && errors.length > typeErrors) {
    return { valid: false, errors };
  }

  if (instanceType === 'object' || instanceType === 'array') {
    Object.assign(evaluated, ...subEvaluateds);
  }

  // Ajv ignores `if` without `then` and `else`.
  if (
    $if !== undefined &&
    !(failFast && $then === undefined && $else === undefined)
  ) {
    const keywordLocation = `${schemaLocation}/if`;
    const ifEvaluated: Evaluated = Object.create(null);
    const conditionResult = validateComposite(
      instance,
      $if,
      draft,
      lookup,
      shortCircuit,
      recursiveAnchor,
      instanceLocation,
      keywordLocation,
      ifEvaluated,
      dynamicScope
    ).valid;
    if (conditionResult) {
      Object.assign(evaluated, ifEvaluated);
      if ($then !== undefined) {
        const thenEvaluated: Evaluated = Object.create(null);
        const thenResult = validate(
          instance,
          $then,
          draft,
          lookup,
          shortCircuit,
          recursiveAnchor,
          instanceLocation,
          `${schemaLocation}/then`,
          thenEvaluated,
          dynamicScope
        );
        if (thenResult.valid) {
          Object.assign(evaluated, thenEvaluated);
        } else {
          errors.push(
            {
              instanceLocation,
              keyword: 'if',
              keywordLocation,
              error: `Instance does not match "then" schema.`
            },
            ...thenResult.errors
          );
        }
      }
    } else if ($else !== undefined) {
      const elseEvaluated: Evaluated = Object.create(null);
      const elseResult = validate(
        instance,
        $else,
        draft,
        lookup,
        shortCircuit,
        recursiveAnchor,
        instanceLocation,
        `${schemaLocation}/else`,
        elseEvaluated,
        dynamicScope
      );
      if (elseResult.valid) {
        Object.assign(evaluated, elseEvaluated);
      } else {
        errors.push(
          {
            instanceLocation,
            keyword: 'if',
            keywordLocation,
            error: `Instance does not match "else" schema.`
          },
          ...elseResult.errors
        );
      }
    }
  }

  if (failFast && errors.length > 0) {
    return { valid: false, errors };
  }

  if (instanceType === 'object') {
    if ($required !== undefined) {
      for (const key of $required) {
        if (isMissing(instance, key, $required.length)) {
          errors.push({
            instanceLocation,
            keyword: 'required',
            keywordLocation: `${schemaLocation}/required`,
            error: `Instance does not have required property "${key}".`
          });
        }
      }
    }

    const keys = Object.keys(instance);

    if ($minProperties !== undefined && keys.length < $minProperties) {
      errors.push({
        instanceLocation,
        keyword: 'minProperties',
        keywordLocation: `${schemaLocation}/minProperties`,
        error: `Instance does not have at least ${$minProperties} properties.`
      });
    }

    if ($maxProperties !== undefined && keys.length > $maxProperties) {
      errors.push({
        instanceLocation,
        keyword: 'maxProperties',
        keywordLocation: `${schemaLocation}/maxProperties`,
        error: `Instance does not have at least ${$maxProperties} properties.`
      });
    }

    if ($propertyNames !== undefined) {
      const keywordLocation = `${schemaLocation}/propertyNames`;
      for (const key in instance) {
        const subInstancePointer = `${instanceLocation}/${encodePointer(key)}`;
        const result = validateComposite(
          key,
          $propertyNames,
          draft,
          lookup,
          shortCircuit,
          recursiveAnchor,
          subInstancePointer,
          keywordLocation,
          undefined,
          dynamicScope
        );
        if (!result.valid) {
          errors.push(
            {
              instanceLocation,
              keyword: 'propertyNames',
              keywordLocation,
              error: `Property name "${key}" does not match schema.`
            },
            ...result.errors
          );
        }
      }
    }

    if ($dependentRequired !== undefined) {
      const keywordLocation = `${schemaLocation}/dependantRequired`;
      for (const key in $dependentRequired) {
        if (hasProperty(instance, key)) {
          const required = $dependentRequired[key] as string[];
          for (const dependantKey of required) {
            if (isMissing(instance, dependantKey)) {
              errors.push({
                instanceLocation,
                keyword: 'dependentRequired',
                keywordLocation,
                error: `Instance has "${key}" but does not have "${dependantKey}".`
              });
            }
          }
        }
      }
    }

    if ($dependentSchemas !== undefined) {
      for (const [key, dependentSchema] of Object.entries($dependentSchemas)) {
        const keywordLocation = `${schemaLocation}/dependentSchemas`;
        if (hasProperty(instance, key)) {
          const dependentEvaluated: Evaluated = Object.create(null);
          const result = validate(
            instance,
            dependentSchema,
            draft,
            lookup,
            shortCircuit,
            recursiveAnchor,
            instanceLocation,
            `${keywordLocation}/${encodePointer(key)}`,
            dependentEvaluated,
            dynamicScope
          );
          if (result.valid) {
            Object.assign(evaluated, dependentEvaluated);
          } else {
            errors.push(
              {
                instanceLocation,
                keyword: 'dependentSchemas',
                keywordLocation,
                error: `Instance has "${key}" but does not match dependant schema.`
              },
              ...result.errors
            );
          }
        }
      }
    }

    if ($dependencies !== undefined) {
      const keywordLocation = `${schemaLocation}/dependencies`;
      for (const key in $dependencies) {
        // Ajv leaves this key out of `dependencies`.
        if (inheritedProperties && key === '__proto__') {
          continue;
        }
        if (hasProperty(instance, key)) {
          const propsOrSchema = $dependencies[key] as Schema | string[];
          if (Array.isArray(propsOrSchema)) {
            for (const dependantKey of propsOrSchema) {
              if (isMissing(instance, dependantKey)) {
                errors.push({
                  instanceLocation,
                  keyword: 'dependencies',
                  keywordLocation,
                  error: `Instance has "${key}" but does not have "${dependantKey}".`
                });
              }
            }
          } else {
            const result = validate(
              instance,
              propsOrSchema,
              draft,
              lookup,
              shortCircuit,
              recursiveAnchor,
              instanceLocation,
              `${keywordLocation}/${encodePointer(key)}`,
              undefined,
              dynamicScope
            );
            if (!result.valid) {
              errors.push(
                {
                  instanceLocation,
                  keyword: 'dependencies',
                  keywordLocation,
                  error: `Instance has "${key}" but does not match dependant schema.`
                },
                ...result.errors
              );
            }
          }
        }
      }
    }

    const thisEvaluated = Object.create(null);

    let stop = false;

    if ($properties !== undefined) {
      const keywordLocation = `${schemaLocation}/properties`;
      for (const [key, propertySchema] of Object.entries($properties)) {
        if (!hasOwnProperty(instance, key)) {
          continue;
        }
        const subInstancePointer = `${instanceLocation}/${encodePointer(key)}`;
        const result = validate(
          instance[key],
          propertySchema,
          draft,
          lookup,
          shortCircuit,
          recursiveAnchor,
          subInstancePointer,
          `${keywordLocation}/${encodePointer(key)}`,
          undefined,
          dynamicScope
        );
        // Covered by "properties" whether or not it is valid, so "additionalProperties"
        // must not apply to it. Only a valid result is an annotation for "unevaluatedProperties".
        thisEvaluated[key] = true;
        if (result.valid) {
          evaluated[key] = true;
        } else {
          stop = shortCircuit;
          errors.push(
            {
              instanceLocation,
              keyword: 'properties',
              keywordLocation,
              error: `Property "${key}" does not match schema.`
            },
            ...result.errors
          );
          if (stop) break;
        }
      }
    }

    if (!stop && $patternProperties !== undefined) {
      const keywordLocation = `${schemaLocation}/patternProperties`;
      for (const [pattern, subSchema] of Object.entries($patternProperties)) {
        const regex = new RegExp(pattern, 'u');
        for (const key in instance) {
          if (!regex.test(key)) {
            continue;
          }
          const subInstancePointer = `${instanceLocation}/${encodePointer(
            key
          )}`;
          const result = validate(
            instance[key],
            subSchema,
            draft,
            lookup,
            shortCircuit,
            recursiveAnchor,
            subInstancePointer,
            `${keywordLocation}/${encodePointer(pattern)}`,
            undefined,
            dynamicScope
          );
          // Covered by "patternProperties" whether or not it is valid; see "properties" above.
          thisEvaluated[key] = true;
          if (result.valid) {
            evaluated[key] = true;
          } else {
            stop = shortCircuit;
            errors.push(
              {
                instanceLocation,
                keyword: 'patternProperties',
                keywordLocation,
                error: `Property "${key}" matches pattern "${pattern}" but does not match associated schema.`
              },
              ...result.errors
            );
          }
        }
      }
    }

    if (!stop && $additionalProperties !== undefined) {
      const keywordLocation = `${schemaLocation}/additionalProperties`;
      for (const key in instance) {
        if (thisEvaluated[key]) {
          continue;
        }
        const subInstancePointer = `${instanceLocation}/${encodePointer(key)}`;
        const result = validate(
          instance[key],
          $additionalProperties,
          draft,
          lookup,
          shortCircuit,
          recursiveAnchor,
          subInstancePointer,
          keywordLocation,
          undefined,
          dynamicScope
        );
        if (result.valid) {
          evaluated[key] = true;
        } else {
          stop = shortCircuit;
          errors.push(
            {
              instanceLocation,
              keyword: 'additionalProperties',
              keywordLocation,
              error: `Property "${key}" does not match additional properties schema.`
            },
            ...result.errors
          );
        }
      }
    } else if (!stop && $unevaluatedProperties !== undefined) {
      const keywordLocation = `${schemaLocation}/unevaluatedProperties`;
      for (const key in instance) {
        if (!evaluated[key]) {
          const subInstancePointer = `${instanceLocation}/${encodePointer(
            key
          )}`;
          const result = validate(
            instance[key],
            $unevaluatedProperties,
            draft,
            lookup,
            shortCircuit,
            recursiveAnchor,
            subInstancePointer,
            keywordLocation,
            undefined,
            dynamicScope
          );
          if (result.valid) {
            evaluated[key] = true;
          } else {
            errors.push(
              {
                instanceLocation,
                keyword: 'unevaluatedProperties',
                keywordLocation,
                error: `Property "${key}" does not match unevaluated properties schema.`
              },
              ...result.errors
            );
          }
        }
      }
    }
  } else if (instanceType === 'array') {
    if ($maxItems !== undefined && instance.length > $maxItems) {
      errors.push({
        instanceLocation,
        keyword: 'maxItems',
        keywordLocation: `${schemaLocation}/maxItems`,
        error: `Array has too many items (${instance.length} > ${$maxItems}).`
      });
    }

    if ($minItems !== undefined && instance.length < $minItems) {
      errors.push({
        instanceLocation,
        keyword: 'minItems',
        keywordLocation: `${schemaLocation}/minItems`,
        error: `Array has too few items (${instance.length} < ${$minItems}).`
      });
    }

    const length: number = instance.length;
    let i = 0;
    let stop = false;

    if ($prefixItems !== undefined) {
      const keywordLocation = `${schemaLocation}/prefixItems`;
      const length2 = Math.min($prefixItems.length, length);
      for (; i < length2; i++) {
        const result = validate(
          instance[i],
          $prefixItems[i]!,
          draft,
          lookup,
          shortCircuit,
          recursiveAnchor,
          `${instanceLocation}/${i}`,
          `${keywordLocation}/${i}`,
          undefined,
          dynamicScope
        );
        evaluated[i] = true;
        if (!result.valid) {
          stop = shortCircuit;
          errors.push(
            {
              instanceLocation,
              keyword: 'prefixItems',
              keywordLocation,
              error: `Items did not match schema.`
            },
            ...result.errors
          );
          if (stop) break;
        }
      }
    }

    if ($items !== undefined) {
      const keywordLocation = `${schemaLocation}/items`;
      if (Array.isArray($items)) {
        const length2 = Math.min($items.length, length);
        for (; i < length2; i++) {
          const result = validate(
            instance[i],
            $items[i]!,
            draft,
            lookup,
            shortCircuit,
            recursiveAnchor,
            `${instanceLocation}/${i}`,
            `${keywordLocation}/${i}`,
            undefined,
            dynamicScope
          );
          evaluated[i] = true;
          if (!result.valid) {
            stop = shortCircuit;
            errors.push(
              {
                instanceLocation,
                keyword: 'items',
                keywordLocation,
                error: `Items did not match schema.`
              },
              ...result.errors
            );
            if (stop) break;
          }
        }
      } else {
        for (; i < length; i++) {
          const result = validate(
            instance[i],
            $items,
            draft,
            lookup,
            shortCircuit,
            recursiveAnchor,
            `${instanceLocation}/${i}`,
            keywordLocation,
            undefined,
            dynamicScope
          );
          evaluated[i] = true;
          if (!result.valid) {
            stop = shortCircuit;
            errors.push(
              {
                instanceLocation,
                keyword: 'items',
                keywordLocation,
                error: `Items did not match schema.`
              },
              ...result.errors
            );
            if (stop) break;
          }
        }
      }

      if (!stop && $additionalItems !== undefined) {
        const keywordLocation = `${schemaLocation}/additionalItems`;
        for (; i < length; i++) {
          const result = validate(
            instance[i],
            $additionalItems,
            draft,
            lookup,
            shortCircuit,
            recursiveAnchor,
            `${instanceLocation}/${i}`,
            keywordLocation,
            undefined,
            dynamicScope
          );
          evaluated[i] = true;
          if (!result.valid) {
            stop = shortCircuit;
            errors.push(
              {
                instanceLocation,
                keyword: 'additionalItems',
                keywordLocation,
                error: `Items did not match additional items schema.`
              },
              ...result.errors
            );
          }
        }
      }
    }

    if ($contains !== undefined) {
      if (length === 0 && $minContains === undefined) {
        errors.push({
          instanceLocation,
          keyword: 'contains',
          keywordLocation: `${schemaLocation}/contains`,
          error: `Array is empty. It must contain at least one item matching the schema.`
        });
      } else if ($minContains !== undefined && length < $minContains) {
        errors.push({
          instanceLocation,
          keyword: 'minContains',
          keywordLocation: `${schemaLocation}/minContains`,
          error: `Array has less items (${length}) than minContains (${$minContains}).`
        });
      } else {
        const keywordLocation = `${schemaLocation}/contains`;
        const errorsLength = errors.length;
        let contained = 0;
        for (let j = 0; j < length; j++) {
          const result = validateComposite(
            instance[j],
            $contains,
            draft,
            lookup,
            shortCircuit,
            recursiveAnchor,
            `${instanceLocation}/${j}`,
            keywordLocation,
            undefined,
            dynamicScope
          );
          if (result.valid) {
            evaluated[j] = true;
            contained++;
          } else {
            errors.push(...result.errors);
          }
        }

        if (contained >= ($minContains || 0)) {
          errors.length = errorsLength;
        }

        if ($minContains === undefined && contained === 0) {
          errors.splice(errorsLength, 0, {
            instanceLocation,
            keyword: 'contains',
            keywordLocation,
            error: `Array does not contain item matching schema.`
          });
        } else if ($minContains !== undefined && contained < $minContains) {
          errors.push({
            instanceLocation,
            keyword: 'minContains',
            keywordLocation: `${schemaLocation}/minContains`,
            error: `Array must contain at least ${$minContains} items matching schema. Only ${contained} items were found.`
          });
        } else if ($maxContains !== undefined && contained > $maxContains) {
          errors.push({
            instanceLocation,
            keyword: 'maxContains',
            keywordLocation: `${schemaLocation}/maxContains`,
            error: `Array may contain at most ${$maxContains} items matching schema. ${contained} items were found.`
          });
        }
      }
    }

    if (!stop && $unevaluatedItems !== undefined) {
      const keywordLocation = `${schemaLocation}/unevaluatedItems`;
      for (i; i < length; i++) {
        if (evaluated[i]) {
          continue;
        }
        const result = validate(
          instance[i],
          $unevaluatedItems,
          draft,
          lookup,
          shortCircuit,
          recursiveAnchor,
          `${instanceLocation}/${i}`,
          keywordLocation,
          undefined,
          dynamicScope
        );
        evaluated[i] = true;
        if (!result.valid) {
          errors.push(
            {
              instanceLocation,
              keyword: 'unevaluatedItems',
              keywordLocation,
              error: `Items did not match unevaluated items schema.`
            },
            ...result.errors
          );
        }
      }
    }

    if ($uniqueItems) {
      for (let j = 0; j < length; j++) {
        const a = instance[j];
        const ao = typeof a === 'object' && a !== null;
        for (let k = 0; k < length; k++) {
          if (j === k) {
            continue;
          }
          const b = instance[k];
          const bo = typeof b === 'object' && b !== null;
          if (a === b || (ao && bo && deepCompareStrict(a, b))) {
            errors.push({
              instanceLocation,
              keyword: 'uniqueItems',
              keywordLocation: `${schemaLocation}/uniqueItems`,
              error: `Duplicate items at indexes ${j} and ${k}.`
            });
            j = Number.MAX_SAFE_INTEGER;
            k = Number.MAX_SAFE_INTEGER;
          }
        }
      }
    }
  } else if (instanceType === 'number') {
    if (draft === '4') {
      if (
        $minimum !== undefined &&
        (($exclusiveMinimum === true && instance <= $minimum) ||
          instance < $minimum)
      ) {
        errors.push({
          instanceLocation,
          keyword: 'minimum',
          keywordLocation: `${schemaLocation}/minimum`,
          error: `${instance} is less than ${
            $exclusiveMinimum ? 'or equal to ' : ''
          } ${$minimum}.`
        });
      }
      if (
        $maximum !== undefined &&
        (($exclusiveMaximum === true && instance >= $maximum) ||
          instance > $maximum)
      ) {
        errors.push({
          instanceLocation,
          keyword: 'maximum',
          keywordLocation: `${schemaLocation}/maximum`,
          error: `${instance} is greater than ${
            $exclusiveMaximum ? 'or equal to ' : ''
          } ${$maximum}.`
        });
      }
    } else {
      if ($minimum !== undefined && instance < $minimum) {
        errors.push({
          instanceLocation,
          keyword: 'minimum',
          keywordLocation: `${schemaLocation}/minimum`,
          error: `${instance} is less than ${$minimum}.`
        });
      }
      if ($maximum !== undefined && instance > $maximum) {
        errors.push({
          instanceLocation,
          keyword: 'maximum',
          keywordLocation: `${schemaLocation}/maximum`,
          error: `${instance} is greater than ${$maximum}.`
        });
      }
      if ($exclusiveMinimum !== undefined && instance <= $exclusiveMinimum) {
        errors.push({
          instanceLocation,
          keyword: 'exclusiveMinimum',
          keywordLocation: `${schemaLocation}/exclusiveMinimum`,
          error: `${instance} is less than ${$exclusiveMinimum}.`
        });
      }
      if ($exclusiveMaximum !== undefined && instance >= $exclusiveMaximum) {
        errors.push({
          instanceLocation,
          keyword: 'exclusiveMaximum',
          keywordLocation: `${schemaLocation}/exclusiveMaximum`,
          error: `${instance} is greater than or equal to ${$exclusiveMaximum}.`
        });
      }
    }
    if (ajvFormatKeyword && typeof $format === 'string') {
      const ajvFormat = ajvFormats[$format];
      if (ajvFormat?.type === 'number' && !ajvFormat.validate(instance)) {
        errors.push({
          instanceLocation,
          keyword: 'format',
          keywordLocation: `${schemaLocation}/format`,
          error: `Number does not match format "${$format}".`
        });
      }
    }
    if ($multipleOf !== undefined) {
      if (
        ajvMultipleOf
          ? !isAjvMultipleOf(instance, $multipleOf)
          : !isMultipleOf(instance, $multipleOf)
      ) {
        errors.push({
          instanceLocation,
          keyword: 'multipleOf',
          keywordLocation: `${schemaLocation}/multipleOf`,
          error: `${instance} is not a multiple of ${$multipleOf}.`
        });
      }
    }
  } else if (instanceType === 'string') {
    const length =
      $minLength === undefined && $maxLength === undefined
        ? 0
        : ucs2length(instance);
    if ($minLength !== undefined && length < $minLength) {
      errors.push({
        instanceLocation,
        keyword: 'minLength',
        keywordLocation: `${schemaLocation}/minLength`,
        error: `String is too short (${length} < ${$minLength}).`
      });
    }
    if ($maxLength !== undefined && length > $maxLength) {
      errors.push({
        instanceLocation,
        keyword: 'maxLength',
        keywordLocation: `${schemaLocation}/maxLength`,
        error: `String is too long (${length} > ${$maxLength}).`
      });
    }
    if ($pattern !== undefined && !new RegExp($pattern, 'u').test(instance)) {
      errors.push({
        instanceLocation,
        keyword: 'pattern',
        keywordLocation: `${schemaLocation}/pattern`,
        error: `String does not match pattern.`
      });
    }
    if (
      $format !== undefined &&
      (ajvFormatKeyword
        ? ajvFormats[$format]?.type === 'string' &&
          !ajvFormats[$format].validate(instance)
        : format[$format] && !format[$format](instance))
    ) {
      errors.push({
        instanceLocation,
        keyword: 'format',
        keywordLocation: `${schemaLocation}/format`,
        error: `String does not match format "${$format}".`
      });
    }
    const compare =
      ajvFormatKeyword && typeof $format === 'string'
        ? ajvFormats[$format]?.compare
        : undefined;
    if (compare) {
      for (const keyword in ajvFormatLimits) {
        const limit = schema[keyword];
        if (
          typeof limit === 'string' &&
          !ajvFormatLimits[keyword]!(compare(instance, limit) as number)
        ) {
          errors.push({
            instanceLocation,
            keyword,
            keywordLocation: `${schemaLocation}/${keyword}`,
            error: `String is outside the limit of ${keyword} "${limit}".`
          });
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}
