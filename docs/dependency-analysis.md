# Dependency and security analysis

An import tells you which packages a codebase declares, what they resolved to, and which code uses them. That answers
questions such as "which of our services use this package, and what reaches it?" across several repositories at once.

**This is not a vulnerability scanner.** Enola ships no advisory data and does no taint analysis. Use the graph to
decide where to look first, and read [the limits](#limits) before you rely on an empty result.

## What is in the graph

| Where | Property | Meaning |
| --- | --- | --- |
| `(:EnolaFact {type: 'package'})` | `name` | The [Package URL](https://github.com/package-url/purl-spec) without a version: `pkg:pypi/django` |
| | `ecosystem`, `package_name`, `constraint`, `manifest`, `dev` | What the manifest declares |
| | `resolved_version` | The version Enola found in a lockfile or manifest. Can be missing even for an exact npm `constraint`, when the lockfile is unreadable |
| | `pinned` | `true`: locked, or an exact constraint. `false`: a range. Missing: there is a lockfile Enola can't read |
| | `unresolved_lock` | That lockfile, such as `pnpm-lock.yaml` |
| `()-[:ENOLA_IMPORTS]->(package)` | | An import of the package. The importing file is the source's `repo_file` |
| `()-[r]->(:EnolaRef)` | `r.origin` | Where Enola says the target lives: `stdlib`, `external` or `framework`. Missing: it can't tell |
| `(:EnolaRef)` | `origin` | The same, when every relation that states an origin agrees; otherwise `origins` lists them |

## From an advisory to the affected code

The package names are Package URLs, so they join to [OSV](https://osv.dev) without a mapping table. This sends your
package names and versions to osv.dev; remove private packages first.

```sh
relate query -d arch.rl --jsonl "
  MATCH (:EnolaSource)-[:ENOLA_LATEST]->(s:EnolaSnapshot)
  MATCH (p:EnolaFact {snapshot_key: s.snapshot_key, type: 'package'})
  WHERE p.resolved_version IS NOT NULL
  RETURN DISTINCT p.name AS purl, p.resolved_version AS version" > packages.jsonl

jq -s '{queries: map({package: {purl}, version: (.version | ltrimstr("v"))})}' packages.jsonl |
  curl -sf https://api.osv.dev/v1/querybatch -H 'Content-Type: application/json' -d @- |
  jq --slurpfile p packages.jsonl \
    '[.results | to_entries[] | .key as $i | .value.vulns[]? | {id, purl: $p[$i].purl, version: $p[$i].version}]' \
  > advisories.json
```

Pass the result to a query with `--fetch-params advisories=advisories.json`:

```cypher
// Which files import a package with a known advisory?
UNWIND $advisories AS a
MATCH (:EnolaSource)-[:ENOLA_LATEST]->(s:EnolaSnapshot)
MATCH (p:EnolaFact {snapshot_key: s.snapshot_key, name: a.purl, resolved_version: a.version})
OPTIONAL MATCH (i:EnolaFact)-[:ENOLA_IMPORTS]->(p)
RETURN p.repo AS repo, p.package_name AS package, a.version AS version, p.dev AS dev,
       collect(DISTINCT a.id) AS advisories, collect(DISTINCT i.repo_file) AS files
```

On 2027-01-01, over [paperless-ngx](https://github.com/paperless-ngx/paperless-ngx),
[mealie](https://github.com/mealie-recipes/mealie) and [healthchecks](https://github.com/healthchecks/healthchecks),
this checked 187 locked packages and matched two, both in mealie. Both show why a match needs reading:

- **`orjson` 3.13.0**, imported by two files. Mealie's `pyproject.toml` explains that it redirects that import to a
  patched fork, so the match is probably not a problem.
- **`Pillow` 13.0.0**, with no importing files. Mealie does use it, as `PIL`, a name Enola doesn't connect to Pillow.

## What reaches a package

```cypher
// Code and routes that lead to files importing a package, up to four calls away
MATCH (:EnolaSource)-[:ENOLA_LATEST]->(s:EnolaSnapshot)
MATCH (p:EnolaFact {snapshot_key: s.snapshot_key, name: 'pkg:pypi/openai'})<-[:ENOLA_IMPORTS]-(i:EnolaFact)
WITH DISTINCT s, p, i.repo_file AS file
MATCH (f:EnolaFact {snapshot_key: s.snapshot_key, kind: 'symbol', repo_file: file})
MATCH (c:EnolaFact)-[:ENOLA_CALLS*0..4]->(f)
OPTIONAL MATCH (route:EnolaFact {kind: 'route'})-[h:ENOLA_HANDLED_BY]->(c)
RETURN p.repo AS repo, collect(DISTINCT file) AS files, count(DISTINCT c) AS symbols,
       collect(DISTINCT h.methods[0] + ' ' + route.name) AS routes
```

This works per file, not per function: it includes everything in an importing file. In mealie it leads from one file to
routes such as `POST /api/parser/ingredients`.

## Versions

```cypher
// One package, different versions across repositories
MATCH (:EnolaSource)-[:ENOLA_LATEST]->(s:EnolaSnapshot)
MATCH (p:EnolaFact {snapshot_key: s.snapshot_key, type: 'package', dev: false})
WHERE p.resolved_version IS NOT NULL
WITH p.name AS package, collect(DISTINCT p.resolved_version) AS versions,
     collect(DISTINCT p.repo + ' ' + p.resolved_version) AS used
WHERE size(versions) > 1
RETURN package, used ORDER BY package
```

```cypher
// Packages whose installed version the graph doesn't know, which an advisory check skips
MATCH (:EnolaSource)-[:ENOLA_LATEST]->(s:EnolaSnapshot)
MATCH (p:EnolaFact {snapshot_key: s.snapshot_key, type: 'package'})
WHERE p.resolved_version IS NULL
RETURN p.repo AS repo, p.manifest AS manifest, p.pinned AS pinned, p.unresolved_lock AS unread_lockfile,
       count(*) AS packages
ORDER BY packages DESC
```

## Sensitive standard library use

```cypher
// Files that can start processes, unpickle data or bypass memory safety
MATCH (:EnolaSource)-[:ENOLA_LATEST]->(s:EnolaSnapshot)
MATCH (i:EnolaFact {snapshot_key: s.snapshot_key})-[:ENOLA_IMPORTS]->(r:EnolaRef)
WHERE r.target IN ['subprocess', 'pickle', 'os/exec', 'unsafe', 'child_process', 'node:child_process']
RETURN i.repo AS repo, r.target AS module, collect(DISTINCT i.repo_file) AS files
ORDER BY repo, module
```

In Go, calls carry the import path, so you can go further:

```cypher
// Go: a call path from a main function to starting a process
MATCH (:EnolaSource)-[:ENOLA_LATEST]->(s:EnolaSnapshot)
MATCH (e:EnolaFact {snapshot_key: s.snapshot_key, kind: 'symbol'}) WHERE e.name ENDS WITH '.main'
MATCH p = shortestPath((e)-[:ENOLA_CALLS*1..8]->(r:EnolaRef {ref_key: s.snapshot_key + '/os/exec.Command'}))
RETURN [n IN nodes(p) | coalesce(n.name, n.target)] AS path LIMIT 10
```

```cypher
// Go: how much of each dependency's API you call, for planning an upgrade or a removal
MATCH (:EnolaSource)-[:ENOLA_LATEST]->(s:EnolaSnapshot)
MATCH (p:EnolaFact {snapshot_key: s.snapshot_key, type: 'package', ecosystem: 'go'})
MATCH (r:EnolaRef {snapshot_key: s.snapshot_key, origin: 'external'})
WHERE r.target STARTS WITH p.package_name + '.' OR r.target STARTS WITH p.package_name + '/'
MATCH (f:EnolaFact)-[:ENOLA_CALLS]->(r)
RETURN p.repo AS repo, p.package_name AS package, p.resolved_version AS version,
       count(DISTINCT r) AS apis, count(DISTINCT f) AS callers
ORDER BY callers DESC
```

## Limits

Seen with Enola 0.5.11 on the repositories above and on Enola's own source:

- **Direct dependencies only.** Most vulnerable packages arrive indirectly; use a lockfile scanner for those.
- **No version, no check.** Enola doesn't read `pnpm-lock.yaml`, which leaves almost all npm packages of
  paperless-ngx and mealie without a version.
- **Calls are less complete than imports.** In the Python and Rust code almost no call to a library has an origin:
  `subprocess.run(…)` leaves no such call in the graph, only the import. Search by import outside Go.
- **"Not imported" does not mean unused.** Enola doesn't guess when the names differ: `yaml` for PyYAML, `PIL` for
  Pillow, `jwt` for PyJWT. Plugins and command-line tools are never imported at all.
- **`external` does not always mean third-party.** In paperless-ngx, first-party TypeScript imports written as
  `src/app/…` are marked `external`, and so are Node built-ins such as `node:fs`. A link to a `package` fact is the
  reliable sign.
- **Files may be missing.** In healthchecks, Enola's TypeScript extractor didn't run and 233 files it would have read
  are not in the graph. Check `coverage_json` on the `:EnolaSnapshot`.
- **Your own links are deleted with a snapshot.** Keep advisories or triage decisions in your own nodes, with the
  Package URL and version as properties, and join on those.
