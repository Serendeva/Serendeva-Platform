import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { OutfitRecommendData } from '@serendeva/types';
import { z } from 'zod';
import { CacheService } from '../../../infrastructure/cache/cache.service';
import { withTimeout } from '../../../infrastructure/cache/with-timeout';
import { conditionFromSymbol, daytimeFromSymbol } from './weather-condition';
import { isDaytimeHour, localHour } from './local-time';
import { weatherConfig } from './weather.config';

export const WEATHER_FETCH = Symbol('WEATHER_FETCH');
export type FetchFn = typeof fetch;

/** What `outfit:recommend` carries as `weather` (CONTRACTS_AND_EVENTS.md §3.7). */
export type WeatherContext = NonNullable<OutfitRecommendData['weather']>;

export interface ForecastRequest {
  readonly latitude: number;
  readonly longitude: number;
  /** When the weather is wanted (the event's start). */
  readonly at: Date;
  /** The event's IANA zone, used to tell day from night; null when it has none. */
  readonly timeZone: string | null;
}

const FORECAST_URL = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';

/** OPERATIONS_AND_RELIABILITY.md §7: the weather call gets 3 s, then the run goes ahead without it. */
const REQUEST_TIMEOUT_MS = 3_000;
/** Redis is on the request path; a slow Redis must cost a cache miss, not the request. */
const CACHE_TIMEOUT_MS = 500;

/**
 * MET Norway asks that coordinates have at most 4 decimals (5 or more can be refused with 403). Two
 * decimals (about 1 km) is finer than the forecast grid and lets nearby events share one cache entry.
 */
const COORDINATE_DECIMALS = 2;

/** Kept this long so an expired entry can still be revalidated with `If-Modified-Since` or served if MET Norway is down. */
const CACHE_TTL_S = 6 * 60 * 60;
/** Used when a response carries no usable `Expires`. */
const FALLBACK_FRESH_MS = 10 * 60 * 1000;

/** Forecast steps are 1 h for the first days and 6 h after; the nearest step is at most 3 h away. */
const MAX_STEP_DISTANCE_MS = 3 * 60 * 60 * 1000;
/** An event that started more than this long ago has no forecast to ask for. */
const PAST_TOLERANCE_MS = 60 * 60 * 1000;

const symbolSchema = z.object({ summary: z.object({ symbol_code: z.string() }) });

/** The part of MET Norway's compact response used here; the last entry has no `next_*` periods. */
const forecastResponseSchema = z.object({
  properties: z.object({
    timeseries: z.array(
      z.object({
        time: z.string(),
        data: z.object({
          instant: z.object({ details: z.object({ air_temperature: z.number() }) }),
          next_1_hours: symbolSchema.optional(),
          next_6_hours: symbolSchema.optional(),
          next_12_hours: symbolSchema.optional(),
        }),
      }),
    ),
  }),
});

const stepSchema = z.object({
  atMs: z.number(),
  tempC: z.number(),
  symbol: z.string().nullable(),
});

/** What is kept in Redis: the reduced series plus what is needed to revalidate it. */
const snapshotSchema = z.object({
  /** Do not ask MET Norway again before this (epoch ms; its `Expires` header). */
  expiresAtMs: z.number(),
  /** Its `Last-Modified` header, sent back as `If-Modified-Since`. */
  lastModified: z.string().nullable(),
  steps: z.array(stepSchema),
});
type Snapshot = z.infer<typeof snapshotSchema>;
type Step = z.infer<typeof stepSchema>;

/**
 * Forecast for one place and time, from MET Norway Locationforecast, for event suggestions.
 *
 * Weather is an extra: `forecastAt` never throws and answers null for anything that goes wrong (not
 * configured, bad coordinates, a past or far-off event, timeout, 203/429/5xx, malformed body), and the
 * run then goes ahead with `weather: null`. The platform makes the call, not the worker or the
 * phone, as MET Norway's terms ask, and keeps one cached forecast per ~1 km cell (Redis
 * `cache:weather:*`), revalidated with `If-Modified-Since` once its `Expires` has passed.
 * Coordinates are location data, so they are never logged.
 */
@Injectable()
export class WeatherClient {
  private readonly logger = new Logger(WeatherClient.name);

  constructor(
    @Inject(weatherConfig.KEY) private readonly config: ConfigType<typeof weatherConfig>,
    @Inject(WEATHER_FETCH) private readonly fetchFn: FetchFn,
    private readonly cache: CacheService,
  ) {}

  async forecastAt(
    request: ForecastRequest,
    now: Date = new Date(),
  ): Promise<WeatherContext | null> {
    try {
      return await this.lookup(request, now);
    } catch (err) {
      this.logger.warn(`Weather unavailable, continuing without it: ${reasonOf(err)}`);
      return null;
    }
  }

