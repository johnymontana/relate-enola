# Code graph explorer

A web page that opens graphs made by `enola-to-graph` and queries them with Cypher in the browser, using
[`@relate/relate-wasm`](https://www.npmjs.com/package/@relate/relate-wasm). There is no server: a graph is a file.

```sh
npm install
npm run dev      # or: npm run build, then serve dist/ from any static host
npm test         # runs every query the page uses against every packaged graph
```

| View | Question |
| --- | --- |
| Blast radius | Which functions, files, endpoints and tests can a change reach? |
| API routes | Which handler answers this request, what does it use, and which client code calls it? |
| Import cycles | Which files can't be separated? |
| Packages | Which files import this package, and at which locked version? |
| Agent trials | Did the graph help a coding agent? One run per case |
| Ask in Cypher | Anything else; files named in the result light up |

**Open your own graph** with "Open a .rl file". The browser build of Relate reads JSON checkpoints, not the default
Parquet ones, so make a copy first:

```sh
relate clone --to-snapshot-format json code.rl code.web.rl
```

The file stays in the tab; nothing is uploaded.

## Packaged graphs

`public/graphs/` holds gzipped graphs of five public repositories at pinned commits.
`scripts/build-graphs.sh` rebuilds them, and lists the commits. Rebuild them after a projection change. A graph
holds names, paths, line numbers and documentation headings from its repository.

## What to keep in mind

- Call edges include functions passed as values, so a blast radius is a list of candidates. Calls through an
  interface or an untyped variable can be missing.
- Imports made by test files, or by `import.meta.glob`, are not in the graph.
- In the FastAPI template, Enola 0.5.11 reads the generated client's POST, PATCH and DELETE calls as GET. The page
  says so next to the client calls.
