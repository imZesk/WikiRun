import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { load_app_config, type app_config } from '../config/app_config.js';
import { app_user_entity } from '../users/app_user_entity.js';
import { auth_controller } from './auth_controller.js';
import { auth_service } from './auth_service.js';
import { jwt_auth_guard, optional_jwt_auth_guard } from './jwt_auth_guard.js';

@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([app_user_entity]),
    JwtModule.registerAsync({
      useFactory: () => {
        const config: app_config = load_app_config();
        return {
          secret: config.jwt_secret,
          signOptions: { algorithm: 'HS256', expiresIn: config.jwt_expires_in as any },
          verifyOptions: { algorithms: ['HS256'] },
        };
      },
    }),
  ],
  controllers: [auth_controller],
  providers: [auth_service, jwt_auth_guard, optional_jwt_auth_guard],
  exports: [JwtModule, jwt_auth_guard, optional_jwt_auth_guard],
})
export class auth_module {}
