import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { cleanupOpenApiDoc } from 'nestjs-zod';
import { AppModule } from './app.module';
import { SocketIoAdapter } from './modules/notification/realtime/socket-io.adapter';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true, rawBody: true });
  app.useLogger(app.get(Logger));

  app.use(helmet());
  app.enableCors({
    origin: [
      process.env.WEB_ORIGIN ?? 'http://localhost:3000',
      process.env.MOBILE_ORIGIN ?? 'http://localhost:8081',
    ],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });

  // Versioned API under /api/v1; /health stays at the root for probes.
  app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready', 'internal/jobs/(.*)'] });
  // Socket.io (job:* events) lives at the server root, with the same CORS origins as HTTP.
  app.useWebSocketAdapter(new SocketIoAdapter(app));
  app.use(cookieParser());
  app.enableShutdownHooks();

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Séréndeva API')
    .setDescription('Core API for the Séréndeva platform.')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  const swaggerDoc = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, cleanupOpenApiDoc(swaggerDoc));

  const port = parseInt(process.env.PORT ?? '3001', 10);
  await app.listen(port);
  app.get(Logger).log(`API listening on http://localhost:${port} (docs: /docs)`);
}

void bootstrap();
