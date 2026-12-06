-- The crew as the fixtures had them (lib/platform/fixtures/pipeline.ts). Emails come with Better Auth (M2).
INSERT INTO "crew" ("id", "name", "initials") VALUES
  ('aryan', 'Aryan', 'AK'),
  ('mayank', 'Mayank', 'MK'),
  ('hitendra', 'Hitendra', 'HK')
ON CONFLICT ("id") DO NOTHING;
