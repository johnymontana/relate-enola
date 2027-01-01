# AGENTS.md

Guidance for coding agents (and people) working in this repository.

`enola-to-graph` is a third-party [Relate](https://relatedb.ai) command extension, in Rust. It runs a bundled,
pinned [Enola](https://github.com/enola-labs/enola), validates the snapshot, and writes it into a Relate graph.
Start with [README.md](README.md) for behavior and [PLAN.md](PLAN.md) for the decisions (D1–D20) behind it.

## Layout

| Path | Role |
| --- | --- |
| `src/main.rs` | The run sequence, staged errors and the summary |
| `src/envelope.rs`, `src/source.rs` | The request from Relate; source identity and `snapshot_key` |
| `src/enola/` | Bundled binary, cache, private config and `HOME`, launching, reading Enola's output |
| `src/snapshot.rs` | Reads and validates `receipt.json` + `facts.jsonl` |
| `src/project.rs` | Pure, deterministic facts → rows. Relation kinds live in `RelType` |
| `src/graph.rs` | All Cypher: schema, writes, verification, completion marker, pruning |
| `src/wire/` | The MCP client for Relate's extension host |
| `tests/integration.rs` | Drives a real `relate` binary |
| `tests/fixtures/` | Golden Enola output; never edit by hand |
| `package/extension.json` | The extension manifest |
| `enola.lock.toml` | The pinned Enola: version, URLs, digests |
| `docs/dependency-analysis.md` | Dependency and security queries, with their limits; re-run them after an Enola upgrade |
| `docs/agents.md` | The text that teaches an agent the graph, with trial results |
| `showcase/` | The web explorer and its packaged graphs; `npm test` there runs its queries. Rebuild the graphs after a projection change |
| `notes/spike/` | The Phase 0 prototype, kept for reference; not built |

## Checks

```sh
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test --all-targets                                        # offline

export RELATE_BIN=$(scripts/install-relate.sh latest | tail -1)  # needs gh; installs into ./.relate
cargo test --test integration
export $(scripts/fetch-enola.sh | tail -1)
cargo test --features bundled-enola --test integration          # live generation
scripts/regen-goldens.sh --check                                # needs docker
```

- **Without `RELATE_BIN` the integration tests skip and still report `ok`.** Set it before trusting them.
- Test against Relate 1.1.0 (the minimum) and the latest; CI runs both.
- Do not run the same integration flavor twice at once from one target directory. Runs share an install
  directory and fail with `no installed action 'enola-to-graph'`. Use a separate `CARGO_TARGET_DIR`.
- CI also tests the minimum Rust version, 1.87.

## Rules the code keeps

- **stdout is the MCP channel.** Only protocol lines go there; Clippy denies `print_stdout`. Diagnostics go to stderr.
- **`relate extension check` must not start Enola** or touch user files. It ends the session at the first read.
- **Never write into a scanned repository** in directory mode, or into the user's `~/.enola`.
- **Trust artifacts only after Enola exits 0**, and mark a snapshot complete only after verification.
- **No input data in Cypher text.** Values are parameters; relationship types come from `RelType`.
- **Never resolve a target by name.** Without a `target_id`, it is an `:EnolaRef`.
- **Never guess an origin.** It is what Enola stated, or absent.
- **Changing what the projection writes means bumping `PROJECTION_VERSION`** in `src/source.rs`.

## Upgrading Enola

1. `scripts/bump-enola.sh <version>` rewrites the lock file and notices and writes new goldens (needs docker).
2. Delete the old `tests/fixtures/*-v<old>` directories. Update the versions, snapshot ids, digest and counts in
   `tests/integration.rs`, `src/project/tests.rs`, `src/snapshot.rs`, `src/enola/tests.rs` and `scripts/smoke.sh`.
3. Diff `docs/INTEGRATING.md` and `docs/schema/` between the two Enola tags. A new relation kind needs a `RelType`.
4. Run every check above. Only the `bundled-enola` tests see changes in Enola's log output.
5. Update `tests/fixtures/GENERATED.md`, `notes/enola-contract.md`, the README's version table, and PLAN.md's
   maintenance log.

## Releases

Pushing a `v*` tag builds, smoke-tests, publishes and verifies the release. `Cargo.toml` and
`package/extension.json` must carry the tag's version. **Never move or reuse a tag**: releases are immutable, and
Relate pins each tag to its commit. Tag only when the maintainer asks.

## Diagrams

`docs/images/*.nifdi.svg` are [nifdi](https://nifdi.app) diagrams: the SVG carries its own editable source. Edit
them with the nifdi editor or its MCP server (`npx -y @nifdi/mcp`), not by hand. The example graph shows real data
from the cross-repo fixture, so check it after a change to the goldens.
