import { Module } from '@nestjs/common';
import { attempts_module } from '../attempts/attempts_module.js';
import { clock } from '../common/clock.js';
import { replays_controller } from './replays_controller.js';
import { replays_service } from './replays_service.js';

@Module({
  imports: [attempts_module],
  controllers: [replays_controller],
  providers: [replays_service, clock],
})
export class replays_module {}
