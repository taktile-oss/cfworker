// Instances for a schema: a best-effort attempt to satisfy it, and mutations
// of that attempt. Neither is a validator. Their only job is to make sure a
// useful share of the cases is valid and a useful share is invalid.

import { FORMATS, KEYS, NUMBERS, PATTERNS, STRINGS } from './schemas.mjs';

const ROOT_BASE = 'https://example.test/_';
const TYPES = ['null', 'boolean', 'number', 'string', 'array', 'object'];

/** Deterministic generator (mulberry32). */
export function random(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    chance: p => next() < p,
    int: (low, high) => low + Math.floor(next() * (high - low + 1)),
    pick: list => list[Math.floor(next() * list.length)]
  };
}

function isObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function own(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function set(object, key, value) {
  Object.defineProperty(object, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true
  });
}

function clone(v) {
  return v === undefined ? v : JSON.parse(JSON.stringify(v));
}

const subschemaKeywords = [
  'additionalProperties',
  'unevaluatedProperties',
  'propertyNames',
  'items',
  'contains',
  'unevaluatedItems',
  'not',
  'if',
  'then',
  'else'
];
const subschemaLists = ['prefixItems', 'allOf', 'anyOf', 'oneOf'];
const subschemaMaps = [
  '$defs',
  'properties',
  'patternProperties',
  'dependentSchemas'
];

