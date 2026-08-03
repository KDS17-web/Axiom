CREATE TABLE product_events(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  event text NOT NULL CHECK(event IN ('signup_completed','data_connected','insight_viewed','draft_viewed','checkout_started','checkout_completed')),
  payload jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX product_events_org_created_idx ON product_events(org_id, created_at);
CREATE INDEX product_events_org_idx ON product_events(org_id);
