BEGIN;

LOCK TABLE request_attachments IN ACCESS EXCLUSIVE MODE;
CREATE TABLE attachment_blobs (
  checksum char(64) NOT NULL,
  size_bytes integer NOT NULL,
  content bytea NOT NULL,
  PRIMARY KEY (checksum, size_bytes),
  CONSTRAINT ck_attachment_blob_size CHECK (
    size_bytes BETWEEN 1 AND 2097152 AND size_bytes = octet_length(content)
  ),
  CONSTRAINT ck_attachment_blob_sha256 CHECK (checksum = encode(sha256(content), 'hex'))
);

ALTER TABLE request_attachments ADD COLUMN checksum char(64);
UPDATE request_attachments SET checksum = encode(sha256(content), 'hex');
INSERT INTO attachment_blobs (checksum, size_bytes, content)
  SELECT DISTINCT ON (checksum, size_bytes) checksum, size_bytes, content FROM request_attachments;

-- Check every original byte before removing inline data. IDs and submission links stay intact.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM request_attachments a LEFT JOIN attachment_blobs b USING (checksum, size_bytes)
    WHERE b.content IS DISTINCT FROM a.content
  ) THEN
    RAISE EXCEPTION 'Attachment migration failed verification';
  END IF;
END $$;

ALTER TABLE request_attachments
  ALTER COLUMN checksum SET NOT NULL,
  ADD CONSTRAINT fk_attachment_blob FOREIGN KEY (checksum, size_bytes)
    REFERENCES attachment_blobs(checksum, size_bytes) ON UPDATE NO ACTION ON DELETE NO ACTION,
  DROP COLUMN content;
CREATE INDEX ix_request_attachment_blob ON request_attachments(checksum, size_bytes);
CREATE INDEX ix_request_attachment_uploader ON request_attachments(uploaded_by_assignment_id);
COMMIT;
