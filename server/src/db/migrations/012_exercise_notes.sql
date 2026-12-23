-- How a machine is set up: one short note for each exercise, by name as goals and sets are, so it holds on every day.
CREATE TABLE exercise_notes (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exercise_name text NOT NULL,
  note          text NOT NULL CHECK (char_length(note) BETWEEN 1 AND 120),
  UNIQUE (user_id, exercise_name)
);