/** Maps every URI a reference can use to its schema and base URI. */
export function index(root) {
  const byUri = new Map();
  const dynamic = new Map();
  const walk = (schema, base, pointer) => {
    if (isObject(schema) && typeof schema.$id === 'string') {
      base = new URL(schema.$id, base).href;
      pointer = '';
    }
    const entry = { schema, base };
    byUri.set(`${base}#${pointer}`, entry);
    if (!isObject(schema)) {
      return;
    }
    if (schema.$anchor) {
      byUri.set(`${base}#${schema.$anchor}`, entry);
    }
    if (schema.$dynamicAnchor) {
      byUri.set(`${base}#${schema.$dynamicAnchor}`, entry);
      const list = dynamic.get(schema.$dynamicAnchor) ?? [];
      list.push(entry);
      dynamic.set(schema.$dynamicAnchor, list);
    }
    const escape = k => k.replace(/~/g, '~0').replace(/\//g, '~1');
    for (const keyword of subschemaKeywords) {
      if (own(schema, keyword)) {
        walk(schema[keyword], base, `${pointer}/${keyword}`);
      }
    }
    for (const keyword of subschemaLists) {
      if (Array.isArray(schema[keyword])) {
        schema[keyword].forEach((sub, i) =>
          walk(sub, base, `${pointer}/${keyword}/${i}`)
        );
      }
    }
    for (const keyword of subschemaMaps) {
      if (isObject(schema[keyword])) {
        for (const [k, sub] of Object.entries(schema[keyword])) {
          walk(sub, base, `${pointer}/${keyword}/${escape(k)}`);
        }
      }
    }
  };
  walk(root, ROOT_BASE, '');
  const resolve = (reference, base) => {
    const url = new URL(reference, base);
    const fragment = decodeURIComponent(url.hash.slice(1));
    url.hash = '';
    return byUri.get(`${url.href}#${fragment}`);
  };
  return { resolve, dynamic };
}

export function randomValue(rng, depth = 0) {
  const roll = rng.next();
  if (depth >= 2 || roll < 0.6) {
    return rng.pick([
      null,
      true,
      false,
      rng.pick(NUMBERS),
      rng.pick(NUMBERS),
      rng.pick(STRINGS),
      rng.pick(STRINGS)
    ]);
  }
  if (roll < 0.8) {
    return Array.from({ length: rng.int(0, 3) }, () =>
      randomValue(rng, depth + 1)
    );
  }
  const object = {};
  for (let i = rng.int(0, 3); i > 0; i--) {
    set(object, rng.pick(KEYS), randomValue(rng, depth + 1));
  }
  return object;
}

function ofType(type, rng, depth) {
  switch (type) {
    case 'null':
      return null;
    case 'boolean':
      return rng.chance(0.5);
    case 'integer':
      return rng.pick(NUMBERS.filter(Number.isInteger));
    case 'number':
      return rng.pick(NUMBERS);
    case 'string':
      return rng.pick(STRINGS);
    case 'array':
      return depth >= 3 ? [] : [randomValue(rng, 2)];
    default:
      return {};
  }
}

/** Cheap check of a property name against the usual `propertyNames` keywords. */
function nameFits(name, schema) {
  if (schema === false) return false;
  if (!isObject(schema)) return true;
  const length = [...name].length;
  if (schema.type !== undefined && ![schema.type].flat().includes('string')) {
    return false;
  }
  if (schema.minLength !== undefined && length < schema.minLength) return false;
  if (schema.maxLength !== undefined && length > schema.maxLength) return false;
  if (
    schema.pattern !== undefined &&
    !new RegExp(schema.pattern, 'u').test(name)
  ) {
    return false;
  }
  if (schema.const !== undefined && schema.const !== name) return false;
  if (schema.enum !== undefined && !schema.enum.includes(name)) return false;
  return true;
}

/**
 * Derives an instance that tries to satisfy every schema in `targets` at once.
 * `targets` holds { schema, base } pairs: the base URI resolves references.
 */
export function derive(lookup, rng, targets, depth = 0) {
  // Collect the schemas that apply to this same instance.
  const applied = [];
  const queue = [...targets];
  for (let steps = 0; queue.length > 0 && steps < 40; steps++) {
    const { schema, base: outer } = queue.shift();
    if (!isObject(schema)) {
      continue;
    }
    const base = schema.$id ? new URL(schema.$id, outer).href : outer;
    applied.push({ schema, base });
    const push = sub => queue.push({ schema: sub, base });
    if (schema.$ref !== undefined) {
      const target = lookup.resolve(schema.$ref, base);
      if (target) queue.push(target);
    }
    if (schema.$dynamicRef !== undefined) {
      const fixed = lookup.resolve(schema.$dynamicRef, base);
      const name = schema.$dynamicRef.split('#')[1];
      const candidates = [fixed, ...(lookup.dynamic.get(name) ?? [])].filter(
        Boolean
      );
      if (candidates.length > 0) queue.push(rng.pick(candidates));
    }
    schema.allOf?.forEach(push);
    if (schema.anyOf) push(rng.pick(schema.anyOf));
    if (schema.oneOf) push(rng.pick(schema.oneOf));
    if (schema.if !== undefined) {
      if (rng.chance(0.5)) {
        push(schema.if);
        if (schema.then !== undefined) push(schema.then);
      } else if (schema.else !== undefined) {
        push(schema.else);
      }
    }
  }

  const all = keyword =>
    applied
      .filter(t => t.schema[keyword] !== undefined)
      .map(t => t.schema[keyword]);

  for (const value of all('const')) {
    if (rng.chance(0.9)) return clone(value);
  }
  for (const values of all('enum')) {
    if (rng.chance(0.9)) return clone(rng.pick(values));
  }

  // Pick a type every `type` keyword allows, preferring one the other
  // keywords say something about.
  let allowed = [...TYPES, 'integer'];
  for (const type of all('type')) {
    const list = [type].flat();
    allowed = allowed.filter(
      t => list.includes(t) || (t === 'integer' && list.includes('number'))
    );
  }
  const has = (...keywords) => keywords.some(k => all(k).length > 0);
  const hinted = [];
  if (
    has(
      'properties',
      'patternProperties',
      'additionalProperties',
      'required',
      'propertyNames',
      'minProperties',
      'maxProperties',
      'dependentRequired',
      'dependentSchemas',
      'unevaluatedProperties',
      'dependencies'
    )
  ) {
    hinted.push('object');
  }
  if (
    has(
      'prefixItems',
      'items',
      'contains',
      'minItems',
      'maxItems',
      'uniqueItems',
      'unevaluatedItems'
    )
  ) {
    hinted.push('array');
  }
  if (
    has(
      'minimum',
      'maximum',
      'exclusiveMinimum',
      'exclusiveMaximum',
      'multipleOf'
    )
  ) {
    hinted.push('number');
  }
  if (has('minLength', 'maxLength', 'pattern', 'format')) {
    hinted.push('string');
  }
  const preferred = hinted.filter(
    t => allowed.includes(t) || (t === 'number' && allowed.includes('integer'))
  );
  let type;
  if (preferred.length > 0 && rng.chance(0.9)) {
    type = rng.pick(preferred);
  } else if (allowed.length > 0) {
    type = rng.pick(allowed);
  } else {
    type = rng.pick(TYPES);
  }
  if (type === 'number' && !allowed.includes('number')) {
    type = 'integer';
  }

  if (type === 'number' || type === 'integer') {
    return deriveNumber(rng, all, type === 'integer');
  }
  if (type === 'string') {
    return deriveString(rng, all);
  }
  if (depth >= 4) {
    return ofType(type, rng, depth);
  }
  if (type === 'array') {
    return deriveArray(lookup, rng, applied, all, depth);
  }
  if (type === 'object') {
    return deriveObject(lookup, rng, applied, all, depth);
  }
  return ofType(type, rng, depth);
}

function deriveNumber(rng, all, integer) {
  const fits = n =>
    all('minimum').every(m => n >= m) &&
    all('maximum').every(m => n <= m) &&
    all('exclusiveMinimum').every(m => n > m) &&
    all('exclusiveMaximum').every(m => n < m) &&
    (!integer || Number.isInteger(n));
  let candidates = NUMBERS;
  const [multipleOf] = all('multipleOf');
  if (multipleOf !== undefined) {
    candidates = [];
    for (let k = -4; k <= 14; k++) {
      candidates.push(Number((k * multipleOf).toFixed(4)));
    }
  } else {
    const bounds = [
      ...all('minimum'),
      ...all('maximum'),
      ...all('exclusiveMinimum'),
      ...all('exclusiveMaximum')
    ];
    candidates = [
      ...candidates,
      ...bounds,
      ...bounds.map(b => b + 1),
      ...bounds.map(b => b - 1)
    ];
  }
  const fitting = candidates.filter(fits);
  return rng.pick(fitting.length > 0 ? fitting : candidates);
}

function deriveString(rng, all) {
  const fits = s => {
    const length = [...s].length;
    return (
      all('minLength').every(m => length >= m) &&
      all('maxLength').every(m => length <= m) &&
      all('pattern').every(p => new RegExp(p, 'u').test(s))
    );
  };
  for (const name of all('format')) {
    if (FORMATS[name]) {
      return rng.pick(rng.chance(0.6) ? FORMATS[name].yes : FORMATS[name].no);
    }
  }
  const candidates = [
    ...STRINGS,
    ...all('pattern').flatMap(p => PATTERNS[p]?.yes ?? [])
  ];
  const fitting = candidates.filter(fits);
  return rng.pick(fitting.length > 0 ? fitting : candidates);
}

function deriveArray(lookup, rng, applied, all, depth) {
  const prefix = Math.max(0, ...all('prefixItems').map(p => p.length));
  let low = Math.max(0, ...all('minItems'));
  let high = Math.min(8, ...all('maxItems'));
  // Where a schema closes the array, stay inside it most of the time.
  for (const { schema } of applied) {
    const covered = schema.prefixItems?.length ?? 0;
    if (
      (schema.items === false ||
        (schema.items === undefined && schema.unevaluatedItems === false)) &&
      rng.chance(0.85)
    ) {
      high = Math.min(high, covered);
    }
  }
  let length = Math.max(low, rng.int(Math.max(0, prefix - 1), prefix + 2));
  length = Math.max(0, Math.min(length, high));

  const elementTargets = i => {
    const targets = [];
    for (const { schema, base } of applied) {
      if (schema.prefixItems && i < schema.prefixItems.length) {
        targets.push({ schema: schema.prefixItems[i], base });
      } else if (schema.items !== undefined) {
        targets.push({ schema: schema.items, base });
      } else if (schema.unevaluatedItems !== undefined) {
        targets.push({ schema: schema.unevaluatedItems, base });
      }
    }
    return targets;
  };

  const array = [];
  for (let i = 0; i < length; i++) {
    array.push(derive(lookup, rng, elementTargets(i), depth + 1));
  }

  for (const { schema, base } of applied) {
    if (schema.contains === undefined) {
      continue;
    }
    const wanted = schema.minContains ?? 1;
    for (let n = 0; n < wanted && n < 3; n++) {
      const i = array.length < high && rng.chance(0.5) ? array.length : n;
      if (i >= high && i >= array.length) {
        break;
      }
      array[i] = derive(
        lookup,
        rng,
        [...elementTargets(i), { schema: schema.contains, base }],
        depth + 1
      );
    }
  }

  if (all('uniqueItems').includes(true)) {
    const seen = new Set();
    return array.filter(item => {
      const text = JSON.stringify(item);
      if (seen.has(text)) return false;
      seen.add(text);
      return true;
    });
  }
  return array;
}

function deriveObject(lookup, rng, applied, all, depth) {
  const closed = applied.some(
    ({ schema }) =>
      schema.additionalProperties === false ||
      schema.unevaluatedProperties === false
  );
  const names = all('propertyNames');
  const allowedName = name => names.every(schema => nameFits(name, schema));

  const required = new Set(all('required').flat());
  const keys = new Set(required);
  for (const properties of all('properties')) {
    for (const [key, schema] of Object.entries(properties)) {
      if (schema !== false && rng.chance(0.6)) keys.add(key);
    }
  }
  // The legacy keyword: bring the key, not what it asks for.
  for (const dependencies of all('dependencies')) {
    for (const key of Object.keys(dependencies)) {
      if (rng.chance(0.7)) keys.add(key);
    }
  }
  if (rng.chance(closed ? 0.08 : 0.3)) {
    keys.add(rng.pick(KEYS));
  }
  const low = Math.max(0, ...all('minProperties'));
  for (let guard = 0; keys.size < low && guard < 20; guard++) {
    const known = all('properties').flatMap(Object.keys);
    keys.add(rng.pick(closed && known.length > 0 ? known : KEYS));
  }
  // Keys that drag in other keys.
  for (let round = 0; round < 3; round++) {
    for (const dependencies of all('dependentRequired')) {
      for (const [key, needs] of Object.entries(dependencies)) {
        if (keys.has(key)) needs.forEach(k => keys.add(k));
      }
    }
  }
  for (const key of [...keys]) {
    if (!required.has(key) && !allowedName(key)) keys.delete(key);
  }
  const high = Math.min(...all('maxProperties'), 8);
  for (const key of [...keys]) {
    if (keys.size <= high) break;
    if (!required.has(key)) keys.delete(key);
  }

  // A key that brings a dependent schema makes that schema apply as well.
  const extra = [];
  for (const { schema, base } of applied) {
    for (const [key, sub] of Object.entries(schema.dependentSchemas ?? {})) {
      if (keys.has(key) && isObject(sub)) extra.push({ schema: sub, base });
    }
  }
  for (const { schema } of extra) {
    (schema.required ?? []).forEach(k => keys.add(k));
  }

  const object = {};
  for (const key of keys) {
    const targets = [];
    for (const { schema, base } of [...applied, ...extra]) {
      let covered = false;
      if (schema.properties && own(schema.properties, key)) {
        targets.push({ schema: schema.properties[key], base });
        covered = true;
      }
      for (const [pattern, sub] of Object.entries(
        schema.patternProperties ?? {}
      )) {
        if (new RegExp(pattern, 'u').test(key)) {
          targets.push({ schema: sub, base });
          covered = true;
        }
      }
      if (!covered && schema.additionalProperties !== undefined) {
        targets.push({ schema: schema.additionalProperties, base });
      } else if (!covered && schema.unevaluatedProperties !== undefined) {
        targets.push({ schema: schema.unevaluatedProperties, base });
      }
    }
    set(object, key, derive(lookup, rng, targets, depth + 1));
  }
  return object;
}

/** Locations inside a value, as paths from the root. */
function paths(value, path = [], out = []) {
  out.push(path);
  if (Array.isArray(value)) {
    value.forEach((item, i) => paths(item, [...path, i], out));
  } else if (isObject(value)) {
    for (const key of Object.keys(value)) {
      paths(value[key], [...path, key], out);
    }
  }
  return out;
}

function change(value, rng) {
  if (typeof value === 'number') {
    return rng.pick([
      value + 1,
      value - 1,
      Number((value + 0.5).toFixed(4)),
      value * 2,
      -value,
      Number((value + 0.1).toFixed(4)),
      String(value)
    ]);
  }
  if (typeof value === 'string') {
    return rng.pick([
      value + rng.pick(['a', 'o', '1', '💩', '-']),
      [...value].slice(1).join(''),
      rng.pick(STRINGS),
      '',
      value.length
    ]);
  }
  if (typeof value === 'boolean') {
    return rng.pick([!value, value ? 1 : 0, null]);
  }
  if (Array.isArray(value)) {
    const copy = clone(value);
    const roll = rng.int(0, 4);
    if (roll === 0 && copy.length > 0) {
      copy.splice(rng.int(0, copy.length - 1), 1);
    } else if (roll === 1 && copy.length > 0) {
      copy.push(clone(rng.pick(copy)));
    } else if (roll === 2) {
      copy.push(randomValue(rng, 1));
    } else if (roll === 3) {
      copy.unshift(randomValue(rng, 1));
    } else {
      copy.reverse();
      if (copy.length < 2) copy.push(randomValue(rng, 2));
    }
    return copy;
  }
  if (isObject(value)) {
    const copy = clone(value);
    const keys = Object.keys(copy);
    const roll = rng.int(0, 3);
    if (roll === 0 && keys.length > 0) {
      delete copy[rng.pick(keys)];
    } else if (roll === 1 && keys.length > 0) {
      const from = rng.pick(keys);
      const moved = copy[from];
      delete copy[from];
      set(copy, rng.pick(KEYS), moved);
    } else {
      set(copy, rng.pick(KEYS), randomValue(rng, 1));
    }
    return copy;
  }
  return randomValue(rng, 1);
}

/** Returns a copy of `value` with one location changed. */
export function mutate(value, rng) {
  const copy = clone(value);
  const path = rng.pick(paths(copy));
  // One time in six, swap the value for one of another type.
  const replace = v =>
    rng.chance(1 / 6) ? randomValue(rng, 1) : change(v, rng);
  if (path.length === 0) {
    return replace(copy);
  }
  let parent = copy;
  for (const step of path.slice(0, -1)) {
    parent = parent[step];
  }
  const last = path[path.length - 1];
  if (Array.isArray(parent)) {
    parent[last] = replace(parent[last]);
  } else {
    set(parent, last, replace(parent[last]));
  }
  return copy;
}

export function instancesFor(schema, seed) {
  const rng = random(seed);
  const lookup = index(schema);
  const targets = [{ schema, base: ROOT_BASE }];
  const first = derive(lookup, rng, targets);
  const second = derive(lookup, rng, targets);
  const candidates = [
    first,
    second,
    mutate(first, rng),
    mutate(second, rng),
    rng.chance(0.5) ? randomValue(rng) : mutate(mutate(first, rng), rng)
  ];
  const seen = new Set();
  return candidates.filter(candidate => {
    const text = JSON.stringify(candidate);
    if (seen.has(text)) return false;
    seen.add(text);
    return true;
  });
}
