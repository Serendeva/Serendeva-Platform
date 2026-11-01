import type { BodyDataConsentResponse } from '@serendeva/types';
import type { Account } from '../../domain/entities/BodyDataConsent';
import type { ConsentRepository } from '../../domain/repositories/ConsentRepository';
import { ConsentRemoteDataSource } from '../datasources/ConsentRemoteDataSource';

export class ConsentRepositoryImpl implements ConsentRepository {
  constructor(private readonly remote = new ConsentRemoteDataSource()) {}

  getAccount(signal?: AbortSignal): Promise<Account> {
    return this.remote.getAccount(signal);
  }

  setConsent(granted: boolean): Promise<BodyDataConsentResponse> {
    return this.remote.setConsent(granted);
  }
}
