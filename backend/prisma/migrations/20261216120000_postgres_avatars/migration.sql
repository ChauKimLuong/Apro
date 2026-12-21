CREATE TABLE user_avatars (
  user_id uuid PRIMARY KEY CONSTRAINT fk_user_avatars_user REFERENCES users(id) ON DELETE CASCADE,
  checksum char(64) NOT NULL,
  size_bytes integer NOT NULL,
  content bytea NOT NULL,
  CONSTRAINT ck_avatar_size CHECK (size_bytes BETWEEN 1 AND 524288 AND size_bytes = octet_length(content)),
  CONSTRAINT ck_avatar_sha256 CHECK (checksum = encode(sha256(content), 'hex'))
);
