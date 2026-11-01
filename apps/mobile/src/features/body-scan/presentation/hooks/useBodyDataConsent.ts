import { queryKeys } from '@serendeva/api-client';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type { BodyDataConsentResponse } from '@serendeva/types';
import { ConsentRepositoryImpl } from '../../data/repositories/ConsentRepositoryImpl';
import {
  hasBodyDataConsent,
  type Account,
} from '../../domain/entities/BodyDataConsent';
import { GrantBodyDataConsentUseCase } from '../../domain/usecases/GrantBodyDataConsentUseCase';
import { WithdrawBodyDataConsentUseCase } from '../../domain/usecases/WithdrawBodyDataConsentUseCase';

// Manual wiring, no DI container (MOBILE_ARCHITECTURE.md §5).
const repository = new ConsentRepositoryImpl();
const grantConsent = new GrantBodyDataConsentUseCase(repository);
const withdrawConsent = new WithdrawBodyDataConsentUseCase(repository);

// The whole account is cached under the shared "me" key, so the Profile reads the same entry.
const accountKey = queryKeys.auth.me();

/** Whether body data is allowed: true/false once known, undefined while loading or if the check failed. */
export function useBodyDataConsent(): UseQueryResult<boolean> {
  return useQuery({
    queryKey: accountKey,
    queryFn: ({ signal }) => repository.getAccount(signal),
    select: hasBodyDataConsent,
  });
}

/** Writes the new answer into the cached account, or asks for it afresh when nothing is cached. */
function useRememberConsent(): (granted: boolean) => void {
  const queryClient = useQueryClient();
  return granted => {
    if (queryClient.getQueryData<Account>(accountKey)) {
      queryClient.setQueryData<Account>(accountKey, account =>
        account ? { ...account, bodyDataConsent: granted } : account,
      );
    } else {
      void queryClient.invalidateQueries({ queryKey: accountKey });
    }
  };
}

export function useGrantBodyDataConsent(): UseMutationResult<
  BodyDataConsentResponse,
  Error,
  void
> {
  const remember = useRememberConsent();
  return useMutation({
    mutationFn: () => grantConsent.execute(),
    onSuccess: () => remember(true),
  });
}

export function useWithdrawBodyDataConsent(): UseMutationResult<
  BodyDataConsentResponse,
  Error,
  void
> {
  const remember = useRememberConsent();
  return useMutation({
    mutationFn: () => withdrawConsent.execute(),
    onSuccess: () => remember(false),
  });
}
