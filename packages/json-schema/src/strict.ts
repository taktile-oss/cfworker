import { AjvError, firstAjvError } from './ajv-error.js';
import { dereference } from './dereference.js';
import { metaSchema2020 } from './meta-schema-2020-12.js';
import { decodeURIComponentTotal, encodePointer } from './pointer.js';
import type { OutputUnit, Schema, ValidatorOptions } from './types.js';
import { validate } from './validate.js';
import { Validator } from './validator.js';

/**
 * The value type a keyword added with {@link StrictOptions.keywords} must
 * have.
 */
export type StrictKeywordType =
  'array' | 'boolean' | 'number' | 'object' | 'string';

export interface StrictOptions {
  /**
   * Allow `type` to list several types. A type and `"null"` are always
   * allowed together. Default `false`.
   */
  allowUnionTypes?: boolean;
  /**
   * Keywords to accept besides the ones of draft 2020-12. `true` accepts any
   * value; a type, or a list of types, also rejects a value of another type.
   */
  keywords?: Readonly<
    Record<string, true | StrictKeywordType | readonly StrictKeywordType[]>
  >;
  /** Formats to accept besides the built-in ones. */
  formats?: readonly string[];
}

export type StrictErrorKind =
  /** The schema is not valid against the draft 2020-12 meta-schema. */
  | 'schema'
  | 'unknownKeyword'
  | 'unknownFormat'
  /** A keyword has no effect, for example `if` without `then` and `else`. */
  | 'ignoredKeyword'
  /** A keyword is applied to a type the schema does not declare. */
  | 'strictTypes'
  /** A required property is not defined in `properties`. */
  | 'strictRequired'
  /** `prefixItems` does not describe a tuple of a fixed length. */
  | 'strictTuples'
  /** Another strict mode restriction. */
  | 'strictSchema'
  /** A reference does not resolve, or resolves to more than one schema. */
  | 'ref'
  /** A keyword is used in a way that cannot be evaluated. */
  | 'compile';

export interface StrictError {
  kind: StrictErrorKind;
  message: string;
  /**
   * Location in the schema of the subschema or keyword the error is about, as
   * a URI fragment JSON pointer such as `#/properties/name`.
   */
  path: string;
  /**
   * For a schema that is not valid against the meta-schema: the error that
   * Ajv's `validateSchema` reports first, `ajv.errors[0]`.
   */
  metaSchemaError?: AjvError;
}

/** Thrown for a schema that strict mode rejects. */
export class StrictModeError extends Error implements StrictError {
  override readonly name = 'StrictModeError';
  readonly kind: StrictErrorKind;
  readonly path: string;
  readonly metaSchemaError?: AjvError;

  constructor({ kind, message, path, metaSchemaError }: StrictError) {
    super(message);
    this.kind = kind;
    this.path = path;
    if (metaSchemaError) {
      this.metaSchemaError = metaSchemaError;
    }
  }
}

type SchemaObject = Record<string, unknown>;

type KeywordTypes = Record<string, readonly StrictKeywordType[] | undefined>;

interface ResourceScope {
  /** `$id` of the schema resource, resolved; `''` without one. */
  resourceId: string;
}

interface WalkContext extends ResourceScope {
  root: SchemaObject;
  rootId: string;
  /** Whether the restrictions of strict mode are checked. */
  strict: boolean;
  allowUnionTypes: boolean;
  /** Keywords from the options; a keyword that accepts any value has no types. */
  keywords: KeywordTypes;
  formats: Set<string>;
  /** Schema resources by resolved `$id`. */
  ids: Map<string, unknown>;
  /** Anchors by the resolved `$id` of their schema resource. */
  anchors: Map<string, Map<string, unknown>>;
  scopes: Map<unknown, ResourceScope>;
  pointers: Map<unknown, string>;
  /** Schemas already checked as the target of a reference. */
  compiled: Set<unknown>;
}

interface Location {
  /** Path used in messages. It restarts at the target of a reference. */
  path: string;
  /** Prefix of `path` in messages: the `$id` the path is relative to. */
  base: string;
  /** Location in the root schema. */
  pointer: string;
  /** Types the data can have here, from `type` in this and outer schemas. */
  dataTypes: readonly string[];
  /** Shared by the schemas that apply to the same data. */
  definedProperties: Set<string>;
}

const META_SCHEMA_ID = 'https://json-schema.org/draft/2020-12/schema';

/**
 * Keywords that are accepted without {@link StrictOptions.keywords}. Besides
 * draft 2020-12 it holds a few keywords of earlier drafts and of OpenAPI.
 * `$anchor` is not among them.
 */
export const strictKeywords: readonly string[] = [
  '$async',
  '$dynamicAnchor',
  '$dynamicRef',
  '$recursiveAnchor',
  '$recursiveRef',
  '$schema',
  '$id',
  '$defs',
  '$vocabulary',
  '$comment',
  'definitions',
  'id',
  '$ref',
  'maximum',
  'minimum',
  'exclusiveMaximum',
  'exclusiveMinimum',
  'multipleOf',
  'maxLength',
  'minLength',
  'pattern',
  'maxProperties',
  'minProperties',
  'required',
  'maxItems',
  'minItems',
  'uniqueItems',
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
  'else',
  'propertyNames',
  'additionalProperties',
  'dependencies',
  'properties',
  'patternProperties',
  'prefixItems',
  'items',
  'contains',
  'format',
  'title',
  'description',
  'default',
  'deprecated',
  'readOnly',
  'writeOnly',
  'examples',
  'contentMediaType',
  'contentEncoding',
  'contentSchema',
  'dependentRequired',
  'dependentSchemas',
  'maxContains',
  'minContains',
  'unevaluatedProperties',
  'unevaluatedItems',
  'formatMaximum',
  'formatMinimum',
  'formatExclusiveMaximum',
  'formatExclusiveMinimum'
];

/** Formats that are accepted without {@link StrictOptions.formats}. */
export const strictFormats: readonly string[] = [
  'date',
  'time',
  'date-time',
  'iso-time',
  'iso-date-time',
  'duration',
  'uri',
  'uri-reference',
  'uri-template',
  'url',
  'email',
  'hostname',
  'ipv4',
  'ipv6',
  'regex',
  'uuid',
  'json-pointer',
  'json-pointer-uri-fragment',
  'relative-json-pointer',
  'byte',
  'int32',
  'int64',
  'float',
  'double',
  'password',
  'binary'
];

