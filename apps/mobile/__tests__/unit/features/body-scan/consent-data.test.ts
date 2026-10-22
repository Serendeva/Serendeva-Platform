import { setApiAuthHandlers } from '../../../../src/core/api/client';
import { ConsentRemoteDataSource } from '../../../../src/features/body-scan/data/datasources/ConsentRemoteDataSource';
import { ConsentRepositoryImpl } from '../../../../src/features/body-scan/data/repositories/ConsentRepositoryImpl';
import { GrantBodyDataConsentUseCase } from '../../../../src/features/body-scan/domain/usecases/GrantBodyDataConsentUseCase';
import { WithdrawBodyDataConsentUseCase } from '../../../../src/features/body-scan/domain/usecases/WithdrawBodyDataConsentUseCase';
import {
  bodyOf,
  call,
  fail,
  mockFetch,
  ok,
  type FetchMock,
} from '../../../helpers/http';

const PROFILE = {
  id: 'usr_1',
  email: 'ada@example.com',
  firstName: 'Ada',
  lastName: 'Lovelace',
  role: 'CONSUMER',
  isVerified: true,
  skinTone: null,
  bodyDataConsent: false,
  createdAt: '2026-10-18T08:00:00.000Z',
};

describe('body-data consent data layer', () => {
  let fetchMock: FetchMock;
  const remote = new ConsentRemoteDataSource();

  beforeEach(() => {
    fetchMock = mockFetch();
    setApiAuthHandlers({
      getAccessToken: () => 'access-1',
      refreshAccessToken: async () => null,
    });
  });

  it('reads the account, consent flag included, from GET /users/me', async () => {
    fetchMock.mockResolvedValue(ok(PROFILE));

    await expect(remote.getAccount()).resolves.toEqual(PROFILE);

    const { url, init } = call(fetchMock);
    expect(new URL(url).pathname).toBe('/api/v1/users/me');
    expect(init.method).toBe('GET');
  });

  it('grants with PUT { granted: true }', async () => {
    fetchMock.mockResolvedValue(
      ok({ bodyDataConsent: true, grantedAt: '2026-10-22T08:00:00.000Z' }),
    );

    await expect(remote.setConsent(true)).resolves.toEqual({
      bodyDataConsent: true,
      grantedAt: '2026-10-22T08:00:00.000Z',
    });

    const { url, init } = call(fetchMock);
    expect(new URL(url).pathname).toBe('/api/v1/users/me/consents/body-data');
    expect(init.method).toBe('PUT');
    expect(bodyOf(init)).toEqual({ granted: true });
  });

  it('withdraws with PUT { granted: false }', async () => {
    fetchMock.mockResolvedValue(
      ok({ bodyDataConsent: false, grantedAt: null }),
    );

    await remote.setConsent(false);

    expect(bodyOf(call(fetchMock).init)).toEqual({ granted: false });
  });

  it('lets a failed request through for the screen to word', async () => {
    fetchMock.mockResolvedValue(fail(404, 'USER_NOT_FOUND'));

    await expect(remote.setConsent(true)).rejects.toMatchObject({
      code: 'USER_NOT_FOUND',
    });
  });

  it('runs grant and withdraw through the repository', async () => {
    fetchMock.mockResolvedValue(ok({ bodyDataConsent: true, grantedAt: null }));
    const repository = new ConsentRepositoryImpl(remote);

    await new GrantBodyDataConsentUseCase(repository).execute();
    await new WithdrawBodyDataConsentUseCase(repository).execute();

    expect(fetchMock.mock.calls.map(([, init]) => bodyOf(init))).toEqual([
      { granted: true },
      { granted: false },
    ]);
  });
});
