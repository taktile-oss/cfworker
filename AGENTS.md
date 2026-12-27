# AGENTS.md — taktile-oss/cfworker

This fork carries changes to `@cfworker/json-schema` (`packages/json-schema`) that a downstream application
needs before upstream has them: an opt-in strict mode that follows Ajv's, `Validator` options that follow Ajv,
and differential tests. Agents maintain it. Everything else about the repository is in `README.md`.

## Branches

- `json-schema-integration` is the integration branch. A downstream repository pins one of its commits, so its
  history must stay reachable: merge into it, never rebase or force-push it.
- `main` follows cfworker/cfworker `main`. Do not commit to it.
- Do each change on a branch off `json-schema-integration`, then merge it in with a merge commit.
- Never push to cfworker/cfworker or open an upstream pull request or issue unless a person asks for it.
  The plan for upstream pull requests, and the record of what was sent, is in `UPSTREAMING.md`.
  `gh pr create` on a fork targets the upstream repository by default: always pass `--repo taktile-oss/cfworker`.

## Making a change

1. Write the test first, in `packages/json-schema/test/`. Take the expected behaviour from the JSON Schema
   specification or the official JSON-Schema-Test-Suite, not from what a caller expected. For strict mode, take
   it from Ajv: add the schema to `test/strict/cases.mjs` and regenerate `test/strict/fixtures.json` with
   `test/strict/generate-fixtures.mjs`. Never write an expected value by hand.
2. Implement it in `packages/json-schema/src/`, as upstream would. Nothing under `src/` may import a
   devDependency or use `eval` or `new Function`.
3. Behaviour that only one caller wants is an option the caller passes, off by default. Keep caller-specific
   names, keywords and formats out of the library.
4. Open a pull request on this fork against `json-schema-integration`, written as the future upstream pull
   request: what the specification (or Ajv) does, what the library did, the change, the tests.
5. Merge it, tag the merge `json-schema-<first 8 of sha>`, push the branch and the tag, and move the pin in the
   downstream repository to the full SHA in the same piece of work.

## Checks

Run from `packages/json-schema`: `npm test`, `npm run typecheck`. Run from the root: `npm run lint`.
The tests run in the Workers runtime and print little when they pass; the exit code is the result.
The `json-schema` workflow runs the same checks for every pull request and push to `json-schema-integration`,
and fails when the fixtures differ from what Ajv gives. Merge only when it has passed.

## This repository is public

Put nothing private in code, tests, fixtures, commits, pull requests or issues: no internal ticket IDs or
links, no customer or usage data, no internal paths.

## Syncing with upstream

The `sync-upstream` workflow runs each day. It fast-forwards `main` from cfworker/cfworker, merges `main`
into `json-schema-integration` with a merge commit, runs the json-schema checks on the merge and pushes it
when they pass. A sync merge gets no tag and moves no downstream pin.

The workflow fails, and a person or agent merges by hand, when the merge conflicts, when the checks fail, or
when upstream changed a workflow file (the workflow token may not push that). Resolve conflicts in favour of
upstream where it has since implemented the same thing, and remove the fork's version. After each sync,
check whether upstream now covers something the fork carries, even when nothing conflicted, and update
`UPSTREAMING.md`.
