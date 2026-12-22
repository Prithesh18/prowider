CREATE TABLE IF NOT EXISTS services (
  id INT PRIMARY KEY,
  name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS providers (
  id INT PRIMARY KEY,
  name TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  subscription_active BOOLEAN NOT NULL DEFAULT FALSE,
  monthly_quota INT NOT NULL DEFAULT 10,
  remaining_quota INT NOT NULL DEFAULT 10 CHECK (remaining_quota BETWEEN 0 AND 10),
  quota_period CHAR(7) NOT NULL DEFAULT to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM')
);
CREATE TABLE IF NOT EXISTS provider_services (
  provider_id INT NOT NULL REFERENCES providers(id),
  service_id INT NOT NULL REFERENCES services(id),
  PRIMARY KEY (provider_id, service_id)
);
-- Allocation rules live in the database, so they survive restarts.
CREATE TABLE IF NOT EXISTS allocation_rules (
  service_id INT NOT NULL REFERENCES services(id),
  provider_id INT NOT NULL REFERENCES providers(id),
  rule_type TEXT NOT NULL CHECK (rule_type IN ('MANDATORY', 'POOL')),
  PRIMARY KEY (service_id, provider_id)
);
CREATE TABLE IF NOT EXISTS rotation_state (
  service_id INT PRIMARY KEY REFERENCES services(id),
  last_provider_id INT NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS leads (
  id SERIAL PRIMARY KEY,
  customer_name TEXT NOT NULL,
  mobile VARCHAR(10) NOT NULL,
  city TEXT NOT NULL,
  service_id INT NOT NULL REFERENCES services(id),
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ALLOCATED')),
  pending_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT leads_mobile_service_unique UNIQUE (mobile, service_id)
);
CREATE TABLE IF NOT EXISTS lead_assignments (
  id SERIAL PRIMARY KEY,
  lead_id INT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  provider_id INT NOT NULL REFERENCES providers(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (lead_id, provider_id)
);
CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  assignment_id INT NOT NULL UNIQUE REFERENCES lead_assignments(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SENT', 'FAILED')),
  attempts INT NOT NULL DEFAULT 0,
  last_error TEXT
);
CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  provider_id INT NOT NULL REFERENCES providers(id),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SUCCESS', 'FAILED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS payment_events (
  event_id TEXT PRIMARY KEY,
  payment_id INT NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  outcome TEXT NOT NULL,
  delivery_count INT NOT NULL DEFAULT 1,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT INTO services VALUES (1, 'Service 1'), (2, 'Service 2'), (3, 'Service 3')
ON CONFLICT DO NOTHING;
INSERT INTO providers (id, name)
SELECT i, 'Provider ' || i FROM generate_series(1, 8) i
ON CONFLICT DO NOTHING;
INSERT INTO provider_services
SELECT i, CASE WHEN i <= 4 THEN 1 ELSE 2 END FROM generate_series(1, 8) i
ON CONFLICT DO NOTHING;
INSERT INTO provider_services
SELECT i, 3 FROM generate_series(1, 8) i
ON CONFLICT DO NOTHING;
INSERT INTO allocation_rules VALUES
  (1,1,'MANDATORY'), (1,2,'POOL'), (1,3,'POOL'), (1,4,'POOL'),
  (2,5,'MANDATORY'), (2,6,'POOL'), (2,7,'POOL'), (2,8,'POOL'),
  (3,1,'MANDATORY'), (3,4,'MANDATORY'), (3,2,'POOL'), (3,3,'POOL'),
  (3,5,'POOL'), (3,6,'POOL'), (3,7,'POOL'), (3,8,'POOL')
ON CONFLICT DO NOTHING;
INSERT INTO rotation_state (service_id) VALUES (1), (2), (3)
ON CONFLICT DO NOTHING;
INSERT INTO settings VALUES ('fail_notifications', 'false')
ON CONFLICT DO NOTHING;
