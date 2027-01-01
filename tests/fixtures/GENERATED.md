# Golden fixtures: how they were generated

Generated 2027-01-01 with **Enola v0.5.11** (`enola-0.5.11-linux-arm64`, archive
SHA-256 `30a160ea745c86f73cdae262fe45720901c5d506a592ce1289c11fad20b77b6d`),
inside an `ubuntu:24.04` linux/arm64 container. Sources were mounted at
`/fixture/src/...` so the receipts carry neutral paths.

Only the two contract artifacts each run consumes are committed: `receipt.json`
and `facts.jsonl`. They are unmodified Enola output.

Environment for every run: `HOME=/tmp/h ENOLA_NO_UPDATE_CHECK=1 ENOLA_NO_PROMPTS=1`,
working directory `/tmp/run` (which contains no `mcp-arch.yaml`).

## cross-repo-v0.5.11

Source: `examples/cross-repo` from `enola-labs/enola` at tag `v0.5.11`
(commit `306f01c13f049f736d855ed9246df4e9572ceec2`), copied without any `.enola/`.

```sh
enola --generate /fixture/src/cross-repo/cluster.yaml --out /fixture/out/cross-repo
```

| Value | |
| --- | --- |
| `snapshot_id` | `sha256:a7f65bc331ca1f18e976655a52db951ccd5116e87934619e00d1f8a880d58ae9` |
| `fact_count` | 22 (22 distinct ids) |
| `facts.jsonl` SHA-256 | `3e7b37becbbd035799fa846578455f580066f7ea0e08cc83478a4ad2d8af089c` |

Golden tuple (cross-repo call resolved to a handler):

| Role | Fact id | Kind / name | Location |
| --- | --- | --- | --- |
| Client call | `d371930757da8cc5882173de7414d30e` | route `GET /api/v2/orders/{id}`, `role: client` | `web/client.go:10` |
| Server route | `8c598b0d43c049f2e4570f276c7ec3ff` | route `GET /api/v2/orders/{id}` | `api/server.go:27` |
| Handler | `a7c1e9812c4880ea811f1b2e7dab7c09` | symbol `example.com/api.getOrder` | `api/server.go:31` |

Client → server comes from `props.matched_routes[0]` (`id` 8c598b…, `confidence: probable`), and from the `requests` relation.
Server → handler is the `handled_by` relation (`target_id` a7c1e9…).
The second resolved call, `GET /api/v2/orders` (`6fbc4f38…` → `95ec3bfa…` → `listOrders` `feed9fd5…`),
has `confidence: verified`.

Deliberately unresolved call: route `/api/v2/{}/orders`, id `c2cbbdeff1bb4e4e0eff329ddd6a806d`,
`web/client.go:21`, `props.unmatched_by_server: true`, `props.unmatched_reason: "path_unknown"`.
It carries no unresolved relation; the marker is the prop. Receipt coverage:
`quality.coverage = {services_total: 2, coverage_gaps: 0, unresolved_edges: 1}`, and the `web`
service fact's `edge_coverage` is `{detected: 3, resolved: 2, unresolved: 1}`.

## orders-api-v0.5.11

Source: the fixture's `api` member as a standalone git repository with
`origin = https://github.com/example-org/orders-api.git` (repo label `orders-api`).
Generated the way `enola-to-graph` will run directory mode, with a private config:

```yaml
# /tmp/run/enola-to-graph.yaml
repo: "/fixture/src/orders-api"
output:
  dir: ".enola"
  root: "/fixture/root"
history:
  enabled: false
```

```sh
enola --generate /tmp/run/enola-to-graph.yaml
```

| Value | |
| --- | --- |
| `snapshot_id` | `sha256:491c7991bf424c30b86262487116355a22f8fb85e847b091510ef58c1e76fc42` |
| `fact_count` | 11 |
| `facts.jsonl` SHA-256 | `88b2a3a4b8c4a6e8d24a4dd2c997e2af38d59d530e92dc7087b02c2645a0e8df` |

Single-repo facts carry `repo: "orders-api"`, unprefixed `file`, and no `repo_prefixed`.

## Determinism

The same commands on macOS arm64, from different source locations, produced
byte-identical `facts.jsonl` and the same `snapshot_id`. Receipts differ only in
`generated_at` and absolute paths, so a drift check compares `facts.jsonl` bytes
and `snapshot_id`, never receipt bytes.
