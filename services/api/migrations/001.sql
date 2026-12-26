CREATE TABLE IF NOT EXISTS project(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), singleton boolean UNIQUE DEFAULT true CHECK(singleton),
 revision bigint NOT NULL DEFAULT 1, epoch int NOT NULL DEFAULT 0, state jsonb NOT NULL,
 run jsonb, workspace jsonb, updated timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS account(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project uuid NOT NULL REFERENCES project,
 login text NOT NULL, secret text NOT NULL, role text NOT NULL CHECK(role IN ('owner','operator','viewer','actor')),
 family text GENERATED ALWAYS AS (CASE WHEN role='actor' THEN 'actor' ELSE 'admin' END) STORED,
 disabled boolean DEFAULT false, UNIQUE(project,login,family));
CREATE TABLE IF NOT EXISTS device(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project uuid NOT NULL REFERENCES project,
 label text NOT NULL, pairing text UNIQUE, expires timestamptz DEFAULT now()+interval '10 minutes',
 credential text UNIQUE, actor uuid REFERENCES account, info jsonb DEFAULT '{}', last_seen timestamptz, revoked boolean DEFAULT false);
CREATE TABLE IF NOT EXISTS session(
 hash text PRIMARY KEY, refresh text UNIQUE, account uuid NOT NULL REFERENCES account,
 device uuid REFERENCES device, expires timestamptz DEFAULT now()+interval '30 minutes',
 until_at timestamptz DEFAULT now()+interval '14 days', push text);
