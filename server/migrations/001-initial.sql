CREATE TABLE organizations (
  id uuid PRIMARY KEY, name text NOT NULL, email text UNIQUE NOT NULL,
  phone text NOT NULL, password_hash text NOT NULL, logo text NOT NULL, description text NOT NULL
);
CREATE TABLE sessions (
  token_hash text PRIMARY KEY, org_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_expiry ON sessions (expires_at);
CREATE TABLE events (
  id uuid PRIMARY KEY, org_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
  slug text UNIQUE NOT NULL, title text NOT NULL, starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL, opens_at timestamptz NOT NULL, closes_at timestamptz NOT NULL,
  capacity integer NOT NULL CHECK (capacity > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','cancelled')),
  manually_closed boolean NOT NULL DEFAULT false, config jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX events_organization ON events (org_id, starts_at);
CREATE TABLE tickets (
  id uuid PRIMARY KEY, event_id uuid NOT NULL REFERENCES events ON DELETE CASCADE,
  name text NOT NULL, quantity integer NOT NULL CHECK (quantity > 0), UNIQUE (event_id, id)
);
CREATE TABLE registrations (
  id uuid PRIMARY KEY, event_id uuid NOT NULL REFERENCES events ON DELETE CASCADE,
  ticket_id uuid NOT NULL, email text NOT NULL, participant_name text NOT NULL,
  phone text NOT NULL, answers jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(event_id,email), FOREIGN KEY (event_id,ticket_id) REFERENCES tickets(event_id,id) ON DELETE CASCADE
);
CREATE INDEX registrations_event_date ON registrations(event_id,created_at DESC);
CREATE INDEX registrations_ticket ON registrations(ticket_id);
CREATE TABLE email_outbox (
  registration_id uuid PRIMARY KEY REFERENCES registrations ON DELETE CASCADE,
  recipient text NOT NULL, subject text NOT NULL, body text NOT NULL, attempts integer NOT NULL DEFAULT 0,
  next_attempt timestamptz NOT NULL DEFAULT now(), sent_at timestamptz
);
