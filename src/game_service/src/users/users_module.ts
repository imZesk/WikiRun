import { Module } from '@nestjs/common';
import { users_controller } from './users_controller.js';
import { users_service } from './users_service.js';

@Module({ controllers: [users_controller], providers: [users_service] })
export class users_module {}
