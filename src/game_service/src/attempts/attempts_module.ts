import { Module } from '@nestjs/common';
import { challenges_module } from '../challenges/challenges_module.js';
import { clock } from '../common/clock.js';
import { attempts_controller } from './attempts_controller.js';
import { attempts_service } from './attempts_service.js';

@Module({
  imports: [challenges_module],
  controllers: [attempts_controller],
  providers: [attempts_service, clock],
  exports: [attempts_service],
})
export class attempts_module {}
