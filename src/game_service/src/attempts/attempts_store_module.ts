import { Global, Module } from '@nestjs/common';
import { attempts_store } from './attempts_store.js';

@Global()
@Module({ providers: [attempts_store], exports: [attempts_store] })
export class attempts_store_module {}
