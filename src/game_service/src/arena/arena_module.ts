import { Module } from '@nestjs/common';
import { clock } from '../common/clock.js';
import { arena_bot_runner } from './arena_bot_runner.js';
import { arena_cards_client } from './arena_cards_client.js';
import { arena_controller } from './arena_controller.js';
import { arena_service } from './arena_service.js';
import { arena_store } from './arena_store.js';

@Module({
  controllers: [arena_controller],
  providers: [arena_store, arena_service, arena_bot_runner, arena_cards_client, clock],
  exports: [arena_service],
})
export class arena_module {}
