-- Opt-in email lists (redesign canvas: EmailCapture / EmailMessages).
--   list 'jobs':     new reviewed jobs, every Monday (creators).
--   list 'creators': creators open to work that week (brands). Opt-in is recorded now; sending comes later.
-- One row per address and list. Double opt-in: a row starts 'pending' until its confirmation link is opened,
-- unless a signed-in account with a verified email turns it on (then it starts 'subscribed').
--   token:              unsubscribe / manage capability, put in every email. Random, not derived from the email.
--   confirm_token_hash: SHA-256 of the confirmation link token; cleared once confirmed.
--   confirm_count / confirm_window_at: confirmation emails sent in the current 24 hours, so the form can't be
--                       used to flood an address.
--   source:             where the sign-up happened (feed, hero, empty, job, guide, applied, posted, profile, settings).
CREATE TABLE email_subscribers (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL,
  list TEXT NOT NULL CHECK (list IN ('jobs', 'creators')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'subscribed', 'unsubscribed')),
  token TEXT NOT NULL UNIQUE,
  confirm_token_hash TEXT UNIQUE,
  confirm_sent_at TEXT,
  confirm_count INTEGER NOT NULL DEFAULT 0,
  confirm_window_at TEXT,
  user_id TEXT,
  source TEXT NOT NULL,
  created_at TEXT NOT NULL,
  confirmed_at TEXT,
  unsubscribed_at TEXT,
  unsubscribe_reason TEXT,
  UNIQUE (email, list)
);
CREATE INDEX email_subscribers_list_status ON email_subscribers(list, status);
CREATE INDEX email_subscribers_user ON email_subscribers(user_id);

-- One row per weekly email per subscriber, so a resumed or repeated run never sends an edition twice.
-- edition: the Monday it belongs to (YYYY-MM-DD, UTC).
CREATE TABLE email_sends (
  subscriber_id TEXT NOT NULL REFERENCES email_subscribers(id) ON DELETE CASCADE,
  edition TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sending', 'sent', 'failed')),
  message_id TEXT,
  sent_at TEXT NOT NULL,
  PRIMARY KEY (subscriber_id, edition)
);
