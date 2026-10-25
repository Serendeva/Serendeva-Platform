import { useRef } from 'react';
import { queryKeys } from '@serendeva/api-client';
import type { DataExportStatusResponse } from '@serendeva/types';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
  type UseMutationResult,
} from '@tanstack/react-query';
import { isApiError } from '../../../core/api/errors';
import { profileApi } from '../api/profile.api';

const exportKey = [...queryKeys.auth.me(), 'data-export'] as const;
export const EXPORT_POLL_MS = 5_000;
export const MAX_EXPORT_POLL_MS = 3 * 60_000;

/** Poll only while this screen is visible, the export is pending, and the last read succeeded. */
export function useDataExport(isFocused: boolean): {
  readonly status: UseQueryResult<DataExportStatusResponse | null>;
  readonly request: UseMutationResult<DataExportStatusResponse, Error, void>;
} {
  const client = useQueryClient();
  const waitingSince = useRef<number | null>(null);
  const status = useQuery({
    queryKey: exportKey,
    enabled: isFocused,
    queryFn: async ({ signal }): Promise<DataExportStatusResponse | null> => {
      try {
        return await profileApi.getExport(signal);
      } catch (error) {
        if (isApiError(error, 'EXPORT_NOT_FOUND')) return null;
        throw error;
      }
    },
    refetchInterval: query => {
      if (
        !isFocused ||
        query.state.status === 'error' ||
        query.state.data?.status !== 'PENDING'
      ) {
        waitingSince.current = null;
        return false;
      }
      waitingSince.current ??= Date.now();
      return Date.now() - waitingSince.current < MAX_EXPORT_POLL_MS
        ? EXPORT_POLL_MS
        : false;
    },
  });
  const request = useMutation({
    mutationFn: profileApi.requestExport,
    onSuccess: data => {
      waitingSince.current = Date.now();
      client.setQueryData(exportKey, data);
    },
    onError: error => {
      // Another phone may already have requested one. Read that export instead of starting a second.
      if (isApiError(error, 'EXPORT_ALREADY_RUNNING')) {
        void client.invalidateQueries({ queryKey: exportKey });
      }
    },
  });
  return { status, request };
}
