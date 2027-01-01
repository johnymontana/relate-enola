<h1 align="center">enola-to-graph</h1>

<p align="center">
  <b>Your architecture as a graph you can query, across repositories.</b><br>
  A <a href="https://relatedb.ai">Relate</a> extension that runs <a href="https://github.com/enola-labs/enola">Enola</a> on your code
  and keeps the result in a persistent Cypher database.
</p>

<p align="center">
  <a href="https://github.com/johnymontana/relate-enola/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/johnymontana/relate-enola/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://github.com/johnymontana/relate-enola/releases/latest"><img alt="Release" src="https://img.shields.io/github/v/release/johnymontana/relate-enola?color=4f46e5"></a>
  <img alt="Platforms: macOS and Linux" src="https://img.shields.io/badge/platforms-macOS%20%7C%20Linux-10b981">
  <a href="LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-64748b"></a>
</p>

Point it at a repository, or a cluster of them, and get modules, symbols, routes, the calls and
imports between them, and **HTTP calls resolved to their handlers in other repositories**.
Enola ships inside the extension, so runs work offline and there is nothing else to install.

## Quick start

```sh
relate extension install enola-to-graph --github johnymontana/relate-enola@v0.2.0

relate run enola-to-graph . -d ../architecture.rl               # one repository
relate run enola-to-graph ./cluster.yaml -d ./architecture.rl   # or several, linked
```

`cluster.yaml` lists the repositories (`repos: [api, web]`). With a cluster loaded, ask which code in one
service reaches which handler in another:

```sh
relate query "MATCH (c:EnolaFact)-[m:ENOLA_MATCHES_ROUTE]->(r:EnolaFact)-[:ENOLA_HANDLED_BY]->(h:EnolaFact)
              WHERE c.repo <> r.repo
              RETURN c.repo_file, c.line, r.method, r.name, h.name, m.confidence" --database ./architecture.rl
```

For the two-service example in [`tests/fixtures/src/cross-repo`](tests/fixtures/src/cross-repo), that returns:

| Call site | Route | Handler | Confidence |
| --- | --- | --- | --- |
| `client.go:10` | `GET /api/v2/orders/{id}` | `example.com/api.getOrder` | `probable` |
| `client.go:11` | `GET /api/v2/orders` | `example.com/api.listOrders` | `verified` |

## How it works

<p align="center"><img src="docs/images/architecture.nifdi.svg" alt="Architecture: a repository or cluster config goes through the bundled Enola; its snapshot, or one passed with --snapshot, is validated, projected into rows, then written, verified and marked complete through Relate's extension host into a .rl store." width="100%"></p>

The extension never opens the database. It is an MCP client that Relate starts, and Relate owns the store.
A snapshot becomes visible only after the written graph has been read back and verified.

## What the graph looks like

Part of the graph for the same example:

<p align="center"><img src="docs/images/example-graph.nifdi.svg" alt="Example graph: two client routes in the web repository match server routes in the api repository, which are handled by getOrder and listOrders. A third client call is unmatched, and fetchOrder calls net/http.Get, a reference outside the snapshot." width="100%"></p>

The dashed orange call builds its path at runtime. Enola reports it as unmatched instead of guessing.

