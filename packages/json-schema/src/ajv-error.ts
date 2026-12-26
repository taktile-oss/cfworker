import { deepCompareStrict } from './deep-compare-strict.js';
import { ajvFormatLimits, ajvFormats } from './format-ajv.js';
import { format } from './format.js';
import { decodeURIComponentTotal, encodeURIComponentTotal } from './pointer.js';
import { OutputUnit, Schema, SchemaDraft, ValidatorOptions } from './types.js';
import { ucs2length } from './ucs2-length.js';
import {
  Evaluated,
  hasProperty,
  isMissing,
  isMultiple,
  resolveByPointer,
  runningOptions,
  runWithOptions,
  validate
} from './validate.js';

/** An error object of Ajv 8, without its `params`. */
export interface AjvError {
  /** JSON pointer to the value, such as `/items/0`; `''` for the root. */
  instancePath: string;
  /** Where Ajv places the keyword, such as `#/properties/name/type`. */
  schemaPath: string;
  keyword: string;
  message: string;
}

type Lookup = Record<string, Schema | boolean>;

interface Run {
  schema: Schema | boolean;
  lookup: Lookup;
  /** The errors so far, as Ajv collects them. */
  errors: AjvError[];
  /** The first schema entered for each `$dynamicAnchor`. */
  anchors: Record<string, Schema>;
  nullable: boolean;
  ajvFormats: boolean;
  inheritedProperties: boolean;
  hasRef: WeakMap<object, boolean>;
}

interface Context {
  instancePath: string;
  schemaPath: string;
  /**
   * Whether the schema is evaluated for `not`, `anyOf`, `oneOf`, `if`,
   * `contains` or `propertyNames`. There Ajv collects an error and goes on;
   * elsewhere its validation function returns at the first error.
   */
  composite: boolean;
  /** Index of the first error of the running validation function. */
  start: number;
  /** The schema of the running validation function. */
  root: Schema | boolean;
}

/** Thrown where Ajv's validation function returns. */
const RETURN = Symbol('return');

// The keywords Ajv 8 generates code for, by the type of value they apply to
// and in the order Ajv evaluates them. `ajv-formats` adds the last four of
// `string`.
const TYPELESS = [
  '$dynamicAnchor',
  '$dynamicRef',
  '$recursiveAnchor',
  '$recursiveRef',
  '$comment',
  'id',
  '$ref',
  'type',
  'nullable',
  'const',
  'enum',
  'not',
  'anyOf',
  'oneOf',
  'allOf',
  'if',
  'then',
  'else'
];
const FORMAT_LIMITS: Record<string, string> = {
  formatMaximum: '<=',
  formatMinimum: '>=',
  formatExclusiveMaximum: '<',
  formatExclusiveMinimum: '>'
};
type Group = 'number' | 'string' | 'array' | 'object';
const GROUPS: Record<Group, readonly string[]> = {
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
    'prefixItems',
    'items',
    'contains',
    'uniqueItems',
    'maxContains',
    'minContains',
    'unevaluatedItems'
  ],
  object: [
    'maxProperties',
    'minProperties',
    'required',
    'propertyNames',
    'additionalProperties',
    'dependencies',
    'properties',
    'patternProperties',
    'dependentRequired',
    'dependentSchemas',
    'unevaluatedProperties'
  ]
};
const GROUP_ORDER: readonly Group[] = ['number', 'string', 'array', 'object'];

// Ajv looks a keyword up in a plain object, so a key named like a member of
// `Object.prototype` also counts as a keyword with code.
const RULES: Record<string, unknown> = {};
for (const keyword of [
  ...TYPELESS,
  ...Object.values(GROUPS).flat(),
  ...Object.keys(FORMAT_LIMITS)
]) {
  RULES[keyword] = true;
}

const REF_KEYWORDS = new Set([
  '$ref',
  '$recursiveRef',
  '$recursiveAnchor',
  '$dynamicRef',
  '$dynamicAnchor'
]);