const FORMATS_WITH_ORDER = new Set([
  'date',
  'time',
  'date-time',
  'iso-time',
  'iso-date-time'
]);

const FORMAT_LIMIT_KEYWORDS = [
  'formatMaximum',
  'formatMinimum',
  'formatExclusiveMaximum',
  'formatExclusiveMinimum'
] as const;

// The order decides which keyword a strictTypes error names.
const KEYWORD_DATA_TYPES: readonly (readonly [string, readonly string[]])[] = [
  ['maximum', ['number']],
  ['minimum', ['number']],
  ['exclusiveMaximum', ['number']],
  ['exclusiveMinimum', ['number']],
  ['multipleOf', ['number']],
  ['maxLength', ['string']],
  ['minLength', ['string']],
  ['pattern', ['string']],
  ['maxProperties', ['object']],
  ['minProperties', ['object']],
  ['required', ['object']],
  ['maxItems', ['array']],
  ['minItems', ['array']],
  ['uniqueItems', ['array']],
  ['propertyNames', ['object']],
  ['additionalProperties', ['object']],
  ['dependencies', ['object']],
  ['properties', ['object']],
  ['patternProperties', ['object']],
  ['prefixItems', ['array']],
  ['items', ['array']],
  ['contains', ['array']],
  ['format', ['number', 'string']],
  ['dependentRequired', ['object']],
  ['dependentSchemas', ['object']],
  ['maxContains', ['array']],
  ['minContains', ['array']],
  ['unevaluatedProperties', ['object']],
  ['unevaluatedItems', ['array']],
  ['formatMaximum', ['string']],
  ['formatMinimum', ['string']],
  ['formatExclusiveMaximum', ['string']],
  ['formatExclusiveMinimum', ['string']]
];

// Keywords that constrain a value. A schema without any of them accepts
// every value.
const RULE_KEYWORDS = new Set([
  ...KEYWORD_DATA_TYPES.map(([keyword]) => keyword),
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
]);

const REF_KEYWORDS = new Set([
  '$ref',
  '$recursiveRef',
  '$recursiveAnchor',
  '$dynamicRef',
  '$dynamicAnchor'
]);

// Where `$id` and anchors are looked for.
const ID_SCHEMA_LIST_KEYWORDS = new Set(['items', 'allOf', 'anyOf', 'oneOf']);
const ID_SCHEMA_MAP_KEYWORDS = new Set([
  '$defs',
  'definitions',
  'properties',
  'patternProperties',
  'dependencies'
]);
const ID_VALUE_KEYWORDS = new Set([
  'default',
  'enum',
  'const',
  'required',
  'maximum',
  'minimum',
  'exclusiveMaximum',
  'exclusiveMinimum',
  'multipleOf',
  'maxLength',
  'minLength',
  'pattern',
  'format',
  'maxItems',
  'minItems',
  'uniqueItems',
  'maxProperties',
  'minProperties'
]);

const ANCHOR_PATTERN = /^[a-z_][-a-z0-9._]*$/i;

const strictKeywordSet = new Set(strictKeywords);

class Failure {
  constructor(
    readonly kind: StrictErrorKind,
    readonly message: string,
    readonly path: string,
    readonly metaSchemaError?: AjvError
  ) {}

  toError(): StrictError {
    const { kind, message, path, metaSchemaError } = this;
    return metaSchemaError
      ? { kind, message, path, metaSchemaError }
      : { kind, message, path };
  }
}

function isSchemaObject(value: unknown): value is SchemaObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const MALFORMED_URI = 'URI malformed';

