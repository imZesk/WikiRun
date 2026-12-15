import { Global, Module } from '@nestjs/common';
import { attempts_store } from './attempts_store.js';
import { duel_hooks } from './duel_hooks.js';

@Global()
@Module({ providers: [attempts_store, duel_hooks], exports: [attempts_store, duel_hooks] })
export class attempts_store_module {}
