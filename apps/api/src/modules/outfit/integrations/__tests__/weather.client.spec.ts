import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CacheService } from '../../../../infrastructure/cache/cache.service';
import { WeatherClient, type ForecastRequest } from '../weather.client';

const NOW = new Date('2026-12-06T12:00:00.000Z');
const UA = 'TestApp/1.0 https://example.org/contact';
const KEY = 'cache:weather:6.93,79.86';

interface Step {
  time: string;
  temp: number;
  next1?: string;
  next6?: string;
}

/** MET Norway's compact response, reduced to the fields the client reads. */
function forecast(steps: Step[]): unknown {
  return {
    properties: {
      timeseries: steps.map((s) => ({
        time: s.time,
        data: {
          instant: { details: { air_temperature: s.temp } },
          ...(s.next1 ? { next_1_hours: { summary: { symbol_code: s.next1 } } } : {}),
          ...(s.next6 ? { next_6_hours: { summary: { symbol_code: s.next6 } } } : {}),
        },
      })),
    },
  };
}

const HOURLY: Step[] = [
  { time: '2026-12-08T09:00:00Z', temp: 27, next1: 'partlycloudy_day' },
  { time: '2026-12-08T10:00:00Z', temp: 29.5, next1: 'rain' },
  { time: '2026-12-08T11:00:00Z', temp: 30, next1: 'clearsky_day' },
  { time: '2026-12-14T00:00:00Z', temp: 24, next6: 'fog' },
];

const respond = (status: number, body?: unknown, headers: Record<string, string> = {}): Response =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers });

const eventAt = (iso: string, overrides: Partial<ForecastRequest> = {}): ForecastRequest => ({
  latitude: 6.9271,
  longitude: 79.8612,
  at: new Date(iso),
  timeZone: 'Asia/Colombo',
  ...overrides,
});

function make(opts: { userAgent?: string; stored?: unknown } = {}) {
  const store = new Map<string, string>();
  if (opts.stored !== undefined) store.set(KEY, JSON.stringify(opts.stored));
  const client = {
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    set: vi.fn(async (key: string, value: string, _mode: string, _ttl: number) => {
      store.set(key, value);
      return 'OK';
    }),
  };
  const fetchFn = vi.fn(async (_url: unknown, _init?: unknown) => respond(200, forecast(HOURLY)));
  const weather = new WeatherClient(
    { userAgent: opts.userAgent ?? UA },
    fetchFn as unknown as typeof fetch,
    { client } as unknown as CacheService,
  );
  return { weather, fetchFn, client, store };
}

/** A cached forecast as the client stores it. */
const stored = (overrides: Record<string, unknown> = {}) => ({
  expiresAtMs: NOW.getTime() - 60_000, // already expired unless a test says otherwise
  lastModified: 'Sun, 06 Dec 2026 11:00:00 GMT',
  steps: [{ atMs: Date.parse('2026-12-08T10:00:00Z'), tempC: 18, symbol: 'snow' }],
  ...overrides,
});