  private async lookup(request: ForecastRequest, now: Date): Promise<WeatherContext | null> {
    const { latitude, longitude, at } = request;
    if (this.config.userAgent === '') return null;
    if (!isCoordinate(latitude, 90) || !isCoordinate(longitude, 180)) return null;
    if (at.getTime() < now.getTime() - PAST_TOLERANCE_MS) return null;

    const lat = latitude.toFixed(COORDINATE_DECIMALS);
    const lon = longitude.toFixed(COORDINATE_DECIMALS);
    const snapshot = await this.snapshotFor(lat, lon, now);
    if (snapshot === null) return null;

    const step = nearestStep(snapshot.steps, at);
    return step === null ? null : this.toContext(step, request);
  }

  private toContext(step: Step, request: ForecastRequest): WeatherContext {
    const isDaytime =
      daytimeFromSymbol(step.symbol) ??
      isDaytimeHour(localHour(request.at, request.timeZone, request.longitude));
    return { tempC: step.tempC, condition: conditionFromSymbol(step.symbol), isDaytime };
  }

  /** A fresh cached forecast, else a revalidated or new one; a stale one when MET Norway cannot be reached. */
  private async snapshotFor(lat: string, lon: string, now: Date): Promise<Snapshot | null> {
    const key = `cache:weather:${lat},${lon}`;
    const cached = await this.readCache(key);
    if (cached !== null && now.getTime() < cached.expiresAtMs) return cached;

    try {
      const fresh = await this.fetchForecast(lat, lon, cached, now);
      await this.writeCache(key, fresh);
      return fresh;
    } catch (err) {
      this.logger.warn(
        `Forecast request failed${cached ? ', using the stored one' : ''}: ${reasonOf(err)}`,
      );
      return cached;
    }
  }

  private async fetchForecast(
    lat: string,
    lon: string,
    cached: Snapshot | null,
    now: Date,
  ): Promise<Snapshot> {
    const headers: Record<string, string> = {
      'User-Agent': this.config.userAgent,
      Accept: 'application/json',
    };
    if (cached?.lastModified) headers['If-Modified-Since'] = cached.lastModified;

    const response = await this.fetchFn(`${FORECAST_URL}?lat=${lat}&lon=${lon}`, {
      headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const expiresAtMs = expiryFrom(response.headers.get('Expires'), now);

    if (response.status === 304 && cached !== null) return { ...cached, expiresAtMs };
    // 203 means the product is deprecated or in beta and "should not be used in production".
    if (response.status !== 200) throw new Error(`MET Norway answered ${response.status}`);

    const parsed = forecastResponseSchema.parse(await response.json());
    const steps = parsed.properties.timeseries.map((entry) => ({
      atMs: Date.parse(entry.time),
      tempC: entry.data.instant.details.air_temperature,
      symbol:
        (entry.data.next_1_hours ?? entry.data.next_6_hours ?? entry.data.next_12_hours)?.summary
          .symbol_code ?? null,
    }));
    if (steps.length === 0 || steps.some((s) => Number.isNaN(s.atMs))) {
      throw new Error('MET Norway returned no usable forecast');
    }
    return { expiresAtMs, lastModified: response.headers.get('Last-Modified'), steps };
  }

  private async readCache(key: string): Promise<Snapshot | null> {
    try {
      const raw = await withTimeout(
        this.cache.client.get(key),
        CACHE_TIMEOUT_MS,
        'weather cache read',
      );
      if (raw === null) return null;
      const parsed = snapshotSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : null;
    } catch (err) {
      this.logger.warn(`Weather cache read failed: ${reasonOf(err)}`);
      return null;
    }
  }

  private async writeCache(key: string, snapshot: Snapshot): Promise<void> {
    try {
      await withTimeout(
        this.cache.client.set(key, JSON.stringify(snapshot), 'EX', CACHE_TTL_S),
        CACHE_TIMEOUT_MS,
        'weather cache write',
      );
    } catch (err) {
      this.logger.warn(`Weather cache write failed: ${reasonOf(err)}`);
    }
  }
}

function isCoordinate(value: number, limit: number): boolean {
  return Number.isFinite(value) && Math.abs(value) <= limit;
}

/** The server's `Expires` when it is a future date, otherwise a short fallback so a bad header cannot cause a request storm. */
function expiryFrom(header: string | null, now: Date): number {
  const parsed = header === null ? Number.NaN : Date.parse(header);
  return Number.isNaN(parsed) || parsed <= now.getTime()
    ? now.getTime() + FALLBACK_FRESH_MS
    : parsed;
}

/** The forecast step closest to `at`, or null when none is within one step (the event is past the horizon). */
function nearestStep(steps: readonly Step[], at: Date): Step | null {
  let best: Step | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const step of steps) {
    const distance = Math.abs(step.atMs - at.getTime());
    if (distance < bestDistance) {
      best = step;
      bestDistance = distance;
    }
  }
  return bestDistance <= MAX_STEP_DISTANCE_MS ? best : null;
}

function reasonOf(err: unknown): string {
  if (err instanceof z.ZodError) return 'the response is not the compact forecast';
  return err instanceof Error ? err.message : String(err);
}
