import type { DataExportStatusResponse } from '@serendeva/types';
import { fail, ok, respond, type FakeResponse } from './http';

/** The export status API; building the file remains the worker's responsibility. */
export function exportRoute(
  method: string,
  state: { dataExport: DataExportStatusResponse | null },
): FakeResponse {
  if (method === 'GET') {
    return state.dataExport
      ? ok(state.dataExport)
      : fail(404, 'EXPORT_NOT_FOUND');
  }
  if (method === 'POST') {
    if (state.dataExport?.status === 'PENDING')
      return fail(409, 'EXPORT_ALREADY_RUNNING');
    state.dataExport = {
      id: 'export_1',
      status: 'PENDING',
      requestedAt: new Date().toISOString(),
      readyAt: null,
      expiresAt: null,
      downloadUrl: null,
    };
    return respond(202, { success: true, data: state.dataExport });
  }
  return fail(405, 'METHOD_NOT_ALLOWED');
}
