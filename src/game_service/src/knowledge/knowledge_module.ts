import { Global, Module } from '@nestjs/common';
import { knowledge_client } from './knowledge_client.js';

@Global()
@Module({ providers: [knowledge_client], exports: [knowledge_client] })
export class knowledge_module {}
