/**
 * The FROM/WHERE for creators anyone may see: listed (searchable, with a public slug) and on an active account. Its own
 * file, with no imports, so the public Worker (homepage) can use it without bundling profiles.ts and zod.
 */
export const PUBLIC_CREATOR = `FROM board_creator_profiles p JOIN users u ON u.id=p.user_id WHERE p.searchable=1 AND p.public_slug IS NOT NULL AND u.status='active'`;
