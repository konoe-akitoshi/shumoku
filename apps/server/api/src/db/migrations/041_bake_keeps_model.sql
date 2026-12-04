-- A bake keeps the merged model and its record, not a graph: the graph is drawn from the model
-- when read. The artifact is a cache (rebuilt from the sources on the next read), so the old
-- rows are dropped rather than converted, and the never-written icon dimensions go with them.
DROP TABLE IF EXISTS topology_resolved_graph;

CREATE TABLE topology_resolved_graph (
  topology_id      TEXT PRIMARY KEY REFERENCES topologies(id) ON DELETE CASCADE,
  -- The merged NetworkModel, named by the registry's entities.
  model_json       TEXT NOT NULL,
  -- The merge's record beside it: { observation, entities }.
  record_json      TEXT NOT NULL,
  -- The drawn Scene.
  scene_json       TEXT NOT NULL,
  -- topologies.composition_revision this artifact was built from. Stale when it
  -- differs from the current revision.
  built_revision   INTEGER NOT NULL,
  -- Bumped in code when the resolve/layout algorithm changes, so old artifacts
  -- invalidate without a manual purge.
  resolver_version INTEGER NOT NULL,
  computed_at      INTEGER NOT NULL
);
