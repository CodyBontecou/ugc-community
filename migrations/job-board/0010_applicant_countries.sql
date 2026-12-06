-- Countries creators may apply from for a 100% remote job: a JSON array of ISO 3166-1 alpha-2 codes, e.g. ["US","CA"].
-- NULL means not set (open worldwide, or not reviewed yet). Google's JobPosting markup for remote jobs needs at
-- least one country, so the public job page only emits the markup when this is set.
ALTER TABLE board_jobs ADD COLUMN applicant_countries TEXT;

-- Structured submissions already say which countries they accept.
UPDATE board_jobs SET applicant_countries = json_extract(submission_terms, '$.eligibility.countries')
WHERE submission_terms IS NOT NULL
  AND json_extract(submission_terms, '$.eligibility.worldwide') = 0
  AND json_array_length(json_extract(submission_terms, '$.eligibility.countries')) > 0;
