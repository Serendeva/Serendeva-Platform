// Sentry has to start before anything it instruments is loaded: keep this import first.
import './instrument';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { cleanupOpenApiDoc } from 'nestjs-zod';
import { AppModule } from './app.module';
import { buildCorsOptions } from './config/cors.config';
import { areApiDocsEnabled, helmetOptions } from './config/security-headers.config';
import { configureProxyTrust } from './config/trust-proxy.config';
import { SocketIoAdapter } from './modules/notification/realtime/socket-io.adapter';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    rawBody: true,
  });
  app.useLogger(app.get(Logger));

  // Behind nginx every request arrives from the proxy; trust its X-Forwarded-For so per-IP rate limits
  // see the real client (TRUST_PROXY_HOPS=1 in docker-compose.prod.yml).
  configureProxyTrust(app, process.env);
  app.use(helmet(helmetOptions()));
  app.enableCors(buildCorsOptions(process.env));

  // Versioned API under /api/v1; /health stays at the root for probes.
  app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready', 'internal/jobs/*path'] });
  // Socket.io (job:* events) lives at the server root, with the same CORS origins as HTTP.
  app.useWebSocketAdapter(new SocketIoAdapter(app));
  app.use(cookieParser());
  app.enableShutdownHooks();

  // Swagger UI and the OpenAPI document are not served in production (see `areApiDocsEnabled`).
  const docsEnabled = areApiDocsEnabled(process.env);
  if (docsEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Séréndeva API')
      .setDescription('Core API for the Séréndeva platform.')
      .setVersion('0.1.0')
      .addBearerAuth()
      .build();
    const swaggerDoc = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('docs', app, cleanupOpenApiDoc(swaggerDoc));
  }

  const port = parseInt(process.env.PORT ?? '3001', 10);
  try {
    await app.listen(port);
  } catch (err) {
    // A second `pnpm dev` or a forgotten watcher is the usual cause: say so instead of a stack trace.
    if (err instanceof Error && 'code' in err && err.code === 'EADDRINUSE') {
      app.get(Logger).error(`Port ${port} is already in use. Stop the other API, or set PORT.`);
      process.exit(1);
    }
    throw err;
  }
  app
    .get(Logger)
    .log(`API listening on http://localhost:${port}${docsEnabled ? ' (docs: /docs)' : ''}`);
}

void bootstrap();
