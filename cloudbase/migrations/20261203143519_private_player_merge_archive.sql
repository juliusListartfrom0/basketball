CREATE TABLE player_media_private.player_merge_archive (
  retired_player_id text PRIMARY KEY,
  canonical_player_id text NOT NULL CHECK (canonical_player_id <> retired_player_id),
  retired_snapshot jsonb NOT NULL,
  canonical_snapshot jsonb NOT NULL,
  archived_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE player_media_private.player_merge_archive FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE player_media_private.player_merge_archive ENABLE ROW LEVEL SECURITY;
