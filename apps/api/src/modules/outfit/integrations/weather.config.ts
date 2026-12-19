import { registerAs } from '@nestjs/config';

/**
 * Weather for event suggestions (MET Norway Locationforecast).
 *
 * `WEATHER_USER_AGENT` is both the on-switch and the identification MET Norway requires: its terms ask for
 * the application or domain plus a contact address or website, and ban requests with a fake or generic
 * value. It is empty by default, so weather stays off (suggestions are made without it) until the owner
 * sets a real one; there is deliberately no built-in default.
 */
export const weatherConfig = registerAs('weather', () => ({
  userAgent: process.env.WEATHER_USER_AGENT?.trim() ?? '',
}));

export type WeatherConfig = ReturnType<typeof weatherConfig>;
