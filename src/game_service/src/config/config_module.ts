import { Global, Module } from '@nestjs/common';
import { APP_CONFIG, load_app_config } from './app_config.js';

@Global()
@Module({
  providers: [{ provide: APP_CONFIG, useFactory: load_app_config }],
  exports: [APP_CONFIG],
})
export class config_module {}
