-- Days away or ill. They don't break a streak or count towards a weekly average; anything logged on one still counts.
CREATE TABLE time_off (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  start_date date NOT NULL,
  end_date   date NOT NULL,
  reason     text CHECK (char_length(reason) <= 24),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date),
  -- Two can't start on one day: how a restore knows a row it already has.
  UNIQUE (user_id, start_date)
);
