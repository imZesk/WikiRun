import { Module } from '@nestjs/common';
import { challenges_module } from '../challenges/challenges_module.js';
import { clock } from '../common/clock.js';
import { leaderboard_controller } from './leaderboard_controller.js';
import { leaderboard_service } from './leaderboard_service.js';

@Module({
  imports: [challenges_module],
  controllers: [leaderboard_controller],
  providers: [leaderboard_service, clock],
})
export class leaderboard_module {}