// Ajv builds the path of a subschema with `encodeURIComponent`, which throws
// for a key with a lone surrogate, so Ajv does not compile such a schema.
function escapeFragment(key: string, pointer: string): string {
  try {
    return encodeURIComponent(key.replace(/~/g, '~0').replace(/\//g, '~1'));
  } catch {
    throw new Failure('compile', MALFORMED_URI, pointer);
  }
}

function child(location: Location, ...keys: string[]): Location {
  let { path, pointer } = location;
  for (const key of keys) {
    pointer += `/${encodePointer(key)}`;
    path += `/${escapeFragment(key, pointer)}`;
  }
  return { ...location, path, pointer };
}

/** A location whose data is not the data of the enclosing schema. */
function childData(location: Location, ...keys: string[]): Location {
  return {
    ...child(location, ...keys),
    dataTypes: [],
    definedProperties: new Set()
  };
}

function compilePattern(pattern: string, flags: string, path: string): RegExp {
  try {
    return new RegExp(pattern, flags);
  } catch (error) {
    throw new Failure(
      'compile',
      error instanceof Error ? error.message : String(error),
      path
    );
  }
}

// `new URL` takes an absolute base only, so a relative base is resolved under
// this root, which is removed from the result.
const RELATIVE_ORIGIN = 'http://relative.invalid';
const RELATIVE_ROOT = `${RELATIVE_ORIGIN}/-/`;

function resolveId(id: string, baseId: string): string {
  if (baseId === '') {
    return id;
  }
  try {
    return new URL(id, baseId).href;
  } catch {
    try {
      const { href } = new URL(id, new URL(baseId, RELATIVE_ROOT));
      const prefix = [RELATIVE_ROOT, RELATIVE_ORIGIN].find(candidate =>
        href.startsWith(candidate)
      );
      return prefix === undefined ? href : href.slice(prefix.length);
    } catch {
      return id;
    }
  }
}

function ambiguous(reference: string, path: string): Failure {
  return new Failure(
    'ref',
    `reference "${reference}" resolves to more than one schema`,
    path
  );
}

function collectIds(
  schema: unknown,
  pointer: string,
  scope: ResourceScope,
  context: WalkContext
): void {
  if (!isSchemaObject(schema)) {
    return;
  }
  let own = scope;
  if (schema !== context.root) {
    if (typeof schema['$id'] === 'string') {
      const resourceId = resolveId(
        schema['$id'].replace(/#$/, ''),
        scope.resourceId
      );
      if (context.ids.has(resourceId)) {
        throw ambiguous(resourceId, `${pointer}/$id`);
      }
      context.ids.set(resourceId, schema);
      own = { resourceId };
    }
    for (const keyword of ['$anchor', '$dynamicAnchor']) {
      const anchor = schema[keyword];
      if (typeof anchor !== 'string') {
        continue;
      }
      if (!ANCHOR_PATTERN.test(anchor)) {
        throw new Failure(
          'compile',
          `invalid anchor "${anchor}"`,
          `${pointer}/${keyword}`
        );
      }
      let anchors = context.anchors.get(own.resourceId);
      if (!anchors) {
        anchors = new Map();
        context.anchors.set(own.resourceId, anchors);
      }
      if (anchors.has(anchor)) {
        throw ambiguous(`${own.resourceId}#${anchor}`, `${pointer}/${keyword}`);
      }
      anchors.set(anchor, schema);
    }
  }
  if (!context.scopes.has(schema)) {
    context.scopes.set(schema, own);
    context.pointers.set(schema, pointer);
  }
  for (const [keyword, value] of Object.entries(schema)) {
    const at = `${pointer}/${encodePointer(keyword)}`;
    if (Array.isArray(value)) {
      if (ID_SCHEMA_LIST_KEYWORDS.has(keyword)) {
        value.forEach((item, index) =>
          collectIds(item, `${at}/${index}`, own, context)
        );
      }
    } else if (isSchemaObject(value)) {
      if (ID_SCHEMA_MAP_KEYWORDS.has(keyword)) {
        for (const [key, item] of Object.entries(value)) {
          collectIds(item, `${at}/${encodePointer(key)}`, own, context);
        }
      } else if (!ID_VALUE_KEYWORDS.has(keyword)) {
        collectIds(value, at, own, context);
      }
    }
  }
}

const INCOMPLETE_PERCENT_ENCODING = /%(?![0-9A-Fa-f]{2})/;

// Ajv decodes each part with `decodeURIComponent`. Bytes that are
// percent-encoded correctly but are not UTF-8 make it throw.
function decodePointerPart(part: string): string {
  let decoded: string;
  try {
    decoded = decodeURIComponent(part);
  } catch (error) {
    if (INCOMPLETE_PERCENT_ENCODING.test(part)) {
      throw error;
    }
    throw new Failure('compile', MALFORMED_URI, '#');
  }
  return decoded.replace(/~1/g, '/').replace(/~0/g, '~');
}

// For a pointer this library wrote, which may hold an encoded lone surrogate.
function decodeOwnPointerPart(part: string): string {
  return (decodeURIComponentTotal(part) ?? part)
    .replace(/~1/g, '/')
    .replace(/~0/g, '~');
}

// Ajv resolves a `$ref`, and the `$id` of its target, with a URI parser that
// throws for a reference it cannot parse.
function malformedUri(reference: string): string | null {
  if (INCOMPLETE_PERCENT_ENCODING.test(reference)) {
    return 'URI contains malformed percent-encoding.';
  }
  try {
    new URL(reference, RELATIVE_ROOT);
    return null;
  } catch {
    return 'URI host is malformed.';
  }
}

function resolvePointer(
  target: unknown,
  pointer: string,
  decode = decodePointerPart
): unknown {
  if (pointer === '') {
    return target;
  }
  let node = target;
  for (const part of pointer.slice(1).split('/')) {
    if (typeof node !== 'object' || node === null) {
      return undefined;
    }
    const key = decode(part);
    node = Object.hasOwn(node, key) ? (node as SchemaObject)[key] : undefined;
  }
  return node;
}

function resolveRef(ref: string, context: WalkContext): unknown {
  const hashIndex = ref.indexOf('#');
  const base = hashIndex === -1 ? ref : ref.slice(0, hashIndex);
  const fragment = hashIndex === -1 ? '' : ref.slice(hashIndex + 1);
  const resourceId = resolveId(base, context.resourceId);
  const isRoot = resourceId === resolveId('', context.rootId);
  const resource = isRoot ? context.root : context.ids.get(resourceId);
  if (resource === undefined) {
    return undefined;
  }
  if (fragment === '' || fragment.startsWith('/')) {
    try {
      return resolvePointer(resource, fragment);
    } catch (error) {
      if (error instanceof Failure) {
        throw error;
      }
      return undefined;
    }
  }
  return context.anchors
    .get(isRoot ? context.rootId : resourceId)
    ?.get(fragment);
}

function hasRef(schema: unknown): boolean {
  if (Array.isArray(schema)) {
    return schema.some(hasRef);
  }
  return (
    isSchemaObject(schema) &&
    Object.entries(schema).some(
      ([keyword, value]) => REF_KEYWORDS.has(keyword) || hasRef(value)
    )
  );
}

function schemaTypes(schema: SchemaObject, location: Location): string[] {
  const declared = schema['type'];
  const types = Array.isArray(declared)
    ? declared.filter((type): type is string => typeof type === 'string')
    : typeof declared === 'string'
      ? [declared]
      : [];
  const nullable = schema['nullable'];
  if (types.includes('null')) {
    if (nullable === false) {
      throw new Failure(
        'compile',
        'type: null contradicts nullable: false',
        `${location.pointer}/nullable`
      );
    }
    return types;
  }
  if (types.length === 0 && nullable !== undefined) {
    throw new Failure(
      'compile',
      '"nullable" cannot be used without "type"',
      `${location.pointer}/nullable`
    );
  }
  return nullable === true ? [...types, 'null'] : types;
}

function includesType(types: readonly string[], type: string): boolean {
  return (
    types.includes(type) || (type === 'integer' && types.includes('number'))
  );
}

function checkStrictTypes(
  schema: SchemaObject,
  types: readonly string[],
  location: Location,
  context: WalkContext
): readonly string[] {
  const fail = (message: string, keyword: string) =>
    new Failure(
      'strictTypes',
      `strict mode: ${message} at "${location.base}${location.path}" (strictTypes)`,
      `${location.pointer}/${keyword}`
    );
  let dataTypes = location.dataTypes;
  if (types.length > 0) {
    if (dataTypes.length === 0) {
      dataTypes = types;
    } else {
      const outer = dataTypes;
      for (const type of types) {
        if (!includesType(outer, type)) {
          throw fail(
            `type "${type}" not allowed by context "${outer.join(',')}"`,
            'type'
          );
        }
      }
      dataTypes = outer.flatMap(type => {
        if (includesType(types, type)) {
          return [type];
        }
        return types.includes('integer') && type === 'number'
          ? ['integer']
          : [];
      });
    }
  }
  if (
    !context.allowUnionTypes &&
    types.length > 1 &&
    !(types.length === 2 && types.includes('null'))
  ) {
    throw fail('use allowUnionTypes to allow union type keyword', 'type');
  }
  for (const [keyword, keywordTypes] of KEYWORD_DATA_TYPES) {
    if (schema[keyword] === undefined) {
      continue;
    }
    const applies = keywordTypes.some(
      type =>
        dataTypes.includes(type) ||
        (type === 'number' && dataTypes.includes('integer'))
    );
    if (!applies) {
      throw fail(
        `missing type "${keywordTypes.join(',')}" for keyword "${keyword}"`,
        keyword
      );
    }
  }
  return dataTypes;
}

function checkUnknownKeywords(
  schema: SchemaObject,
  pointer: string,
  context: WalkContext
): void {
  if (!context.strict) {
    return;
  }
  for (const keyword in schema) {
    if (!strictKeywordSet.has(keyword) && !(keyword in context.keywords)) {
      throw new Failure(
        'unknownKeyword',
        `strict mode: unknown keyword: "${keyword}"`,
        `${pointer}/${encodePointer(keyword)}`
      );
    }
  }
}

function hasRules(
  schema: SchemaObject,
  context: WalkContext,
  ignoreRef = false
): boolean {
  for (const keyword in schema) {
    if (ignoreRef && keyword === '$ref') {
      continue;
    }
    if (RULE_KEYWORDS.has(keyword) || context.keywords[keyword]) {
      return true;
    }
  }
  return false;
}

/**
 * Whether a subschema accepts every value. Such a subschema is not checked
 * any further, except for unknown keywords.
 */
function alwaysValid(
  schema: unknown,
  location: Location,
  context: WalkContext
): boolean {
  if (!isSchemaObject(schema)) {
    return schema !== false;
  }
  if (Object.keys(schema).length === 0) {
    return true;
  }
  checkUnknownKeywords(schema, location.pointer, context);
  return !hasRules(schema, context);
}

function walkUnlessAlwaysValid(
  schema: unknown,
  location: Location,
  context: WalkContext
): void {
  if (!alwaysValid(schema, location, context)) {
    walkSchema(schema, location, context);
  }
}

function ownKeys(map: unknown): string[] {
  return isSchemaObject(map)
    ? Object.keys(map).filter(key => key !== '__proto__')
    : [];
}

function hasValueType(value: unknown, type: StrictKeywordType): boolean {
  switch (type) {
    case 'array':
      return Array.isArray(value);
    case 'object':
      return isSchemaObject(value);
    default:
      return typeof value === type;
  }
}

// A reference to an anchor. Ajv compiles its target on its own, so a cycle
// through it ends the validation and not the compilation.
const PLAIN_NAME_REF = /#[^/]/;

// The text of the error that Ajv's compilation ends with.
const REF_CYCLE = 'Maximum call stack size exceeded';

/**
 * Whether a reference target leads back to itself through schemas that hold
 * a `$ref` and no other rule. Such a reference makes no progress: no instance
 * can be checked against it. Ajv resolves each of these schemas to the target
 * of its `$ref`, so its compilation does not end.
 */
function refCycle(target: unknown, context: WalkContext): boolean {
  const seen = new Set<unknown>();
  const referring = context.resourceId;
  let next = target;
  try {
    while (
      isSchemaObject(next) &&
      next !== context.root &&
      typeof next['$ref'] === 'string' &&
      !PLAIN_NAME_REF.test(next['$ref']) &&
      !hasRules(next, context, true)
    ) {
      if (seen.has(next)) {
        return true;
      }
      seen.add(next);
      context.resourceId = context.scopes.get(next)?.resourceId ?? referring;
      next = resolveRef(next['$ref'], context);
    }
  } catch {
    // The walk reports a reference that does not resolve.
  } finally {
    context.resourceId = referring;
  }
  return false;
}

function checkRef(
  schema: SchemaObject,
  location: Location,
  context: WalkContext
): void {
  const ref = schema['$ref'];
  if (typeof ref !== 'string') {
    return;
  }
  if ((ref === '#' || ref === '#/') && context.resourceId === context.rootId) {
    return;
  }
  const refPath = `${location.pointer}/$ref`;
  const malformedRef = malformedUri(ref);
  if (malformedRef) {
    throw new Failure('compile', malformedRef, refPath);
  }
  const target = resolveRef(ref, context);
  if (isSchemaObject(target) && target !== context.root) {
    const malformedId =
      typeof target['$id'] === 'string' && malformedUri(target['$id']);
    if (malformedId) {
      throw new Failure('compile', malformedId, refPath);
    }
  }
  if (target === undefined) {
    throw new Failure(
      'ref',
      `can't resolve reference ${ref} from id ${context.resourceId || '#'}`,
      `${location.pointer}/$ref`
    );
  }
  if (refCycle(target, context)) {
    throw new Failure('compile', REF_CYCLE, refPath);
  }
  const pointer =
    context.pointers.get(target) ??
    (ref.startsWith('#/') && context.resourceId === context.rootId
      ? ref
      : `${location.pointer}/$ref`);
  if (Array.isArray(target)) {
    if (target.length > 0 && context.strict) {
      throw new Failure(
        'unknownKeyword',
        'strict mode: unknown keyword: "0"',
        pointer
      );
    }
    return;
  }
  // A target's own references resolve against the schema resource it is
  // defined in.
  const walkTarget = (targetLocation: Location): void => {
    const referring = context.resourceId;
    context.resourceId = context.scopes.get(target)?.resourceId ?? referring;
    try {
      walkSchema(target, targetLocation, context);
    } finally {
      context.resourceId = referring;
    }
  };
  // A target that holds no reference is checked in place of each `$ref` to
  // it, so the properties it defines count for the referring schema's
  // `required`.
  if (!hasRef(target)) {
    walkTarget({
      path: ref,
      base: location.base,
      pointer,
      dataTypes: [],
      definedProperties: location.definedProperties
    });
    return;
  }
  if (context.compiled.has(target)) {
    return;
  }
  context.compiled.add(target);
  walkTarget({
    path: '#',
    base: context.scopes.get(target)?.resourceId ?? context.resourceId,
    pointer,
    dataTypes: [],
    definedProperties: new Set()
  });
}

function checkUntypedKeywords(
  schema: SchemaObject,
  location: Location,
  context: WalkContext
): void {
  // A schema with a dynamic anchor is also checked on its own, without the
  // types of the schemas around it.
  if (
    typeof schema['$dynamicAnchor'] === 'string' &&
    location.path !== '#' &&
    !context.compiled.has(schema)
  ) {
    context.compiled.add(schema);
    walkSchema(
      schema,
      {
        path: '#',
        base: context.rootId,
        pointer: location.pointer,
        dataTypes: [],
        definedProperties: new Set()
      },
      context
    );
  }
  const dynamicRef = schema['$dynamicRef'];
  if (typeof dynamicRef === 'string' && !dynamicRef.startsWith('#')) {
    throw new Failure(
      'compile',
      '"$dynamicRef" only supports hash fragment reference',
      `${location.pointer}/$dynamicRef`
    );
  }
  const recursiveAnchor = schema['$recursiveAnchor'];
  if (recursiveAnchor !== undefined && typeof recursiveAnchor !== 'boolean') {
    throw new Failure(
      'compile',
      '$recursiveAnchor value must be ["boolean"]',
      `${location.pointer}/$recursiveAnchor`
    );
  }
  if (schema['id'] !== undefined) {
    throw new Failure(
      'compile',
      'NOT SUPPORTED: keyword "id", use "$id" for schema ID',
      `${location.pointer}/id`
    );
  }
  checkRef(schema, location, context);
  const nullable = schema['nullable'];
  if (nullable !== undefined && typeof nullable !== 'boolean') {
    throw new Failure(
      'compile',
      'nullable value must be ["boolean"]',
      `${location.pointer}/nullable`
    );
  }
  if (Array.isArray(schema['enum']) && schema['enum'].length === 0) {
    throw new Failure(
      'compile',
      'enum must have non-empty array',
      `${location.pointer}/enum`
    );
  }
  if (schema['not'] !== undefined) {
    walkUnlessAlwaysValid(schema['not'], child(location, 'not'), context);
  }
  const anyOf = schema['anyOf'];
  if (Array.isArray(anyOf)) {
    anyOf.some((branch, index) =>
      alwaysValid(branch, child(location, 'anyOf', `${index}`), context)
    );
    anyOf.forEach((branch, index) =>
      walkSchema(branch, child(location, 'anyOf', `${index}`), context)
    );
  }
  for (const keyword of ['oneOf', 'allOf']) {
    const branches = schema[keyword];
    if (Array.isArray(branches)) {
      branches.forEach((branch, index) =>
        walkUnlessAlwaysValid(
          branch,
          child(location, keyword, `${index}`),
          context
        )
      );
    }
  }
  if (schema['if'] !== undefined) {
    if (
      context.strict &&
      schema['then'] === undefined &&
      schema['else'] === undefined
    ) {
      throw new Failure(
        'ignoredKeyword',
        'strict mode: "if" without "then" and "else" is ignored',
        `${location.pointer}/if`
      );
    }
    // `if` only matters beside a `then` or `else` that can fail.
    const branches = ['then', 'else'].filter(
      keyword =>
        schema[keyword] !== undefined &&
        !alwaysValid(schema[keyword], child(location, keyword), context)
    );
    if (branches.length > 0) {
      for (const keyword of ['if', ...branches]) {
        walkSchema(schema[keyword], child(location, keyword), context);
      }
    }
  } else if (context.strict) {
    for (const keyword of ['then', 'else']) {
      if (schema[keyword] !== undefined) {
        throw new Failure(
          'ignoredKeyword',
          `strict mode: "${keyword}" without "if" is ignored`,
          `${location.pointer}/${keyword}`
        );
      }
    }
  }
  for (const [keyword, types] of Object.entries(context.keywords)) {
    const value = schema[keyword];
    if (
      types &&
      value !== undefined &&
      !types.some(type => hasValueType(value, type))
    ) {
      throw new Failure(
        'compile',
        `${keyword} value must be ${JSON.stringify(types)}`,
        `${location.pointer}/${encodePointer(keyword)}`
      );
    }
  }
}

function checkFormat(
  schema: SchemaObject,
  location: Location,
  context: WalkContext
): void {
  const format = schema['format'];
  if (
    context.strict &&
    typeof format === 'string' &&
    !context.formats.has(format)
  ) {
    throw new Failure(
      'unknownFormat',
      `unknown format "${format}" ignored in schema at path "${location.path}"`,
      `${location.pointer}/format`
    );
  }
}

function checkStringKeywords(schema: SchemaObject, location: Location): void {
  if (typeof schema['pattern'] === 'string') {
    compilePattern(schema['pattern'], 'u', `${location.pointer}/pattern`);
  }
  const format = schema['format'];
  for (const keyword of FORMAT_LIMIT_KEYWORDS) {
    if (schema[keyword] === undefined) {
      continue;
    }
    const path = `${location.pointer}/${keyword}`;
    if (!Object.hasOwn(schema, 'format')) {
      throw new Failure(
        'compile',
        `parent schema must have dependencies of ${keyword}: format`,
        path
      );
    }
    if (typeof schema[keyword] !== 'string') {
      throw new Failure('compile', `${keyword} value must be ["string"]`, path);
    }
    // A format from the options has no order: a limit on it has no effect.
    if (
      typeof format === 'string' &&
      strictFormats.includes(format) &&
      !FORMATS_WITH_ORDER.has(format)
    ) {
      throw new Failure(
        'compile',
        `"${keyword}": format "${format}" does not define "compare" function`,
        path
      );
    }
  }
}

function checkArrayKeywords(
  schema: SchemaObject,
  location: Location,
  context: WalkContext
): void {
  const prefixItems = schema['prefixItems'];
  const items = schema['items'];
  const contains = schema['contains'];
  if (Array.isArray(prefixItems)) {
    const length = prefixItems.length;
    const isFullTuple =
      length === schema['minItems'] &&
      (length === schema['maxItems'] || items === false);
    if (context.strict && !isFullTuple) {
      throw new Failure(
        'strictTuples',
        `strict mode: "prefixItems" is ${length}-tuple, but minItems or maxItems/items are not specified or different at path "${location.path}"`,
        `${location.pointer}/prefixItems`
      );
    }
    prefixItems.forEach((item, index) =>
      walkUnlessAlwaysValid(
        item,
        childData(location, 'prefixItems', `${index}`),
        context
      )
    );
  }
  if (items !== undefined) {
    walkUnlessAlwaysValid(items, childData(location, 'items'), context);
  }
  if (contains !== undefined) {
    const maxContains = schema['maxContains'];
    const minContains =
      typeof schema['minContains'] === 'number' ? schema['minContains'] : 1;
    // In both cases `contains` is not evaluated.
    const ignored = maxContains === undefined && minContains === 0;
    const impossible =
      typeof maxContains === 'number' && minContains > maxContains;
    if (context.strict && ignored) {
      throw new Failure(
        'ignoredKeyword',
        'strict mode: "minContains" == 0 without "maxContains": "contains" keyword ignored',
        `${location.pointer}/contains`
      );
    }
    if (context.strict && impossible) {
      throw new Failure(
        'strictSchema',
        'strict mode: "minContains" > "maxContains" is always invalid',
        `${location.pointer}/minContains`
      );
    }
    if (!ignored && !impossible) {
      walkUnlessAlwaysValid(contains, childData(location, 'contains'), context);
    }
  } else if (context.strict) {
    for (const keyword of ['maxContains', 'minContains']) {
      if (schema[keyword] !== undefined) {
        throw new Failure(
          'ignoredKeyword',
          `strict mode: "${keyword}" without "contains" is ignored`,
          `${location.pointer}/${keyword}`
        );
      }
    }
  }
  // `items` leaves no item unevaluated.
  if (schema['unevaluatedItems'] !== undefined && items === undefined) {
    walkUnlessAlwaysValid(
      schema['unevaluatedItems'],
      childData(location, 'unevaluatedItems'),
      context
    );
  }
}

function checkObjectKeywords(
  schema: SchemaObject,
  location: Location,
  context: WalkContext
): void {
  const properties = isSchemaObject(schema['properties'])
    ? schema['properties']
    : {};
  const patternProperties = isSchemaObject(schema['patternProperties'])
    ? schema['patternProperties']
    : {};
  const propertyKeys = ownKeys(properties);
  const patterns = ownKeys(patternProperties);
  const additionalProperties = schema['additionalProperties'];

  if (context.strict && Array.isArray(schema['required'])) {
    for (const key of schema['required']) {
      if (
        typeof key === 'string' &&
        (!Object.hasOwn(properties, key) || properties[key] === undefined) &&
        !location.definedProperties.has(key)
      ) {
        throw new Failure(
          'strictRequired',
          `strict mode: required property "${key}" is not defined at "${location.base}${location.path}" (strictRequired)`,
          `${location.pointer}/required`
        );
      }
    }
  }
  if (schema['propertyNames'] !== undefined) {
    const names = childData(location, 'propertyNames');
    if (!alwaysValid(schema['propertyNames'], names, context)) {
      walkSchema(
        schema['propertyNames'],
        { ...names, dataTypes: ['string'] },
        context
      );
    }
  }
  if (additionalProperties !== undefined) {
    const additional = childData(location, 'additionalProperties');
    if (!alwaysValid(additionalProperties, additional, context)) {
      for (const pattern of patterns) {
        compilePattern(
          pattern,
          'u',
          child(location, 'patternProperties', pattern).pointer
        );
      }
      walkSchema(additionalProperties, additional, context);
    }
  }
  if (isSchemaObject(schema['dependencies'])) {
    for (const key of ownKeys(schema['dependencies'])) {
      const dependency = schema['dependencies'][key];
      if (!Array.isArray(dependency)) {
        walkUnlessAlwaysValid(
          dependency,
          child(location, 'dependencies', key),
          context
        );
      }
    }
  }

  for (const key of propertyKeys) {
    location.definedProperties.add(key);
  }
  const checkedProperties = propertyKeys.filter(
    key =>
      !alwaysValid(
        properties[key],
        childData(location, 'properties', key),
        context
      )
  );
  for (const key of checkedProperties) {
    walkSchema(
      properties[key],
      childData(location, 'properties', key),
      context
    );
  }

  const checkedPatterns = patterns.filter(
    pattern =>
      !alwaysValid(
        patternProperties[pattern],
        childData(location, 'patternProperties', pattern),
        context
      )
  );
  // `additionalProperties` leaves no property unevaluated, so patterns whose
  // schemas accept every value have no effect.
  if (checkedPatterns.length > 0 || additionalProperties === undefined) {
    for (const pattern of patterns) {
      const patternLocation = childData(location, 'patternProperties', pattern);
      if (context.strict && propertyKeys.length > 0) {
        const matcher = compilePattern(pattern, '', patternLocation.pointer);
        const matching = propertyKeys.find(key => matcher.test(key));
        if (matching !== undefined) {
          throw new Failure(
            'strictSchema',
            `strict mode: property ${matching} matches pattern ${pattern} (use allowMatchingProperties)`,
            patternLocation.pointer
          );
        }
      }
      compilePattern(pattern, 'u', patternLocation.pointer);
      if (checkedPatterns.includes(pattern)) {
        walkSchema(patternProperties[pattern], patternLocation, context);
      }
    }
  }

  if (isSchemaObject(schema['dependentSchemas'])) {
    for (const key of ownKeys(schema['dependentSchemas'])) {
      walkUnlessAlwaysValid(
        schema['dependentSchemas'][key],
        child(location, 'dependentSchemas', key),
        context
      );
    }
  }
  if (
    schema['unevaluatedProperties'] !== undefined &&
    additionalProperties === undefined
  ) {
    walkUnlessAlwaysValid(
      schema['unevaluatedProperties'],
      childData(location, 'unevaluatedProperties'),
      context
    );
  }
}

function walkSchema(
  schema: unknown,
  location: Location,
  context: WalkContext
): void {
  if (!isSchemaObject(schema)) {
    return;
  }
  if (typeof schema['$id'] === 'string' && schema !== context.root) {
    const resourceId = resolveId(
      schema['$id'].replace(/#$/, ''),
      context.resourceId
    );
    if (resourceId !== context.resourceId) {
      const outer = context.resourceId;
      context.resourceId = resourceId;
      try {
        walkResource(schema, location, context);
      } finally {
        context.resourceId = outer;
      }
      return;
    }
  }
  walkResource(schema, location, context);
}

function walkResource(
  schema: SchemaObject,
  location: Location,
  context: WalkContext
): void {
  checkUnknownKeywords(schema, location.pointer, context);
  if (!hasRules(schema, context)) {
    return;
  }
  const types = schemaTypes(schema, location);
  if (typeof schema['$ref'] === 'string' && !hasRules(schema, context, true)) {
    checkRef(schema, location, context);
    return;
  }
  const here: Location = {
    ...location,
    dataTypes: context.strict
      ? checkStrictTypes(schema, types, location, context)
      : location.dataTypes
  };
  checkUntypedKeywords(schema, here, context);
  checkFormat(schema, here, context);
  checkStringKeywords(schema, here);
  checkArrayKeywords(schema, here, context);
  checkObjectKeywords(schema, here, context);
}

let metaLookup: Record<string, Schema | boolean> | undefined;

// The meta-schema's `format` annotations are not asserted: an invalid
// `pattern`, for example, is reported by the rules instead.
function withoutFormats(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(withoutFormats);
  }
  if (!isSchemaObject(node)) {
    return node;
  }
  return Object.fromEntries(
    Object.entries(node)
      .filter(([key, value]) => key !== 'format' || typeof value !== 'string')
      .map(([key, value]) => [key, withoutFormats(value)])
  );
}

function getMetaLookup(): Record<string, Schema | boolean> {
  if (!metaLookup) {
    metaLookup = Object.create(null) as Record<string, Schema | boolean>;
    for (const schema of metaSchema2020) {
      dereference(withoutFormats(schema) as Schema, metaLookup);
    }
  }
  return metaLookup;
}

// `validate` throws on an `undefined` value. In a schema it means the same
// as a missing key.
function withoutUndefined(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(withoutUndefined);
  }
  if (!isSchemaObject(node)) {
    return node;
  }
  return Object.fromEntries(
    Object.entries(node)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, withoutUndefined(value)])
  );
}

