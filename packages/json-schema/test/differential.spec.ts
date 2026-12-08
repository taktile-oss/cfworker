import { expect } from 'chai';
import { Schema, Validator } from '../src/index.js';
import disagreementsJson from './differential/disagreements.json';
import fixturesJson from './differential/fixtures.json';

// Verdicts for generated draft 2020-12 schemas and instances, computed offline
// by Python jsonschema and by ajv. Neither can run in this bundle: ajv needs
// `new Function`. See ./differential/README.md.

type Verdict = boolean | 'error';

interface Case {
  data: unknown;
  python: Verdict;
  ajv: Verdict;
  /** Recorded only where the implementations disagree. */
  library?: Verdict;
}

interface SchemaCases {
  schema: Schema | boolean;
  tests: Case[];
}

interface DisagreementGroup {
  id: string;
  correct: string;
  cases: number;
  justification: string;
  groups: SchemaCases[];
}

const fixtures = fixturesJson as unknown as {
  meta: { cases: number; valid: number; invalid: number };
  groups: SchemaCases[];
};

const disagreements = disagreementsJson as unknown as {
  meta: { libraryVsPython: number; ajvVsPython: number };
  libraryVsPython: DisagreementGroup[];
  ajvVsPython: DisagreementGroup[];
};

function verdict(
  schema: Schema | boolean,
  data: unknown,
  shortCircuit: boolean
): Verdict {
  try {
    return new Validator(schema, '2020-12', shortCircuit).validate(data).valid;
  } catch {
    return 'error';
  }
}

function label(schema: Schema | boolean, index: number): string {
  const text = JSON.stringify(schema);
  return `#${index} ${text.length > 100 ? `${text.slice(0, 100)}…` : text}`;
}

/** Instances for which the library does not return the expected verdict. */
function mismatches(
  { schema, tests }: SchemaCases,
  expected: (test: Case) => Verdict | undefined
) {
  const found: unknown[] = [];
  for (const test of tests) {
    for (const shortCircuit of [true, false]) {
      const actual = verdict(schema, test.data, shortCircuit);
      if (actual !== expected(test)) {
        found.push({ data: test.data, shortCircuit, actual });
      }
    }
  }
  return found;
}

function count(groups: SchemaCases[], test: (test: Case) => boolean): number {
  return groups.reduce((sum, { tests }) => sum + tests.filter(test).length, 0);
}

function total(groups: DisagreementGroup[]): number {
  return groups.reduce(
    (sum, group) => sum + count(group.groups, () => true),
    0
  );
}

describe('differential', () => {
  describe('cases on which Python jsonschema and ajv agree', () => {
    it('match the counts in the fixture header', () => {
      const { groups, meta } = fixtures;
      expect(count(groups, () => true)).to.equal(meta.cases);
      expect(count(groups, t => t.python === true)).to.equal(meta.valid);
      expect(count(groups, t => t.python === false)).to.equal(meta.invalid);
      expect(count(groups, t => t.python !== t.ajv)).to.equal(0);
    });

    fixtures.groups.forEach((group, i) => {
      it(label(group.schema, i), () => {
        expect(mismatches(group, test => test.python)).to.deep.equal([]);
      });
    });
  });

  // The library does what it did when the fixture was generated. Where that
  // differs from Python, the group's justification says which side is right.
  describe('cases on which the library and Python jsonschema disagree', () => {
    it('match the count in the fixture header', () => {
      expect(total(disagreements.libraryVsPython)).to.equal(
        disagreements.meta.libraryVsPython
      );
    });

    for (const { id, groups, justification } of disagreements.libraryVsPython) {
      describe(id, () => {
        it('has a justification', () => {
          expect(justification).to.be.a('string').and.not.equal('');
          expect(count(groups, t => t.library === t.python)).to.equal(0);
        });

        groups.forEach((group, i) => {
          it(label(group.schema, i), () => {
            expect(mismatches(group, test => test.library)).to.deep.equal([]);
          });
        });
      });
    }
  });

  describe('cases on which ajv and Python jsonschema disagree', () => {
    it('match the count in the fixture header', () => {
      expect(total(disagreements.ajvVsPython)).to.equal(
        disagreements.meta.ajvVsPython
      );
    });

    it('lists every case the library gets differently under the library section', () => {
      const key = (schema: unknown, data: unknown) =>
        JSON.stringify([schema, data]);
      const listed = new Set<string>();
      for (const { groups } of disagreements.libraryVsPython) {
        for (const { schema, tests } of groups) {
          tests.forEach(test => listed.add(key(schema, test.data)));
        }
      }
      const missing: string[] = [];
      for (const { groups } of disagreements.ajvVsPython) {
        for (const { schema, tests } of groups) {
          for (const test of tests) {
            if (
              test.library !== test.python &&
              !listed.has(key(schema, test.data))
            ) {
              missing.push(key(schema, test.data));
            }
          }
        }
      }
      expect(missing).to.deep.equal([]);
    });

    for (const { id, groups, justification } of disagreements.ajvVsPython) {
      describe(id, () => {
        it('has a justification', () => {
          expect(justification).to.be.a('string').and.not.equal('');
          expect(count(groups, t => t.ajv === t.python)).to.equal(0);
        });

        groups.forEach((group, i) => {
          it(label(group.schema, i), () => {
            expect(mismatches(group, test => test.library)).to.deep.equal([]);
          });
        });
      });
    }
  });
});
