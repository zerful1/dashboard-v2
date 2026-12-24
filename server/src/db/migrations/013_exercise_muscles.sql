-- What an exercise works, where the user has said so: by name, as machine notes are. Without a row the app goes by the name.
CREATE TABLE exercise_muscles (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exercise_name text NOT NULL,
  main          text[] NOT NULL,
  also          text[] NOT NULL,
  UNIQUE (user_id, exercise_name)
);
-- Which body the muscle map draws; null is the default one. Never read from sex, which is only for the calorie estimate.
ALTER TABLE profiles ADD COLUMN map_body text CHECK (map_body IN ('male', 'female'));