// Keywords whose error only says that a subschema failed.
const WRAPPER_KEYWORDS = new Set([
  '$ref',
  '$dynamicRef',
  'properties',
  'patternProperties',
  'additionalProperties',
  'unevaluatedProperties',
  'propertyNames',
  'dependentSchemas',
  'dependencies',
  'items',
  'prefixItems',
  'unevaluatedItems',
  'contains',
  'allOf',
  'anyOf',
  'oneOf',
  'if',
  'then',
  'else'
]);

/** The value of the meta-schema keyword at an error's `keywordLocation`. */
function metaKeywordValue(keywordLocation: string): unknown {
  const lookup = getMetaLookup();
  let node: unknown = lookup[META_SCHEMA_ID];
  for (const part of keywordLocation.split('/').slice(1)) {
    if (!isSchemaObject(node) && !Array.isArray(node)) {
      return undefined;
    }
    const key = decodeURIComponent(part)
      .replace(/~1/g, '/')
      .replace(/~0/g, '~');
    const value: unknown = (node as SchemaObject)[key];
    if (key === '$dynamicRef' && typeof value === 'string') {
      node = lookup[META_SCHEMA_ID];
    } else if (key === '$ref' && typeof value === 'string') {
      node = lookup[(node as Schema).__absolute_ref__ ?? value];
    } else {
      node = value;
    }
  }
  return node;
}

