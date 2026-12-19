import { registerAs } from '@nestjs/config';

/**
 * Whether `POST /avatar/try-on` does anything. Off unless the literal `true`: the 2D try-on renderer
 * (`avatar:render-try-on`) has no worker yet, so a request would queue a job nobody consumes and the
 * app would show a status that never ends. Set `TRY_ON_ENABLED=true` only together with a worker
 * handler for that job type.
 */
export const tryOnConfig = registerAs('tryOn', () => ({
  enabled: process.env.TRY_ON_ENABLED === 'true',
}));
