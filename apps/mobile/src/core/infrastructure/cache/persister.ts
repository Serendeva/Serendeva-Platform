// Persister stub — persists React Query cache to AsyncStorage
//
// Nothing is persisted today. When it is, the body-measurement query (`['body-metrics', ...]`,
// features/body-scan) must be excluded, along with any other body data: it is consumer-private
// and must never reach the disk (AGENTS/SECURITY.md, DATA_LIFECYCLE.md).
export {};
