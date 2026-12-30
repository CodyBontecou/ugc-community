-- Sign-ins no longer store the IP address (lib/auth/index.ts) and nothing reads it, so clear the ones already stored.
UPDATE sessions SET ip_address = NULL WHERE ip_address IS NOT NULL;