function isObject(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Ajv compiles a schema that holds one of these as a function of its own. */
function hasRef(run: Run, schema: unknown): boolean {
  if (typeof schema !== 'object' || schema === null) {
    return false;
  }
  const known = run.hasRef.get(schema);
  if (known !== undefined) {
    return known;
  }
  // A schema that is being read does not add a reference to itself.
  run.hasRef.set(schema, false);
  let found = false;
  for (const key in schema) {
    const value = (schema as Record<string, unknown>)[key];
    if (
      (!Array.isArray(schema) && REF_KEYWORDS.has(key)) ||
      hasRef(run, value)
    ) {
      found = true;
      break;
    }
  }
  run.hasRef.set(schema, found);
  return found;
}

function groupUsed(run: Run, schema: Schema, group: Group): boolean {
  return (
    GROUPS[group].some(keyword => schema[keyword] !== undefined) ||
    (group === 'string' &&
      run.ajvFormats &&
      Object.keys(FORMAT_LIMITS).some(keyword => schema[keyword] !== undefined))
  );
}

function jsonType(data: unknown): string {
  if (data === null) {
    return 'null';
  }
  return Array.isArray(data) ? 'array' : typeof data;
}

function isType(data: any, dataType: string, type: string): boolean {
  return type === 'integer'
    ? dataType === 'number' && data % 1 === 0
    : type === dataType;
}

function escapePointer(key: string | number): string {
  return typeof key === 'number'
    ? `${key}`
    : key.replace(/~/g, '~0').replace(/\//g, '~1');
}

function fragment(key: string | number): string {
  return encodeURIComponentTotal(escapePointer(key));
}

function child(
  context: Context,
  key: string | number,
  schemaPath: string
): Context {
  return {
    ...context,
    instancePath: `${context.instancePath}/${escapePointer(key)}`,
    schemaPath: `${context.schemaPath}/${schemaPath}`
  };
}

function inPlace(context: Context, schemaPath: string): Context {
  return { ...context, schemaPath: `${context.schemaPath}/${schemaPath}` };
}

function composite(context: Context, schemaPath: string): Context {
  return { ...inPlace(context, schemaPath), composite: true };
}

/**
 * An error of a keyword that Ajv reports alone: outside a composite keyword
 * it replaces the errors of the running function, which then returns.
 */
function fail(
  run: Run,
  context: Context,
  keyword: string,
  message: string
): false {
  if (!context.composite) {
    run.errors.length = context.start;
  }
  return failAfter(run, context, keyword, message);
}

/** An error that Ajv adds after those of the subschemas of the keyword. */
function failAfter(
  run: Run,
  context: Context,
  keyword: string,
  message: string
): false {
  run.errors.push({
    instancePath: context.instancePath,
    schemaPath: `${context.schemaPath}/${keyword}`,
    keyword,
    message
  });
  if (!context.composite) {
    throw RETURN;
  }
  return false;
}

/** Evaluates a schema that Ajv compiles as a validation function. */
function call(
  run: Run,
  schema: Schema | boolean,
  data: any,
  instancePath: string,
  evaluated: Evaluated
): boolean {
  const start = run.errors.length;
  try {
    return evaluate(
      run,
      schema,
      data,
      { instancePath, schemaPath: '#', composite: false, start, root: schema },
      evaluated
    );
  } catch (error) {
    if (error !== RETURN) {
      throw error;
    }
    return false;
  }
}

function resolve(run: Run, schema: Schema): Schema | boolean | undefined {
  const uri = schema.__absolute_ref__ || schema.$ref!;
  return run.lookup[uri] ?? resolveByPointer(uri, run.lookup);
}

function reference(
  run: Run,
  schema: Schema,
  data: any,
  context: Context,
  evaluated: Evaluated
): boolean {
  const $ref = schema.$ref!;
  let target = resolve(run, schema);
  // Ajv follows a schema that holds nothing but a `$ref` when it resolves a
  // JSON pointer.
  const pointer = (schema.__absolute_ref__ || $ref).includes('#/');
  for (let hops = 0; pointer && hops < 100; hops++) {
    if (
      !isObject(target) ||
      typeof target.$ref !== 'string' ||
      Object.keys(target).some(key => key !== '$ref' && RULES[key])
    ) {
      break;
    }
    target = resolve(run, target);
  }
  if (target === undefined) {
    return true;
  }
  if (target === run.schema || (isObject(target) && hasRef(run, target))) {
    return call(run, target, data, context.instancePath, evaluated);
  }
  return evaluate(
    run,
    target,
    data,
    { ...context, schemaPath: $ref },
    evaluated
  );
}

function dynamicReference(
  run: Run,
  anchor: string,
  data: any,
  context: Context,
  evaluated: Evaluated
): boolean {
  const target = run.anchors[anchor] ?? context.root;
  return call(run, target, data, context.instancePath, evaluated);
}

function typeless(
  run: Run,
  schema: Schema,
  data: any,
  dataType: string,
  context: Context,
  evaluated: Evaluated
): boolean {
  const { $dynamicAnchor, $dynamicRef, $recursiveRef } = schema;
  if (
    typeof $dynamicAnchor === 'string' &&
    run.anchors[$dynamicAnchor] === undefined
  ) {
    run.anchors[$dynamicAnchor] = schema;
  }
  if (
    typeof $dynamicRef === 'string' &&
    $dynamicRef[0] === '#' &&
    !dynamicReference(run, $dynamicRef.slice(1), data, context, evaluated)
  ) {
    return false;
  }
  if (
    typeof $recursiveRef === 'string' &&
    $recursiveRef[0] === '#' &&
    !dynamicReference(run, $recursiveRef.slice(1), data, context, evaluated)
  ) {
    return false;
  }
  if (
    typeof schema.$ref === 'string' &&
    !reference(run, schema, data, context, evaluated)
  ) {
    return false;
  }

  const structured = dataType === 'object' || dataType === 'array';
  const equals = (value: unknown) =>
    structured ? deepCompareStrict(data, value) : data === value;
  if (schema.const !== undefined && !equals(schema.const)) {
    return fail(run, context, 'const', 'must be equal to constant');
  }
  if (Array.isArray(schema.enum) && !schema.enum.some(equals)) {
    return fail(
      run,
      context,
      'enum',
      'must be equal to one of the allowed values'
    );
  }

  if (schema.not !== undefined) {
    const before = run.errors.length;
    const matched = evaluate(
      run,
      schema.not,
      data,
      composite(context, 'not'),
      Object.create(null)
    );
    run.errors.length = before;
    if (matched) {
      return fail(run, context, 'not', 'must NOT be valid');
    }
  }

  const branches: Evaluated[] = [];

  if (Array.isArray(schema.anyOf)) {
    const before = run.errors.length;
    let matched = false;
    for (let index = 0; index < schema.anyOf.length; index++) {
      const branch: Evaluated = Object.create(null);
      if (
        evaluate(
          run,
          schema.anyOf[index]!,
          data,
          composite(context, `anyOf/${index}`),
          branch
        )
      ) {
        matched = true;
        branches.push(branch);
      }
    }
    if (!matched) {
      return failAfter(run, context, 'anyOf', 'must match a schema in anyOf');
    }
    run.errors.length = before;
  }

  if (Array.isArray(schema.oneOf)) {
    const before = run.errors.length;
    let matches = 0;
    // Ajv does not evaluate the subschemas after a second match.
    for (let index = 0; index < schema.oneOf.length && matches < 2; index++) {
      const branch: Evaluated = Object.create(null);
      if (
        evaluate(
          run,
          schema.oneOf[index]!,
          data,
          composite(context, `oneOf/${index}`),
          branch
        )
      ) {
        matches++;
        branches.push(branch);
      }
    }
    if (matches !== 1) {
      return failAfter(
        run,
        context,
        'oneOf',
        'must match exactly one schema in oneOf'
      );
    }
    run.errors.length = before;
  }

  if (Array.isArray(schema.allOf)) {
    for (let index = 0; index < schema.allOf.length; index++) {
      const branch: Evaluated = Object.create(null);
      if (
        !evaluate(
          run,
          schema.allOf[index]!,
          data,
          inPlace(context, `allOf/${index}`),
          branch
        )
      ) {
        return false;
      }
      branches.push(branch);
    }
  }

  if (structured) {
    Object.assign(evaluated, ...branches);
  }

  // Ajv ignores `if` without `then` and `else`.
  if (
    schema.if !== undefined &&
    (schema.then !== undefined || schema.else !== undefined)
  ) {
    const before = run.errors.length;
    const condition: Evaluated = Object.create(null);
    const matched = evaluate(
      run,
      schema.if,
      data,
      composite(context, 'if'),
      condition
    );
    run.errors.length = before;
    if (matched) {
      Object.assign(evaluated, condition);
    }
    const clause = matched ? 'then' : 'else';
    if (schema[clause] !== undefined) {
      const branch: Evaluated = Object.create(null);
      if (
        !evaluate(run, schema[clause], data, inPlace(context, clause), branch)
      ) {
        return failAfter(run, context, 'if', `must match "${clause}" schema`);
      }
      Object.assign(evaluated, branch);
    }
  }
  return true;
}

function numberKeywords(
  run: Run,
  schema: Schema,
  data: number,
  context: Context
): boolean {
  const { maximum, minimum, exclusiveMaximum, exclusiveMinimum } = schema;
  if (typeof maximum === 'number' && data > maximum) {
    return fail(run, context, 'maximum', `must be <= ${maximum}`);
  }
  if (typeof minimum === 'number' && data < minimum) {
    return fail(run, context, 'minimum', `must be >= ${minimum}`);
  }
  if (typeof exclusiveMaximum === 'number' && data >= exclusiveMaximum) {
    return fail(
      run,
      context,
      'exclusiveMaximum',
      `must be < ${exclusiveMaximum}`
    );
  }
  if (typeof exclusiveMinimum === 'number' && data <= exclusiveMinimum) {
    return fail(
      run,
      context,
      'exclusiveMinimum',
      `must be > ${exclusiveMinimum}`
    );
  }
  if (
    typeof schema.multipleOf === 'number' &&
    !isMultiple(data, schema.multipleOf)
  ) {
    return fail(
      run,
      context,
      'multipleOf',
      `must be multiple of ${schema.multipleOf}`
    );
  }
  if (run.ajvFormats && typeof schema.format === 'string') {
    const definition = ajvFormats[schema.format];
    if (definition?.type === 'number' && !definition.validate(data)) {
      return fail(
        run,
        context,
        'format',
        `must match format "${schema.format}"`
      );
    }
  }
  return true;
}

function stringKeywords(
  run: Run,
  schema: Schema,
  data: string,
  context: Context
): boolean {
  const { maxLength, minLength, pattern, format: $format } = schema;
  const length =
    maxLength === undefined && minLength === undefined ? 0 : ucs2length(data);
  if (typeof maxLength === 'number' && length > maxLength) {
    return fail(
      run,
      context,
      'maxLength',
      `must NOT have more than ${maxLength} characters`
    );
  }
  if (typeof minLength === 'number' && length < minLength) {
    return fail(
      run,
      context,
      'minLength',
      `must NOT have fewer than ${minLength} characters`
    );
  }
  if (typeof pattern === 'string' && !new RegExp(pattern, 'u').test(data)) {
    return fail(run, context, 'pattern', `must match pattern "${pattern}"`);
  }
  if (typeof $format !== 'string') {
    return true;
  }
  const definition = run.ajvFormats ? ajvFormats[$format] : undefined;
  if (
    run.ajvFormats
      ? definition?.type === 'string' && !definition.validate(data)
      : format[$format] && !format[$format](data)
  ) {
    return fail(run, context, 'format', `must match format "${$format}"`);
  }
  if (definition?.compare) {
    for (const keyword in FORMAT_LIMITS) {
      const limit = schema[keyword];
      if (
        typeof limit === 'string' &&
        !ajvFormatLimits[keyword]!(definition.compare(data, limit) as number)
      ) {
        return fail(
          run,
          context,
          keyword,
          `should be ${FORMAT_LIMITS[keyword]} ${limit}`
        );
      }
    }
  }
  return true;
}

function schemaTypes(run: Run, schema: unknown): string[] {
  if (!isObject(schema)) {
    return [];
  }
  const { type } = schema;
  const types: string[] = Array.isArray(type)
    ? [...type]
    : typeof type === 'string'
      ? [type]
      : [];
  if (
    run.nullable &&
    types.length > 0 &&
    schema['nullable'] === true &&
    !types.includes('null')
  ) {
    types.push('null');
  }
  return types;
}

/**
 * The two equal items that Ajv names: it compares from the end of the array,
 * and by key when `items` allows only values that are not objects or arrays.
 */
function duplicateItems(
  run: Run,
  schema: Schema,
  data: any[]
): [first: number, second: number] | undefined {
  const itemTypes = schema.items ? schemaTypes(run, schema.items) : [];
  if (
    itemTypes.length > 0 &&
    !itemTypes.some(type => type === 'object' || type === 'array')
  ) {
    const indices: Record<string, unknown> = {};
    for (let i = data.length; i--;) {
      let item = data[i];
      if (!itemTypes.some(type => isType(item, jsonType(item), type))) {
        continue;
      }
      if (itemTypes.length > 1 && typeof item === 'string') {
        item += '_';
      }
      if (typeof indices[item] === 'number') {
        return [indices[item] as number, i];
      }
      indices[item] = i;
    }
    return undefined;
  }
  for (let i = data.length; i--;) {
    for (let j = i; j--;) {
      const a = data[i];
      const b = data[j];
      if (
        a === b ||
        (typeof a === 'object' &&
          a !== null &&
          typeof b === 'object' &&
          b !== null &&
          deepCompareStrict(a, b))
      ) {
        return [j, i];
      }
    }
  }
  return undefined;
}

function arrayKeywords(
  run: Run,
  schema: Schema,
  data: any[],
  context: Context,
  evaluated: Evaluated
): boolean {
  const { maxItems, minItems, prefixItems, items, contains } = schema;
  const length = data.length;
  if (typeof maxItems === 'number' && length > maxItems) {
    return fail(
      run,
      context,
      'maxItems',
      `must NOT have more than ${maxItems} items`
    );
  }
  if (typeof minItems === 'number' && length < minItems) {
    return fail(
      run,
      context,
      'minItems',
      `must NOT have fewer than ${minItems} items`
    );
  }

  let index = 0;
  if (Array.isArray(prefixItems)) {
    for (; index < Math.min(prefixItems.length, length); index++) {
      const valid = evaluate(
        run,
        prefixItems[index]!,
        data[index],
        child(context, index, `prefixItems/${index}`),
        Object.create(null)
      );
      evaluated[index] = true;
      if (!valid) {
        return false;
      }
    }
  }
  if (items !== undefined && !Array.isArray(items)) {
    if (items === false && Array.isArray(prefixItems)) {
      if (length > prefixItems.length) {
        return fail(
          run,
          context,
          'items',
          `must NOT have more than ${prefixItems.length} items`
        );
      }
    } else {
      for (; index < length; index++) {
        const valid = evaluate(
          run,
          items,
          data[index],
          child(context, index, 'items'),
          Object.create(null)
        );
        evaluated[index] = true;
        if (!valid) {
          return false;
        }
      }
    }
  }

  if (contains !== undefined) {
    const min: number = schema.minContains ?? 1;
    const max: number | undefined = schema.maxContains;
    const before = run.errors.length;
    let count = 0;
    // Ajv reads no item when the two limits exclude each other.
    for (let i = 0; i < length && !(max !== undefined && min > max); i++) {
      if (
        evaluate(
          run,
          contains,
          data[i],
          { ...child(context, i, 'contains'), composite: true },
          Object.create(null)
        )
      ) {
        evaluated[i] = true;
        count++;
      }
    }
    if (count < min || (max !== undefined && count > max)) {
      return fail(
        run,
        context,
        'contains',
        max === undefined
          ? `must contain at least ${min} valid item(s)`
          : `must contain at least ${min} and no more than ${max} valid item(s)`
      );
    }
    run.errors.length = before;
  }

  if (schema.uniqueItems) {
    const duplicate = duplicateItems(run, schema, data);
    if (duplicate) {
      return fail(
        run,
        context,
        'uniqueItems',
        `must NOT have duplicate items (items ## ${duplicate[0]} and ${duplicate[1]} are identical)`
      );
    }
  }

  const { unevaluatedItems } = schema;
  if (unevaluatedItems !== undefined) {
    for (; index < length; index++) {
      if (evaluated[index]) {
        continue;
      }
      if (unevaluatedItems === false) {
        return fail(
          run,
          context,
          'unevaluatedItems',
          `must NOT have more than ${index} items`
        );
      }
      const valid = evaluate(
        run,
        unevaluatedItems,
        data[index],
        child(context, index, 'unevaluatedItems'),
        Object.create(null)
      );
      evaluated[index] = true;
      if (!valid) {
        return false;
      }
    }
  }
  return true;
}

/** The first property that a list requires and the object does not have. */
function missing(
  data: object,
  required: unknown,
  count?: number
): string | undefined {
  return Array.isArray(required)
    ? required.find(key => isMissing(data, key, count))
    : undefined;
}

function dependencyMessage(key: string, required: string[]): string {
  return `must have ${
    required.length === 1 ? 'property' : 'properties'
  } ${required.join(', ')} when property ${key} is present`;
}

function objectKeywords(
  run: Run,
  schema: Schema,
  data: Record<string, any>,
  context: Context,
  evaluated: Evaluated
): boolean {
  const {
    maxProperties,
    minProperties,
    required,
    propertyNames,
    additionalProperties,
    dependencies,
    properties,
    patternProperties,
    dependentRequired,
    dependentSchemas,
    unevaluatedProperties
  } = schema;
  const count = Object.keys(data).length;
  if (typeof maxProperties === 'number' && count > maxProperties) {
    return fail(
      run,
      context,
      'maxProperties',
      `must NOT have more than ${maxProperties} properties`
    );
  }
  if (typeof minProperties === 'number' && count < minProperties) {
    return fail(
      run,
      context,
      'minProperties',
      `must NOT have fewer than ${minProperties} properties`
    );
  }
  if (Array.isArray(required)) {
    const key = missing(data, required, required.length);
    if (key !== undefined) {
      return fail(
        run,
        context,
        'required',
        `must have required property '${key}'`
      );
    }
  }

  if (propertyNames !== undefined) {
    for (const key in data) {
      if (
        !evaluate(
          run,
          propertyNames,
          key,
          composite(context, 'propertyNames'),
          Object.create(null)
        )
      ) {
        return failAfter(
          run,
          context,
          'propertyNames',
          'property name must be valid'
        );
      }
    }
  }

  const patterns = isObject(patternProperties)
    ? Object.keys(patternProperties).map(
        pattern => [pattern, new RegExp(pattern, 'u')] as const
      )
    : [];

  if (additionalProperties !== undefined) {
    for (const key in data) {
      if (
        (isObject(properties) && Object.hasOwn(properties, key)) ||
        patterns.some(([, regex]) => regex.test(key))
      ) {
        continue;
      }
      if (additionalProperties === false) {
        return fail(
          run,
          context,
          'additionalProperties',
          'must NOT have additional properties'
        );
      }
      if (
        !evaluate(
          run,
          additionalProperties,
          data[key],
          child(context, key, 'additionalProperties'),
          Object.create(null)
        )
      ) {
        return false;
      }
      evaluated[key] = true;
    }
  }

  if (isObject(dependencies)) {
    // Ajv leaves the key `__proto__` out, and reads the lists of properties
    // before the schemas.
    const keys = Object.keys(dependencies).filter(
      key => !(run.inheritedProperties && key === '__proto__')
    );
    for (const key of keys) {
      const dependency = dependencies[key];
      if (
        Array.isArray(dependency) &&
        hasProperty(data, key) &&
        missing(data, dependency) !== undefined
      ) {
        return fail(
          run,
          context,
          'dependencies',
          dependencyMessage(key, dependency)
        );
      }
    }
    for (const key of keys) {
      const dependency = dependencies[key];
      if (
        dependency !== undefined &&
        !Array.isArray(dependency) &&
        hasProperty(data, key) &&
        !evaluate(
          run,
          dependency,
          data,
          inPlace(context, `dependencies/${fragment(key)}`),
          Object.create(null)
        )
      ) {
        return false;
      }
    }
  }

  if (isObject(properties)) {
    for (const key of Object.keys(properties)) {
      if (!Object.hasOwn(data, key)) {
        continue;
      }
      if (
        !evaluate(
          run,
          properties[key]!,
          data[key],
          child(context, key, `properties/${fragment(key)}`),
          Object.create(null)
        )
      ) {
        return false;
      }
      evaluated[key] = true;
    }
  }

  for (const [pattern, regex] of patterns) {
    for (const key in data) {
      if (!regex.test(key)) {
        continue;
      }
      if (
        !evaluate(
          run,
          patternProperties![pattern]!,
          data[key],
          child(context, key, `patternProperties/${fragment(pattern)}`),
          Object.create(null)
        )
      ) {
        return false;
      }
      evaluated[key] = true;
    }
  }

  if (isObject(dependentRequired)) {
    for (const key in dependentRequired) {
      const dependency = dependentRequired[key];
      if (
        Array.isArray(dependency) &&
        hasProperty(data, key) &&
        missing(data, dependency) !== undefined
      ) {
        return fail(
          run,
          context,
          'dependentRequired',
          dependencyMessage(key, dependency)
        );
      }
    }
  }

  if (isObject(dependentSchemas)) {
    for (const key of Object.keys(dependentSchemas)) {
      if (!hasProperty(data, key)) {
        continue;
      }
      const dependent: Evaluated = Object.create(null);
      if (
        !evaluate(
          run,
          dependentSchemas[key]!,
          data,
          inPlace(context, `dependentSchemas/${fragment(key)}`),
          dependent
        )
      ) {
        return false;
      }
      Object.assign(evaluated, dependent);
    }
  }

  if (
    additionalProperties === undefined &&
    unevaluatedProperties !== undefined
  ) {
    for (const key in data) {
      if (evaluated[key]) {
        continue;
      }
      if (unevaluatedProperties === false) {
        return fail(
          run,
          context,
          'unevaluatedProperties',
          'must NOT have unevaluated properties'
        );
      }
      if (
        !evaluate(
          run,
          unevaluatedProperties,
          data[key],
          child(context, key, 'unevaluatedProperties'),
          Object.create(null)
        )
      ) {
        return false;
      }
      evaluated[key] = true;
    }
  }
  return true;
}

/**
 * Evaluates a schema in the order of Ajv's generated code and collects the
 * errors as Ajv does. Returns whether the value is valid.
 */
function evaluate(
  run: Run,
  schema: Schema | boolean,
  data: any,
  context: Context,
  evaluated: Evaluated
): boolean {
  if (schema === true) {
    return true;
  }
  if (schema === false) {
    return fail(run, context, 'false schema', 'boolean schema is false');
  }
  if (!isObject(schema)) {
    return true;
  }

  const before = run.errors.length;
  const dataType = jsonType(data);
  const types = schemaTypes(run, schema);
  // Ajv adds the "null" of `nullable` to a list of types, and names the list.
  const typeError = () =>
    fail(
      run,
      context,
      'type',
      `must be ${Array.isArray(schema.type) ? types.join(',') : schema.type}`
    );
  const wrongType =
    types.length > 0 && !types.some(type => isType(data, dataType, type));
  // Ajv checks one type together with the keywords for that type, and every
  // other `type` before all keywords.
  const single = types.length === 1 ? types[0] : undefined;
  const typeWithKeywords =
    single !== undefined &&
    GROUP_ORDER.includes(single as Group) &&
    groupUsed(run, schema, single as Group);
  if (wrongType && !typeWithKeywords) {
    typeError();
  }

  let used = false;
  // Ajv evaluates the next group of keywords only while there is no error.
  const next = () => {
    const go = !used || run.errors.length === before;
    used = true;
    return go;
  };
  if (TYPELESS.some(keyword => schema[keyword] !== undefined)) {
    next();
    typeless(run, schema, data, dataType, context, evaluated);
  }
  for (const group of GROUP_ORDER) {
    if (!groupUsed(run, schema, group)) {
      continue;
    }
    if (!next()) {
      break;
    }
    if (group !== dataType) {
      if (wrongType && typeWithKeywords && single === group) {
        typeError();
      }
    } else if (group === 'number') {
      numberKeywords(run, schema, data, context);
    } else if (group === 'string') {
      stringKeywords(run, schema, data, context);
    } else if (group === 'array') {
      arrayKeywords(run, schema, data, context, evaluated);
    } else {
      objectKeywords(run, schema, data, context, evaluated);
    }
  }
  return run.errors.length === before;
}

/**
 * The error that Ajv 8 reports first for a value: `validate.errors[0]` of an
 * `Ajv2020` instance with default options. Returns `null` when the walk in
 * Ajv's order finds no error.
 *
 * The keywords are read as the options of the running validation say.
 * `$dynamicRef` is always resolved as Ajv resolves it.
 */
export function firstAjvError(
  instance: any,
  schema: Schema | boolean,
  lookup: Lookup
): AjvError | null {
  const run: Run = {
    schema,
    lookup,
    errors: [],
    anchors: Object.create(null),
    ...runningOptions(),
    hasRef: new WeakMap()
  };
  call(run, schema, instance, '', Object.create(null));
  return run.errors[0] ?? null;
}

function fromUnit(unit: OutputUnit): AjvError {
  const location = unit.instanceLocation.slice(1);
  return {
    instancePath: decodeURIComponentTotal(location) ?? location,
    schemaPath: unit.keywordLocation,
    keyword: unit.keyword,
    message: unit.error
  };
}

/**
 * Validates a value and returns the error that Ajv 8 reports first for it,
 * or `null` for a valid value. See `Validator.ajvError`.
 */
export function ajvError(
  instance: any,
  schema: Schema | boolean,
  draft: SchemaDraft,
  lookup: Lookup,
  options: ValidatorOptions
): AjvError | null {
  return runWithOptions(schema, draft, options, () => {
    const { valid, errors } = validate(instance, schema, draft, lookup, true);
    if (valid) {
      return null;
    }
    return (
      firstAjvError(instance, schema, lookup) ??
      fromUnit(errors[errors.length - 1]!)
    );
  });
}
