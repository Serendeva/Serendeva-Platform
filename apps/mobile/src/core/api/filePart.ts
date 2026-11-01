import { File } from 'expo-file-system';

/**
 * A local file (an image the app just saved) as a multipart form part.
 *
 * Expo SDK 57 replaces the global `fetch` with its own, which encodes the body itself and
 * cannot read React Native's older `{ uri, name, type }` file part: it throws
 * "Unsupported FormDataPart implementation", which the API client reports as
 * "Can't reach Séréndeva" although no request was sent. An `expo-file-system` `File` is a
 * `Blob` that Expo's `fetch` reads (`bytes()`), and its name and MIME type come from the file.
 *
 * The API checks the real image format from the bytes, not the name or type, so the file
 * name the caller used to pass no longer matters.
 */
export function localFilePart(uri: string): Blob {
  return new File(uri);
}
