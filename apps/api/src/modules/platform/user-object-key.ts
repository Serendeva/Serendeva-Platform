/**
 * The shapes of the object keys the API and the worker write under `users/` (CONTRACTS_AND_EVENTS.md §6),
 * read back into the owner and entity they name. Anything that does not match exactly is `null`, and a
 * `null` is never deleted: an unfamiliar key is either a new key type nobody taught the sweep about or a
 * bug, and in both cases deleting on a guess cannot be undone.
 */
export type UserObjectKey =
  | { key: string; userId: string; kind: 'garment' | 'avatar' | 'outfit'; entityId: string }
  | { key: string; userId: string; kind: 'try-on'; entityId: string; jobId: string };

const ID = '[A-Za-z0-9_-]+';
/** A file name: no slash, never `.` or `..` (so a key cannot climb out of its folder). */
const FILE = '(?!\\.{1,2}$)[^/]+';

const FLAT = new RegExp(`^users/(${ID})/(garments|avatar|outfits)/(${ID})/${FILE}$`);
const TRY_ON = new RegExp(`^users/(${ID})/outfits/(${ID})/try-on/(${ID})/${FILE}$`);
const FLAT_KIND = { garments: 'garment', avatar: 'avatar', outfits: 'outfit' } as const;

export function parseUserObjectKey(key: string): UserObjectKey | null {
  const tryOn = TRY_ON.exec(key);
  if (tryOn) {
    const [, userId, entityId, jobId] = tryOn;
    if (userId && entityId && jobId) return { key, userId, kind: 'try-on', entityId, jobId };
  }
  const flat = FLAT.exec(key);
  if (flat) {
    const [, userId, folder, entityId] = flat;
    if (userId && folder && entityId && folder in FLAT_KIND) {
      return { key, userId, kind: FLAT_KIND[folder as keyof typeof FLAT_KIND], entityId };
    }
  }
  return null;
}
