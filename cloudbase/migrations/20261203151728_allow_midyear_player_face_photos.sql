ALTER TABLE player_media_private.player_face_images
  DROP CONSTRAINT player_face_images_source_match_check,
  ADD CONSTRAINT player_face_images_source_match_check
    CHECK (source_match IN ('JQ3', 'S10', 'MIDYEAR20230603'));
