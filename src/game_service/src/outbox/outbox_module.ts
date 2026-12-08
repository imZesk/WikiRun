import { Global, Module } from '@nestjs/common';
import { OUTBOX_FETCH, outbox_dispatcher, type fetch_like } from './outbox_dispatcher.js';
import { outbox_controller } from './outbox_controller.js';
import { outbox_store } from './outbox_store.js';

@Global()
@Module({
  controllers: [outbox_controller],
  providers: [outbox_store, outbox_dispatcher, { provide: OUTBOX_FETCH, useValue: ((url, init) => fetch(url, init)) as fetch_like }],
  exports: [outbox_store, outbox_dispatcher],
})
export class outbox_module {}
