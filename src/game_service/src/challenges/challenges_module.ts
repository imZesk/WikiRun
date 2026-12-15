import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { clock } from '../common/clock.js';
import { themes_controller } from '../themes/themes_controller.js';
import { challenge_entity } from './challenge_entity.js';
import { challenges_controller } from './challenges_controller.js';
import { challenges_service } from './challenges_service.js';

@Module({
  imports: [TypeOrmModule.forFeature([challenge_entity])],
  controllers: [challenges_controller, themes_controller],
  providers: [challenges_service, clock],
  exports: [challenges_service],
})
export class challenges_module {}
