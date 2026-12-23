-- How many days a week a habit is meant for; NULL is every day. Nullable so older export files still restore.
ALTER TABLE habits ADD COLUMN per_week smallint CHECK (per_week BETWEEN 1 AND 6);
