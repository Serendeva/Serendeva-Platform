/** The fake file system's contents (a set of file:// URIs), installed by jest.setup.ts. */
export function localFiles(): Set<string> {
  return (global as unknown as { mockFiles: Set<string> }).mockFiles;
}
