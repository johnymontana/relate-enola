// Every query the page runs. The panel shows these texts as they are.
export const SNAPSHOT = `MATCH (:EnolaSource)-[:ENOLA_LATEST]->(s:EnolaSnapshot)
RETURN s.enola_version AS enola, s.provenance_json AS provenance, s.coverage_json AS coverage`;

export const SYMBOLS = `MATCH (f:EnolaFact {kind: 'symbol'})
WHERE f.repo_file IS NOT NULL AND NOT f.symbol_kind IN ['section', 'document', 'variable', 'constant']
RETURN f.enola_id AS id, f.name AS name, f.repo AS repo, f.repo_file AS file, f.line AS line, f.symbol_kind AS kind`;

export const FILE_IMPORTS = `MATCH (d:EnolaFact {kind: 'dependency'})-[:ENOLA_IMPORTS]->(t:EnolaFact {kind: 'file_ref'})
RETURN DISTINCT d.repo AS repo, d.repo_file AS importer, t.repo_file AS imported`;

export const BUSIEST = `MATCH (c:EnolaFact {kind: 'symbol'})-[:ENOLA_CALLS*1..4]->(f:EnolaFact {kind: 'symbol'})
WHERE f.symbol_kind IN ['function', 'method']
RETURN f.enola_id AS id, count(DISTINCT c) AS reach
ORDER BY reach DESC LIMIT 400`;

export const CALLERS = `UNWIND $frontier AS id
MATCH (caller:EnolaFact {kind: 'symbol'})-[:ENOLA_CALLS]->(f:EnolaFact {enola_id: id})
RETURN DISTINCT caller.enola_id AS src, id AS dst`;

export const CALLEES = `UNWIND $frontier AS id
MATCH (f:EnolaFact {enola_id: id})-[:ENOLA_CALLS]->(callee:EnolaFact {kind: 'symbol'})
RETURN DISTINCT id AS src, callee.enola_id AS dst`;

export const ROUTES_OF = `UNWIND $ids AS id
MATCH (r:EnolaFact {kind: 'route'})-[h:ENOLA_HANDLED_BY]->(f:EnolaFact {enola_id: id})
RETURN DISTINCT h.methods AS methods, r.name AS path ORDER BY path`;

export const TESTS_OF = `UNWIND $ids AS id
MATCH (t:EnolaFact {kind: 'test_ref'})-[:ENOLA_CALLS]->(f:EnolaFact {enola_id: id})
RETURN DISTINCT t.repo_file AS file ORDER BY file`;

export const ROUTES = `MATCH (r:EnolaFact {kind: 'route'})-[h:ENOLA_HANDLED_BY]->(f:EnolaFact)
OPTIONAL MATCH (c:EnolaFact)-[m:ENOLA_MATCHES_ROUTE]->(r)
  WHERE any(x IN m.methods WHERE x IN h.methods)
RETURN h.methods AS methods, r.name AS path, f.enola_id AS handler, collect(DISTINCT c.enola_id) AS clients
ORDER BY path, methods`;

export const CLIENT_CALLERS = `UNWIND $ids AS id
MATCH (c:EnolaFact {enola_id: id})
OPTIONAL MATCH (c)-[:ENOLA_CALLER]->(f:EnolaFact)
RETURN DISTINCT c.repo AS repo, c.repo_file AS file, c.line AS line, f.enola_id AS caller`;

export const OUTSIDE = `UNWIND $ids AS id
MATCH (f:EnolaFact {enola_id: id})-[c:ENOLA_CALLS|ENOLA_INSTANTIATES]->(r:EnolaRef)
WHERE r.origin IS NOT NULL
RETURN r.target AS target, r.origin AS origin, count(DISTINCT f) AS callers ORDER BY callers DESC, target`;

export const PACKAGES = `MATCH (p:EnolaFact {kind: 'dependency', type: 'package'})
OPTIONAL MATCH (i:EnolaFact)-[:ENOLA_IMPORTS]->(p)
RETURN p.name AS purl, p.package_name AS name, p.resolved_version AS version, p.constraint AS constraint,
       p.dev AS dev, p.unresolved_lock AS lock, p.ecosystem AS ecosystem,
       collect(DISTINCT i.repo + '/' + i.repo_file) AS files
ORDER BY size(files) DESC, name`;
