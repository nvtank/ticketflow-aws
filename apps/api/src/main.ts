import 'reflect-metadata';
import { startMetrics } from './monitoring/prometheus';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApplication } from './bootstrap';
import { parseEnvironment } from './config/environment';

async function bootstrap(): Promise<void> {
  const environment = parseEnvironment(process.env);
  const app = await NestFactory.create(AppModule);
  configureApplication(app, environment);
  if (process.env.TIXFLOW_ECS === 'true') {
    // Only the ALB security group may reach this listener, via CloudFront.
    app.getHttpAdapter().getInstance().set('trust proxy', 2);
    await app.listen(environment.API_PORT, '0.0.0.0');
    startMetrics(app);
  } else {
    await app.listen(environment.API_PORT, '127.0.0.1');
  }
  Logger.log(`TixFlow API: http://localhost:${environment.API_PORT}/api/v1`, 'Bootstrap');
}

void bootstrap().catch(() => {
  // Avoid printing connection strings or credentials from driver exceptions.
  Logger.error('API startup failed. Check configuration and local dependencies.', 'Bootstrap');
  process.exitCode = 1;
});
