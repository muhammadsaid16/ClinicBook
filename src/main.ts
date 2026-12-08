import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule, ObserveInstrument } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    instrument: ObserveInstrument,
    // rawBody is required to verify payment webhook HMAC signatures.
    rawBody: true,
  });

  app.enableCors({
    origin: process.env.FRONTEND_ORIGIN ?? 'http://localhost:3101',
    credentials: true,
  });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('ClinicBook API')
    .setDescription(
      'Appointment booking platform: clinics, doctors, availability, bookings, payments (mock provider + signed webhooks), notifications and real-time events.',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, document);

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`ClinicBook API listening on http://localhost:${port} (docs: /docs)`);
}
await bootstrap();
