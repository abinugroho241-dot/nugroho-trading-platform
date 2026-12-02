-- Proposed PostgreSQL schema. Apply only after owner-authorized database provisioning.
CREATE TABLE IF NOT EXISTS indicator_versions (
  id uuid PRIMARY KEY, name text NOT NULL, version integer NOT NULL CHECK(version>0),
  parent_id uuid REFERENCES indicator_versions(id), formula jsonb NOT NULL,
  notes text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(name, version)
);
CREATE TABLE IF NOT EXISTS strategy_versions (
  id uuid PRIMARY KEY, name text NOT NULL, version integer NOT NULL CHECK(version>0),
  configuration jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(name, version)
);
CREATE TABLE IF NOT EXISTS research_runs (
  id uuid PRIMARY KEY, strategy_version_id uuid REFERENCES strategy_versions(id),
  indicator_version_id uuid REFERENCES indicator_versions(id), provider text NOT NULL,
  symbol text NOT NULL, asset text NOT NULL, interval text NOT NULL,
  from_date date NOT NULL, to_date date NOT NULL, observations integer NOT NULL CHECK(observations>=0),
  assumptions jsonb NOT NULL, results jsonb NOT NULL, validation text NOT NULL,
  decision text NOT NULL DEFAULT 'PENDING' CHECK(decision IN ('PENDING','APPROVED','REJECTED')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS approval_events (
  id uuid PRIMARY KEY, research_run_id uuid NOT NULL REFERENCES research_runs(id),
  decision text NOT NULL CHECK(decision IN ('APPROVED','REJECTED')), note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
