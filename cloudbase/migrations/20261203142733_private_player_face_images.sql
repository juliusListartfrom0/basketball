CREATE SCHEMA player_media_private;
REVOKE ALL ON SCHEMA player_media_private FROM PUBLIC, anon, authenticated, service_role;
CREATE TABLE player_media_private.player_face_images (
  sample_key text PRIMARY KEY CHECK (sample_key ~ '^[0-9a-f]{64}$'),
  player_id text NOT NULL CHECK (length(player_id) BETWEEN 1 AND 128),
  source_match text NOT NULL CHECK (source_match IN ('JQ3', 'S10')),
  source_row text NOT NULL,
  source_video text NOT NULL,
  source_second numeric(9,3) NOT NULL CHECK (source_second >= 0),
  mime_type text NOT NULL DEFAULT 'image/jpeg' CHECK (mime_type = 'image/jpeg'),
  width_px smallint NOT NULL CHECK (width_px > 0),
  height_px smallint NOT NULL CHECK (height_px > 0),
  image_sha256 text NOT NULL CHECK (image_sha256 ~ '^[0-9a-f]{64}$'),
  image_bytes bytea NOT NULL CHECK (octet_length(image_bytes) BETWEEN 1000 AND 262144 AND substring(image_bytes FROM 1 FOR 2) = decode('ffd8', 'hex') AND image_sha256 = encode(sha256(image_bytes), 'hex')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (player_id, image_sha256)
);
REVOKE ALL ON TABLE player_media_private.player_face_images FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE player_media_private.player_face_images ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE player_media_private.player_face_images IS 'Private basketball player video still images. No recognition vectors or client grants.';
