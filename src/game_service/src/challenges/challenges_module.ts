import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { challenge_entity } from './challenge_entity.js';
import { challenges_controller } from './challenges_controller.js';
import { challenges_service } from './challenges_service.js';

@Module({
  imports: [TypeOrmModule.forFeature([challenge_entity])],
  controllers: [challenges_controller],
  providers: [challenges_service],
  exports: [challenges_service],
})
export class challenges_module {}