function duplicateItems(items: unknown, hashed: boolean): string {
  const list = Array.isArray(items) ? items : [];
  if (hashed) {
    const seen = new Map<unknown, number>();
    for (let i = list.length - 1; i >= 0; i--) {
      const j = seen.get(list[i]);
      if (j !== undefined) {
        return `${j} and ${i}`;
      }
      seen.set(list[i], i);
    }
  }
  for (let i = list.length - 1; i >= 0; i--) {
    for (let j = i - 1; j >= 0; j--) {
      if (JSON.stringify(list[i]) === JSON.stringify(list[j])) {
        return `${j} and ${i}`;
      }
    }
  }
  return '';
}

function metaMessage(unit: OutputUnit, schema: unknown): string {
  const value = metaKeywordValue(unit.keywordLocation);
  switch (unit.keyword) {
    case 'type':
      return `must be ${Array.isArray(value) ? value.join(',') : value}`;
    case 'enum':
      return 'must be equal to one of the allowed values';
    case 'const':
      return 'must be equal to constant';
    case 'minimum':
      return `must be >= ${value}`;
    case 'exclusiveMinimum':
      return `must be > ${value}`;
    case 'minItems':
      return `must NOT have fewer than ${value} items`;
    case 'pattern':
      return `must match pattern "${value}"`;
    case 'uniqueItems': {
      const items = resolvePointer(
        schema,
        unit.instanceLocation.slice(1),
        decodeOwnPointerPart
      );
      const hashed = !unit.instanceLocation.endsWith('/type');
      return `must NOT have duplicate items (items ## ${duplicateItems(items, hashed)} are identical)`;
    }
    case 'anyOf':
      return 'must match a schema in anyOf';
    default:
      return unit.error.charAt(0).toLowerCase() + unit.error.slice(1, -1);
  }
}

