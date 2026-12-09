ALTER TABLE organizations ADD COLUMN role text NOT NULL DEFAULT 'organizer'
  CHECK (role IN ('organizer','admin'));
ALTER TABLE organizations ADD COLUMN active boolean NOT NULL DEFAULT true;
ALTER TABLE events ADD COLUMN moderated boolean NOT NULL DEFAULT false;

CREATE TABLE registration_files (
  registration_id uuid NOT NULL REFERENCES registrations ON DELETE CASCADE,
  field_id uuid NOT NULL, filename text NOT NULL, mime_type text NOT NULL,
  contents bytea NOT NULL CHECK (octet_length(contents) BETWEEN 1 AND 2097152),
  PRIMARY KEY (registration_id,field_id)
);
CREATE TABLE event_reports (
  id uuid PRIMARY KEY, event_id uuid NOT NULL REFERENCES events ON DELETE CASCADE,
  reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE INDEX event_reports_open ON event_reports (event_id) WHERE resolved_at IS NULL;
ALTER TABLE registration_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_reports ENABLE ROW LEVEL SECURITY;
