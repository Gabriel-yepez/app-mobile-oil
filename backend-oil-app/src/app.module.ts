import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { sinLimiteEstricto } from './common/decorators/limite-estricto.decorator';
import { validateEnv } from './config/env.validation';
import { PrismaModule } from './infra/prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { OilModule } from './modules/oil/oil.module';
import { BrandsModule } from './modules/brands/brands.module';
import { ShopsModule } from './modules/shops/shops.module';
import { ColorsModule } from './modules/colors/colors.module';
import { ExchangeRateModule } from './modules/exchange-rate/exchange-rate.module';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';
import { ScheduleModule } from '@nestjs/schedule';
import { NotificationsModule } from './modules/notifications/notifications.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      cache: true,
    }),
    // Dos limitadores: 'default' para todo, y 'auth' estricto para las rutas
    // que adivinan credenciales, que lo piden con @LimiteEstricto(). Usar
    // seguido las demás es comportamiento normal de la app; reintentar el
    // login no lo es.
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          { name: 'default', ttl: 60_000, limit: 100 },
          {
            name: 'auth',
            ttl: 60_000,
            limit: config.get<number>('THROTTLE_AUTH_LIMIT', 5),
            skipIf: sinLimiteEstricto,
          },
        ],
      }),
    }),
    PrismaModule,
    AuthModule,
    OilModule,
    BrandsModule,
    ShopsModule,
    ColorsModule,
    ExchangeRateModule,
    SubscriptionsModule,
    // EXCEPCIÓN CONSCIENTE a la regla de configuration.ts de no leer
    // process.env en crudo: la lista de `imports` se evalúa al construir el
    // decorador, antes de que exista el ConfigService, así que acá no hay
    // valor validado que consultar. Es la única lectura cruda del backend.
    //
    // Sin el interruptor, correr los e2e o levantar la app en local
    // registraría los cron y dispararía envíos de verdad.
    ...(process.env.PUSH_ENABLED === 'false' ? [] : [ScheduleModule.forRoot()]),
    NotificationsModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
