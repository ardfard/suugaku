-- Accounts (DESIGN.md §6b "Model data (tambahan)").
--
-- One account = one family. Profiles belong to an account. profiles.user_id is
-- nullable only so rows from before accounts survive this migration: the first
-- account to register claims them (and the legacy settings.parent_pin_hash),
-- see auth::register. New profiles always get a user_id.

CREATE TABLE users (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email            TEXT NOT NULL UNIQUE CHECK (email = lower(btrim(email))),
    password_hash    TEXT NOT NULL,
    parent_pin_hash  TEXT NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_login_at    TIMESTAMPTZ NULL
);

-- Only the SHA-256 of the session token is stored.
CREATE TABLE sessions (
    token_hash    BYTEA PRIMARY KEY,
    user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at    TIMESTAMPTZ NOT NULL,
    user_agent    TEXT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);

ALTER TABLE profiles ADD COLUMN user_id UUID NULL REFERENCES users(id) ON DELETE CASCADE;
CREATE INDEX profiles_user_idx ON profiles (user_id, created_at);
