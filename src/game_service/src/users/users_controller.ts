import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { auth_user } from '../auth/auth_types.js';
import { current_user, jwt_auth_guard } from '../auth/jwt_auth_guard.js';
import { users_service } from './users_service.js';

@ApiTags('users')
@ApiBearerAuth()
@UseGuards(jwt_auth_guard)
@Controller('users')
export class users_controller {
  constructor(private readonly users: users_service) {}

  @Get('me/attempts')
  @ApiOperation({ summary: "The authenticated user's attempt history (newest first)" })
  history(@current_user() user: auth_user) {
    return this.users.history(user.user_id);
  }
}