| Element | What it is |
| --- | --- |
| `(:EnolaSource)` | What you pointed at (`source_key` = `path:<canonical path>` or `name:<source-name>`; `source_kind` = `repo`, `cluster` or `snapshot`) |
| `(:EnolaSnapshot)` | One completed import: `snapshot_id`, `enola_version`, `facts_digest`, counts, `coverage_json` (Enola's quality block), `provenance_json` (git state per repo) |
| `(:EnolaSource)-[:ENOLA_LATEST]->(:EnolaSnapshot)` | The current snapshot of each source. **Query through it**, so you never see an incomplete import |
| `(:EnolaFact)` | One Enola fact: `kind` (`symbol`, `module`, `route`, `dependency`, `service`, …), `repo`, `name`, `repo_file`, `line`, `end_line`, contract props (`symbol_kind`, `method`, `role`, `unmatched_by_server`, a package's `resolved_version`, …), and all props as `props_json` |
| `(:EnolaRef)` | A relation target outside the snapshot (stdlib, third-party, ambiguous names), shared by everything that references it. `origin` is `stdlib`, `external` or `framework` where Enola can tell |
| `ENOLA_CALLS`, `ENOLA_IMPORTS`, `ENOLA_DECLARES`, `ENOLA_HANDLED_BY`, `ENOLA_DEPENDS_ON`, … | Enola's relations, one type per kind; `resolved: true` to a fact, `false` to a ref. Unknown kinds become `ENOLA_RELATION {kind}` |
| `ENOLA_MATCHES_ROUTE {confidence}` | A client call site matched to the server route it reaches (`verified` or `probable`). `methods` on it, and on `ENOLA_HANDLED_BY`, says which HTTP methods: one route node covers every method of a path |
| `ENOLA_REQUESTS` | Enola's own relation for the same match, across repositories only and without the confidence (Enola 0.5.10+) |
| `ENOLA_CALLER` | A client call site to the function that makes the call |

Every Enola node carries `source_key` and `snapshot_key`, so snapshots of
different sources never share nodes, even when their contents are identical.

## Versions

| | Enola bundled | Relate |
| --- | --- | --- |
| `main` (unreleased, projection `v3`) | 0.5.11 | 1.1.0 or newer; tested on 1.1.0 and 1.7.0 |
| **v0.2.0** (latest release) | 0.5.11 | 1.1.0 or newer; tested on 1.1.0 and 1.7.0 |
| **v0.1.0** | 0.5.3 | 1.1.0 or newer |

macOS or Linux, x86_64 or arm64. On Linux, Relate sets the glibc floor: 2.34 for Relate 1.7, 2.39 for Relate 1.1.

v0.2.0 writes projection `v2`, which adds `ENOLA_REQUESTS`, the origin of outside references and package versions. The first run over a graph written by v0.1.0
imports the source again and replaces the old snapshot (`--keep-snapshots` keeps both).

Projection `v3`, on `main`, gives each route handler its own HTTP `methods`.

## Explore and use the graph

- [`showcase/`](showcase/README.md): a web page that opens packaged graphs of real codebases and queries them in the browser.
- [`docs/agents.md`](docs/agents.md): text that teaches a coding agent the graph, and what we measured.

## Install

The [quick start](#quick-start) installs the release. The first install records the release's commit and asset
digest in Relate's trust store; a tag that later points elsewhere is refused.

<details>
<summary>Build from a checkout, with the bundled Enola</summary>

```sh
export $(scripts/fetch-enola.sh | tail -1)        # downloads + verifies the pinned Enola
cargo build --release --features bundled-enola
mkdir -p /tmp/enola-to-graph-pkg
cp package/extension.json target/release/enola-to-graph /tmp/enola-to-graph-pkg/
relate extension install enola-to-graph --from /tmp/enola-to-graph-pkg
```

</details>

## Usage

```sh
# One repository (the graph should live outside the scanned tree)
relate run enola-to-graph . -d ../architecture.rl

# A cluster: an Enola config listing at least two repositories
relate run enola-to-graph ./cluster.yaml -d ./architecture.rl

# A snapshot Enola already wrote (a directory with receipt.json + facts.jsonl)
relate run enola-to-graph ./enola-out --snapshot -d ./architecture.rl

# A stable identity across checkouts or CI paths
relate run enola-to-graph . --source-name payments -d ./architecture.rl
```

| Flag / positional | Kind | Default | Meaning |
| --- | --- | --- | --- |
| `SOURCE` (positional) | path | current directory | A repository directory, an Enola config file (a cluster), or with `--snapshot` a snapshot directory |
| `--snapshot` | boolean | `false` | Import an existing snapshot directory instead of running Enola |
| `--source-name NAME` | string | (path) | Identify the source by name instead of its canonical path |
| `--keep-snapshots` | boolean | `false` | Keep this source's earlier snapshots instead of replacing them |
| `-d`, `--database PATH` | Relate host flag | in-memory | The store to write. Owned by Relate; pass it for a persistent graph |

| Environment | Meaning |
| --- | --- |
| `ENOLA_TO_GRAPH_CACHE_DIR` | Absolute path for the extension's cache (default below) |

Each run generates or validates the snapshot (format version, facts digest,
record count), writes it, verifies the written graph, and only then marks it
complete. Re-running unchanged code is fast: Enola reports nothing changed
and the import is a no-op. A new snapshot of the same source
replaces the old one once it is complete.

A directory is always indexed as **one** repository, even a folder that
contains several git repositories. To index a cluster, pass an Enola config
that lists the repositories (`enola cluster init <dir>` writes one; the config
format is in Enola's docs).

## Starter queries

The summary of each run prints these:

```cypher
// Cross-repo HTTP calls resolved to their handlers
MATCH (:EnolaSource)-[:ENOLA_LATEST]->(s:EnolaSnapshot)
MATCH (client:EnolaFact {snapshot_key: s.snapshot_key})
      -[m:ENOLA_MATCHES_ROUTE]->(route:EnolaFact)-[h:ENOLA_HANDLED_BY]->(handler:EnolaFact)
WHERE client.repo <> route.repo
  AND (m.methods IS NULL OR h.methods IS NULL OR '*' IN h.methods OR any(x IN m.methods WHERE x IN h.methods))
RETURN client.repo, client.repo_file, client.line, h.methods, route.name,
       handler.repo, handler.name, m.confidence
ORDER BY client.repo, client.repo_file, client.line LIMIT 50

// HTTP calls no loaded service answers
MATCH (:EnolaSource)-[:ENOLA_LATEST]->(s:EnolaSnapshot)
MATCH (c:EnolaFact {snapshot_key: s.snapshot_key, kind: 'route', unmatched_by_server: true})
RETURN c.repo, c.repo_file, c.line, c.method, c.name, c.unmatched_reason LIMIT 50

// Most-called targets outside the snapshot
MATCH (:EnolaSource)-[:ENOLA_LATEST]->(s:EnolaSnapshot)
MATCH (f:EnolaFact {snapshot_key: s.snapshot_key})-[:ENOLA_CALLS]->(r:EnolaRef)
RETURN r.target, r.origin, count(DISTINCT f) AS callers ORDER BY callers DESC LIMIT 25

// Declared packages, their versions, and how many files import them
MATCH (:EnolaSource)-[:ENOLA_LATEST]->(s:EnolaSnapshot)
MATCH (p:EnolaFact {snapshot_key: s.snapshot_key, kind: 'dependency', type: 'package'})
OPTIONAL MATCH (i:EnolaFact)-[:ENOLA_IMPORTS]->(p)
RETURN p.repo, p.name AS package, p.resolved_version AS version, p.constraint AS constraint, p.dev AS dev,
       count(DISTINCT i.repo_file) AS importing_files
ORDER BY importing_files DESC, package LIMIT 50
```

## Dependency and security questions

"Which services use this package, at which version, and which routes lead to it?" is a query, and package names join
directly to advisory databases such as [OSV](https://osv.dev). See
[Dependency and security analysis](docs/dependency-analysis.md) for tested queries and their limits.

## Enrich with git history

Relate's first-party [`git-to-graph`](https://relatedb.ai) imports commits
into the same store. With git-to-graph 0.14, file paths are stored as the
directory argument joined with the repo path, so run it as `.` from the
repository root and join on `'./' + repo_file`. This works for one repository
per store: git-to-graph's `File` nodes carry no repository name.

```sh
cd orders-api
relate extension install git-to-graph
relate run git-to-graph . -d ../arch.rl
relate run enola-to-graph . -d ../arch.rl
```

```cypher
// Which commits touched the code that serves GET /api/v2/orders/{id}?
MATCH (:EnolaSource {source_kind: 'repo'})-[:ENOLA_LATEST]->(s:EnolaSnapshot)
MATCH (r:EnolaFact {snapshot_key: s.snapshot_key, kind: 'route', name: '/api/v2/orders/{id}'})
      -[:ENOLA_HANDLED_BY]->(h:EnolaFact)
MATCH (c:Commit)-[:TOUCHED]->(:File {path: './' + h.repo_file})
RETURN h.name AS handler, h.repo_file AS file, c.sha, c.subject
ORDER BY c.authored_at DESC
```

## What it writes, and where

- **Into your repository: nothing**, in directory mode. Enola's output and incremental cache live in the extension's cache.
- **Cluster configs are yours**, so Enola follows them, including any `providers` they configure, which run their own commands.
  Enola also writes each member's `.enola/extractor_cache.json` into the member. To keep members clean, set
  `output: {root: /some/dir}` in your cluster config.
- **The extension's cache** is `~/Library/Caches/relate-enola` on macOS, or `$XDG_CACHE_HOME/relate-enola`
  (default `~/.cache/relate-enola`) on Linux. It holds:
  - the unpacked Enola binary, with its LICENSE and NOTICE;
  - Enola's private home (Enola runs with `HOME` set there, so your own `~/.enola` is never touched);
  - outputs.

  It is safe to delete; the next run rebuilds it.
- **The graph store** is the one you pass with `-d`.

## Good to know

- **Writes commit in batches.** A run that fails part-way leaves unmarked rows
  that nothing reached through `ENOLA_LATEST` shows. Re-running completes
  them, and the next completed snapshot of that source removes them. The
  previous snapshot stays current until a new one is complete, and a failed
  Enola run never imports anything.
- **Replacing a snapshot deletes its nodes.** Relationships *you* add to
  `EnolaFact` nodes go with them. Use `--keep-snapshots` to keep history.
- **Your other data is never touched.** Everything this extension writes has an `Enola*` label.
- **Scale** (measured with v0.1.0 and Enola 0.5.3, Apple M-series): a two-repository cluster of about 5,000
  files (58k facts, 255k relationships) takes about 20 s on the first run
  (Enola about 5 s, import about 11.5 s), with about 330 MB peak for both
  Relate and the extension, giving an 87 MB `.rl`. Re-running unchanged code
  takes about 2 s: Enola's change check plus re-validating its 45 MB snapshot.
- **Errors name their stage**:
  - `[input]`: a bad `SOURCE`.
  - `[enola]`: Enola failed; its own error is quoted.
  - `[artifact]`: the snapshot is invalid. A digest mismatch usually means Enola was still writing, so retry.
  - `[graph]`: the host refused a write.
- **Alpine** can't run Relate's own Linux binary. Where the bundled Enola can't
  start for lack of glibc, the error says so; use `--snapshot` with an Enola run elsewhere.
- **macOS, manual downloads:** `relate extension install` is not affected. If
  you download a release tarball in a browser and unpack it by hand, macOS
  quarantines it; run `xattr -d com.apple.quarantine enola-to-graph`.

## Development

```sh
cargo test                                                     # unit tests, offline
RELATE_BIN=$(command -v relate) cargo test --test integration  # against a real relate
export $(scripts/fetch-enola.sh | tail -1)
RELATE_BIN=$(command -v relate) cargo test --features bundled-enola --test integration  # + live generation
cargo run --release --example project_stats -- <snapshot-dir>  # size a snapshot
scripts/regen-goldens.sh --check                               # golden drift (needs docker)
scripts/bump-enola.sh <version>                                # pin a new Enola release
```

- [AGENTS.md](AGENTS.md): how the code is laid out, the rules it keeps, and how to check a change.
- [PLAN.md](PLAN.md): decisions, phases and maintenance log.
- [notes/enola-contract.md](notes/enola-contract.md): the observed Enola contract.
- [tests/fixtures/GENERATED.md](tests/fixtures/GENERATED.md): how the goldens were generated.
- [docs/images/](docs/images/): the diagrams, editable with [nifdi](https://nifdi.app).

## License

Apache-2.0 (see [LICENSE](LICENSE)). Release builds embed Enola, which is
Apache-2.0 with MIT-licensed vendored components; see [NOTICE](NOTICE) and
[third_party/enola/](third_party/enola/). The `tests/fixtures/src/cross-repo`
sources are Enola's own example (Apache-2.0).