function metaSchemaFailure(schema: unknown): Failure | null {
  const lookup = getMetaLookup();
  const instance = withoutUndefined(schema);
  const { valid, errors } = validate(
    instance,
    lookup[META_SCHEMA_ID]!,
    '2020-12',
    lookup,
    false
  );
  if (valid) {
    return null;
  }
  const unit =
    errors.find(({ keyword }) => !WRAPPER_KEYWORDS.has(keyword)) ??
    errors[errors.length - 1];
  if (!unit) {
    return new Failure('schema', 'schema is invalid', '#');
  }
  const location = unit.instanceLocation.slice(1);
  const dataPath = decodeURIComponentTotal(location) ?? location;
  return new Failure(
    'schema',
    `schema is invalid: data${dataPath} ${metaMessage(unit, schema)}`,
    unit.instanceLocation,
    firstAjvError(instance, lookup[META_SCHEMA_ID]!, lookup) ?? undefined
  );
}

/** Throws for a `$schema` that does not name the draft 2020-12 meta-schema. */
function checkDeclaredMetaSchema(root: SchemaObject): void {
  const metaId = root['$schema'];
  if (metaId !== undefined && typeof metaId !== 'string') {
    throw new Failure('schema', '$schema must be a string', '#/$schema');
  }
  if (metaId !== undefined && metaId.replace(/#$/, '') !== META_SCHEMA_ID) {
    throw new Failure(
      'schema',
      `no schema with key or ref "${metaId}"`,
      '#/$schema'
    );
  }
}

function check(schema: unknown, options: StrictOptions, strict: boolean): void {
  if (typeof schema === 'boolean') {
    return;
  }
  if (typeof schema !== 'object' || schema === null) {
    throw new Failure('schema', 'schema must be object or boolean', '#');
  }
  const root = schema as SchemaObject;
  const rootId =
    typeof root['$id'] === 'string' ? root['$id'].replace(/#$/, '') : '';
  const keywords: KeywordTypes = Object.create(null);
  for (const [keyword, types] of Object.entries(options.keywords ?? {})) {
    keywords[keyword] =
      types === true ? undefined : typeof types === 'string' ? [types] : types;
  }
  const context: WalkContext = {
    root,
    rootId,
    resourceId: rootId,
    strict,
    allowUnionTypes: options.allowUnionTypes === true,
    keywords,
    formats: new Set([...strictFormats, ...(options.formats ?? [])]),
    ids: new Map(),
    anchors: new Map(),
    scopes: new Map(),
    pointers: new Map(),
    compiled: new Set([root])
  };
  if (!Array.isArray(schema)) {
    collectIds(root, '#', { resourceId: rootId }, context);
    if (rootId !== '' && context.ids.has(resolveId('', rootId))) {
      throw new Failure(
        'ref',
        `schema with key or id "${rootId}" already exists`,
        '#/$id'
      );
    }
    checkDeclaredMetaSchema(root);
  }
  const invalid = metaSchemaFailure(schema);
  if (invalid) {
    throw invalid;
  }
  walkSchema(
    root,
    {
      path: '#',
      base: rootId,
      pointer: '#',
      dataTypes: [],
      definedProperties: new Set()
    },
    context
  );
}

function run(
  schema: unknown,
  options: StrictOptions,
  strict: boolean
): StrictError | null {
  try {
    check(schema, options, strict);
    return null;
  } catch (error) {
    if (error instanceof Failure) {
      return error.toError();
    }
    throw error;
  }
}

/**
 * Checks that a draft 2020-12 schema follows the restrictions of Ajv's strict
 * mode, so that a mistake in the schema is reported instead of being ignored.
 * Returns the first error, or `null` for a schema that passes.
 *
 * The schema must be valid against the meta-schema, use only known keywords
 * and formats, declare the `type` its keywords apply to, define the
 * properties it requires, describe tuples of a fixed length, and hold only
 * references that resolve within the schema.
 */
export function checkSchemaStrict(
  schema: unknown,
  options: StrictOptions = {}
): StrictError | null {
  return run(schema, options, true);
}

/**
 * Checks that a draft 2020-12 schema can be evaluated, as Ajv does when it
 * compiles a schema without strict mode. Returns the first error, or `null`.
 *
 * The whole schema is read, and only three kinds of error are reported:
 * `schema` for a schema that is not valid against the meta-schema, `ref` for a
 * reference that does not resolve within the schema, and `compile` for a
 * keyword that cannot be evaluated, such as a `pattern` that is not a regular
 * expression. What strict mode restricts besides (unknown keywords and
 * formats, keywords without their `type`, undefined required properties, open
 * tuples, ignored keywords) is accepted, and does not hide such an error.
 *
 * Of the options, `keywords` still matters: a keyword with a type must have a
 * value of that type.
 */
export function checkSchema(
  schema: unknown,
  options: StrictOptions = {}
): StrictError | null {
  return run(schema, options, false);
}

/**
 * Checks a schema against the draft 2020-12 meta-schema and nothing else, as
 * Ajv's `validateSchema` does. Returns the first error, of kind `schema`, or
 * `null`.
 *
 * Nothing is resolved or compiled: a `$ref` that leads nowhere, a `pattern`
 * that is not a regular expression and an `$id` used twice all pass. Use
 * {@link checkSchema} to report those too.
 */
export function checkMetaSchema(schema: unknown): StrictError | null {
  try {
    if (typeof schema === 'boolean') {
      return null;
    }
    if (
      typeof schema === 'object' &&
      schema !== null &&
      !Array.isArray(schema)
    ) {
      checkDeclaredMetaSchema(schema as SchemaObject);
    }
    const invalid = metaSchemaFailure(schema);
    if (invalid) {
      throw invalid;
    }
    return null;
  } catch (error) {
    if (error instanceof Failure) {
      return error.toError();
    }
    throw error;
  }
}

/** Like {@link checkSchemaStrict}, but throws the error. */
export function assertSchemaStrict(
  schema: unknown,
  options: StrictOptions = {}
): void {
  const error = checkSchemaStrict(schema, options);
  if (error) {
    throw new StrictModeError(error);
  }
}

/**
 * A draft 2020-12 {@link Validator} whose constructor throws a
 * {@link StrictModeError} for a schema that strict mode rejects.
 */
export class StrictValidator extends Validator {
  constructor(
    schema: Schema | boolean,
    options: StrictOptions = {},
    shortCircuit = true,
    validatorOptions: ValidatorOptions = {}
  ) {
    assertSchemaStrict(schema, options);
    super(schema, '2020-12', shortCircuit, validatorOptions);
  }
}