CREATE TABLE IF NOT EXISTS asset(
 id uuid PRIMARY KEY, project uuid NOT NULL REFERENCES project, owner uuid NOT NULL REFERENCES account, device uuid REFERENCES device,
 take uuid, epoch int, size bigint CHECK(size BETWEEN 1 AND 1073741824), sha text NOT NULL,
 video boolean NOT NULL, options jsonb, status text DEFAULT 'uploading', lease timestamptz, tries int DEFAULT 0,
 versions jsonb DEFAULT '{}', error text, created timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS chunk(asset uuid REFERENCES asset, part int, sha text, PRIMARY KEY(asset,part));
CREATE TABLE IF NOT EXISTS scene(id uuid PRIMARY KEY, project uuid NOT NULL REFERENCES project, title text, config jsonb, baseline jsonb, created timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS take(id uuid PRIMARY KEY, project uuid NOT NULL REFERENCES project, scene uuid REFERENCES scene, epoch int UNIQUE, run jsonb, state jsonb, created timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS effect(take uuid NOT NULL, cue uuid NOT NULL, effect_index int DEFAULT 0, created timestamptz DEFAULT now(),PRIMARY KEY(take,cue,effect_index));
CREATE TABLE IF NOT EXISTS mutation(account uuid REFERENCES account, key text, hash text, result jsonb, created timestamptz DEFAULT now(),PRIMARY KEY(account,key));
CREATE TABLE IF NOT EXISTS outbox(seq bigserial PRIMARY KEY, id uuid DEFAULT gen_random_uuid(),project uuid REFERENCES project, take uuid,epoch int,revision bigint,actor uuid, type text, created timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS heartbeat(name text PRIMARY KEY,seen timestamptz);
CREATE TABLE IF NOT EXISTS delivery(id uuid, account uuid REFERENCES account, session text, status text, created timestamptz DEFAULT now(),PRIMARY KEY(id,session));
CREATE TABLE IF NOT EXISTS backup_asset(
 backup text NOT NULL, asset uuid NOT NULL REFERENCES asset, created timestamptz DEFAULT now(),
 PRIMARY KEY(backup,asset));
CREATE TABLE IF NOT EXISTS retired_asset(
 id uuid PRIMARY KEY, project uuid NOT NULL REFERENCES project, operator uuid NOT NULL REFERENCES account,
 versions jsonb NOT NULL, created timestamptz DEFAULT now(), removed timestamptz);

-- Additive feature revision. Older binaries can continue to operate with these tables present.
CREATE TABLE IF NOT EXISTS director_revision(
 id uuid PRIMARY KEY, project uuid NOT NULL REFERENCES project, kind text NOT NULL CHECK(kind IN ('pack','world')),
 title text NOT NULL, body jsonb NOT NULL, created timestamptz NOT NULL DEFAULT now(), retired boolean NOT NULL DEFAULT false);
CREATE INDEX IF NOT EXISTS director_project ON director_revision(project,kind,created);
CREATE TABLE IF NOT EXISTS director_name(
 project uuid REFERENCES project, username text NOT NULL, identity text NOT NULL, PRIMARY KEY(project,username));

-- Additive generation 2. Old readers can ignore these tables and nullable columns.
ALTER TABLE project ADD COLUMN IF NOT EXISTS library_clock timestamptz DEFAULT now();
ALTER TABLE session ADD COLUMN IF NOT EXISTS full_at timestamptz;
ALTER TABLE account ADD COLUMN IF NOT EXISTS removed_at timestamptz;
ALTER TABLE account ADD COLUMN IF NOT EXISTS last_login timestamptz;
ALTER TABLE device ADD COLUMN IF NOT EXISTS assigned uuid REFERENCES account;
CREATE TABLE IF NOT EXISTS receiver(
 device uuid PRIMARY KEY REFERENCES device, actor uuid NOT NULL REFERENCES account,
 lease uuid NOT NULL, seen bigint NOT NULL, deadline bigint NOT NULL, problem text NOT NULL,
 permission boolean NOT NULL, channel boolean NOT NULL, test uuid);
CREATE TABLE IF NOT EXISTS queue_revision(
 id uuid PRIMARY KEY, project uuid NOT NULL REFERENCES project, series uuid NOT NULL, body jsonb NOT NULL,
 created timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE INDEX IF NOT EXISTS queue_history ON queue_revision(project,series,created DESC);
CREATE TABLE IF NOT EXISTS playback(
 id uuid PRIMARY KEY, project uuid NOT NULL REFERENCES project, revision uuid REFERENCES queue_revision,
 device uuid REFERENCES device, actor uuid REFERENCES account, epoch int NOT NULL, body jsonb NOT NULL,
 created timestamptz NOT NULL DEFAULT clock_timestamp(), ended timestamptz);
CREATE UNIQUE INDEX IF NOT EXISTS one_playback ON playback(project) WHERE ended IS NULL;
CREATE TABLE IF NOT EXISTS card(
 run uuid REFERENCES playback, event uuid NOT NULL, detail jsonb NOT NULL, dispatched bigint NOT NULL,
 receipts jsonb NOT NULL DEFAULT '{}', PRIMARY KEY(run,event));
CREATE TABLE IF NOT EXISTS library_revision(
 project uuid REFERENCES project, subject uuid NOT NULL, revision uuid PRIMARY KEY, body jsonb NOT NULL,
 created timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE IF NOT EXISTS enrolment(
 device uuid PRIMARY KEY REFERENCES device, lookup text UNIQUE, verifier text NOT NULL, deadline bigint NOT NULL);
CREATE TABLE IF NOT EXISTS trusted_browser(
 id uuid PRIMARY KEY, account uuid NOT NULL REFERENCES account, proof text UNIQUE NOT NULL, verifier text NOT NULL,
 attempts int NOT NULL DEFAULT 0, retry bigint NOT NULL DEFAULT 0, deadline bigint NOT NULL);
CREATE TABLE IF NOT EXISTS setup_grant(
 account uuid PRIMARY KEY REFERENCES account, proof text UNIQUE NOT NULL, deadline bigint NOT NULL);
CREATE TABLE IF NOT EXISTS access_audit(
 id bigserial PRIMARY KEY, principal uuid, subject uuid, operation text, outcome text, created timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS pin_window(
 scope text PRIMARY KEY, attempts int NOT NULL DEFAULT 0, resets bigint NOT NULL);