describe('WeatherClient.forecastAt', () => {
  beforeEach(() => vi.clearAllMocks());

  describe('what it answers', () => {
    it('gives temperature, condition and daytime of the forecast step nearest the event', async () => {
      const { weather } = make();
      await expect(weather.forecastAt(eventAt('2026-12-08T10:10:00Z'), NOW)).resolves.toEqual({
        tempC: 29.5,
        condition: 'RAIN',
        isDaytime: true, // "rain" has no day/night variant, so 15:40 in Colombo decides
      });
    });

    it('takes day or night from the symbol when it has a variant, even against the clock', async () => {
      const { weather } = make();
      // 11:00 UTC is 16:30 in Colombo, but the symbol is the one MET Norway marked as day
      await expect(weather.forecastAt(eventAt('2026-12-08T11:00:00Z'), NOW)).resolves.toMatchObject(
        {
          condition: 'CLEAR',
          isDaytime: true,
        },
      );
    });

    it('works out daytime from the local hour when the symbol has no variant', async () => {
      const { weather } = make();
      // 10:00 UTC is 15:30 in Colombo (day) but 02:00 at UTC-8 (night); same symbol, "rain"
      await expect(weather.forecastAt(eventAt('2026-12-08T10:00:00Z'), NOW)).resolves.toMatchObject(
        {
          isDaytime: true,
        },
      );
      await expect(
        weather.forecastAt(
          eventAt('2026-12-08T10:00:00Z', { timeZone: 'America/Los_Angeles' }),
          NOW,
        ),
      ).resolves.toMatchObject({ isDaytime: false });
    });

    it('reads a six-hour step (later in the forecast) through next_6_hours', async () => {
      const { weather } = make();
      await expect(weather.forecastAt(eventAt('2026-12-13T22:00:00Z'), NOW)).resolves.toMatchObject(
        {
          tempC: 24,
          condition: 'FOG',
        },
      );
    });
  });

  describe('the request to MET Norway', () => {
    it('identifies the app, rounds the place to two decimals and asks for JSON', async () => {
      const { weather, fetchFn } = make();
      await weather.forecastAt(eventAt('2026-12-08T10:00:00Z'), NOW);

      expect(fetchFn).toHaveBeenCalledTimes(1);
      const [url, init] = fetchFn.mock.calls[0] as [
        string,
        { headers: Record<string, string>; signal: AbortSignal },
      ];
      expect(url).toBe(
        'https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=6.93&lon=79.86',
      );
      expect(init.headers).toMatchObject({ 'User-Agent': UA, Accept: 'application/json' });
      expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    it('keeps the reduced forecast for six hours under a per-place key, with the headers it revalidates by', async () => {
      const { weather, fetchFn, client, store } = make();
      const expires = 'Sun, 06 Dec 2026 12:30:00 GMT';
      const lastModified = 'Sun, 06 Dec 2026 11:45:00 GMT';
      fetchFn.mockResolvedValueOnce(
        respond(200, forecast(HOURLY), { Expires: expires, 'Last-Modified': lastModified }),
      );

      await weather.forecastAt(eventAt('2026-12-08T10:00:00Z'), NOW);

      expect(client.set).toHaveBeenCalledWith(KEY, expect.any(String), 'EX', 21_600);
      const kept = JSON.parse(store.get(KEY) ?? '{}') as { steps: unknown[] } & Record<
        string,
        unknown
      >;
      expect(kept).toMatchObject({ expiresAtMs: Date.parse(expires), lastModified });
      expect(kept.steps).toHaveLength(HOURLY.length);
    });
  });

  describe('when it answers null (and the run goes ahead without weather)', () => {
    it('is switched off until WEATHER_USER_AGENT is set: nothing is requested or cached', async () => {
      const { weather, fetchFn, client } = make({ userAgent: '' });
      await expect(weather.forecastAt(eventAt('2026-12-08T10:00:00Z'), NOW)).resolves.toBeNull();
      expect(fetchFn).not.toHaveBeenCalled();
      expect(client.get).not.toHaveBeenCalled();
    });

    it.each([
      ['a latitude past the pole', { latitude: 91 }],
      ['a longitude past the date line', { longitude: -181 }],
      ['a non-finite latitude', { latitude: Number.NaN }],
    ])('asks nothing for %s', async (_what, overrides) => {
      const { weather, fetchFn } = make();
      await expect(
        weather.forecastAt(eventAt('2026-12-08T10:00:00Z', overrides), NOW),
      ).resolves.toBeNull();
      expect(fetchFn).not.toHaveBeenCalled();
    });

    it('asks nothing for an event that started more than an hour ago', async () => {
      const { weather, fetchFn } = make();
      await expect(weather.forecastAt(eventAt('2026-12-06T10:30:00Z'), NOW)).resolves.toBeNull();
      expect(fetchFn).not.toHaveBeenCalled();
    });

    it('has nothing for an event beyond the end of the forecast', async () => {
      const { weather } = make();
      await expect(weather.forecastAt(eventAt('2026-12-30T10:00:00Z'), NOW)).resolves.toBeNull();
    });

    it.each([
      ['203 (the product is deprecated or in beta)', respond(203, forecast(HOURLY))],
      ['429 (rate limited)', respond(429)],
      ['403 (refused)', respond(403)],
      ['a 5xx error', respond(503)],
      ['an empty forecast', respond(200, forecast([]))],
      ['a body that is not the compact forecast', respond(200, { something: 'else' })],
      ['a body that is not JSON', new Response('<html>', { status: 200 })],
    ])('treats %s as no weather and caches nothing', async (_what, answer) => {
      const { weather, fetchFn, client } = make();
      fetchFn.mockResolvedValueOnce(answer);
      await expect(weather.forecastAt(eventAt('2026-12-08T10:00:00Z'), NOW)).resolves.toBeNull();
      expect(client.set).not.toHaveBeenCalled();
    });

    it('treats a network error or a timeout as no weather', async () => {
      const { weather, fetchFn } = make();
      fetchFn.mockRejectedValueOnce(new TypeError('fetch failed'));
      await expect(weather.forecastAt(eventAt('2026-12-08T10:00:00Z'), NOW)).resolves.toBeNull();
      fetchFn.mockRejectedValueOnce(new DOMException('timed out', 'TimeoutError'));
      await expect(weather.forecastAt(eventAt('2026-12-08T10:00:00Z'), NOW)).resolves.toBeNull();
    });
  });

  describe('the cache', () => {
    it('does not ask again while the stored forecast has not expired', async () => {
      const { weather, fetchFn } = make({
        stored: stored({ expiresAtMs: NOW.getTime() + 60_000 }),
      });
      await expect(weather.forecastAt(eventAt('2026-12-08T10:00:00Z'), NOW)).resolves.toMatchObject(
        {
          tempC: 18,
          condition: 'SNOW',
        },
      );
      expect(fetchFn).not.toHaveBeenCalled();
    });

    it('revalidates an expired forecast with If-Modified-Since and keeps it on 304', async () => {
      const { weather, fetchFn, store } = make({ stored: stored() });
      fetchFn.mockResolvedValueOnce(
        respond(304, undefined, { Expires: 'Sun, 06 Dec 2026 13:00:00 GMT' }),
      );

      await expect(weather.forecastAt(eventAt('2026-12-08T10:00:00Z'), NOW)).resolves.toMatchObject(
        {
          tempC: 18,
        },
      );

      const init = fetchFn.mock.calls[0]?.[1] as { headers: Record<string, string> };
      expect(init.headers['If-Modified-Since']).toBe('Sun, 06 Dec 2026 11:00:00 GMT');
      const kept = JSON.parse(store.get(KEY) ?? '{}') as {
        expiresAtMs: number;
        lastModified: string;
      };
      expect(kept.expiresAtMs).toBe(Date.parse('Sun, 06 Dec 2026 13:00:00 GMT'));
      expect(kept.lastModified).toBe('Sun, 06 Dec 2026 11:00:00 GMT');
    });

    it('replaces an expired forecast when MET Norway sends a new one', async () => {
      const { weather } = make({ stored: stored() });
      await expect(weather.forecastAt(eventAt('2026-12-08T10:00:00Z'), NOW)).resolves.toMatchObject(
        {
          tempC: 29.5,
        },
      );
    });

    it('uses the stored forecast, stale, when MET Norway cannot be reached', async () => {
      const { weather, fetchFn } = make({ stored: stored() });
      fetchFn.mockResolvedValueOnce(respond(429));
      await expect(weather.forecastAt(eventAt('2026-12-08T10:00:00Z'), NOW)).resolves.toMatchObject(
        {
          tempC: 18,
        },
      );
    });

    it('falls back to a short wait when Expires is missing or already past, so a bad header cannot cause a request storm', async () => {
      const { weather, store } = make();
      await weather.forecastAt(eventAt('2026-12-08T10:00:00Z'), NOW);
      const kept = JSON.parse(store.get(KEY) ?? '{}') as { expiresAtMs: number };
      expect(kept.expiresAtMs).toBe(NOW.getTime() + 10 * 60 * 1000);
    });

    it('ignores a stored value that is not the expected shape and asks MET Norway', async () => {
      const { weather, fetchFn } = make({ stored: { junk: true } });
      await expect(weather.forecastAt(eventAt('2026-12-08T10:00:00Z'), NOW)).resolves.toMatchObject(
        {
          tempC: 29.5,
        },
      );
      expect(fetchFn).toHaveBeenCalledTimes(1);
    });

    it('still answers when Redis fails: a miss on read, a lost write', async () => {
      const { weather, client } = make();
      client.get.mockRejectedValueOnce(new Error('redis down'));
      client.set.mockRejectedValueOnce(new Error('redis down'));
      await expect(weather.forecastAt(eventAt('2026-12-08T10:00:00Z'), NOW)).resolves.toMatchObject(
        {
          tempC: 29.5,
        },
      );
    });
  });
});
