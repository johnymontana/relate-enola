# Giving a coding agent the graph

An agent with a shell can query the graph through the `relate` CLI. Put the text below in the repository's
`AGENTS.md` (or your agent's equivalent) and set the path.

````markdown
# Code graph

A graph of this repository's code is in `code.rl`. Query it with Cypher, read-only:

    relate query --read-only -d code.rl --jsonl "MATCH (f:EnolaFact {kind: 'route'}) RETURN f.name LIMIT 5"

Use it first for questions about structure: who calls this, what imports that, which route reaches this code. One query
can replace many searches. Then confirm in the source whatever your answer depends on.

**Nodes** are `:EnolaFact` with `kind`, `name`, `repo_file`, `line`.

- `kind: 'symbol'`: a function, method, class or variable (`symbol_kind`). `name` is the module path, a dot, then the
  symbol, so match with `f.name ENDS WITH '.parseConfig'`.
- `kind: 'route'`: an HTTP endpoint. `name` is the path, `role` is `server` or `client`.
- `kind: 'dependency', type: 'package'`: a declared package, `name` like `pkg:npm/react`, with `resolved_version`.
- `:EnolaRef {target, origin}`: something called or imported that is not in this repository.

**Relationships**

- `(caller)-[:ENOLA_CALLS]->(callee)`. All callers at any depth: `(c)-[:ENOLA_CALLS*1..12]->(f)`. This includes
  functions passed as values, so check borderline callers in the source. Calls through a variable whose type is
  unknown (common in Python) can be missing.
- `(route)-[h:ENOLA_HANDLED_BY]->(handler)`, with `h.methods` such as `['GET']`.
- File imports: each import is its own node, and `repo_file` is the importing file. All file-to-file edges:

      MATCH (d:EnolaFact {kind: 'dependency'})-[:ENOLA_IMPORTS]->(t:EnolaFact {kind: 'file_ref'})
      RETURN DISTINCT d.repo_file AS importer, t.name AS imported

  Imports can't be followed as a path. For "imports, directly or not" or for cycles, export these rows and walk them in
  a short script. Imports written in test files are not in the graph.
````

## What we measured

Four structural questions about three public repositories, each answered by Claude Haiku once with only the source and
once with the source, the graph and the text above. Expected answers came from the TypeScript compiler, Go's static
call graph and reading the source, never from the graph.

| Question | Expected items found | Extra items, source / graph | Seconds, source / graph | Tokens, source / graph |
| --- | --- | --- | --- | --- |
| Files that import a module, directly or not (TypeScript) | 23 of 23, both | 4 / 0 | 52 / 29 | 76k / 68k |
| Files in an import cycle (TypeScript) | 9 of 9, both | 6 / 0 | 58 / 42 | 80k / 71k |
| Functions that reach a function (Go) | 23 of 23, both | 0 / 0 | 82 / 84 | 76k / 93k |
| Endpoints that can send an email (Python) | 3 of 3, both | 0 / 0 | 19 / 29 | 69k / 75k |

- **The graph did not make answers more complete.** The agent without it wrote its own import resolver or Go
  call-graph tool and found everything.
- It was quicker on the two import questions and no quicker on the others. With one run per case, those differences
  may be chance.
- The extra items are files loaded through `import.meta.glob`. The question left those out, but the bundler does load
  them, and the graph does not show them.
- On the Go question, the agent with the graph had to remove callers that only pass a function as a value. The raw
  query returns them too.

So expect a shortcut for structural questions, not better answers, and have the agent confirm in the source.
