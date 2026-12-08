import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { auth_service } from './auth_service.js';
import type { auth_user } from './auth_types.js';
import { auth_response_dto, credentials_dto, me_response_dto, register_dto } from './dto/auth_dtos.js';
import { current_user, jwt_auth_guard } from './jwt_auth_guard.js';

@ApiTags('auth')
@Controller('auth')
export class auth_controller {
  constructor(private readonly auth: auth_service) {}

  @Post('register')
  @HttpCode(201)
  @ApiOperation({ summary: 'Create an account (with "where are you from") and receive a JWT; emits user_registered' })
  @ApiResponse({ status: 201, type: auth_response_dto })
  @ApiResponse({ status: 400, description: 'invalid nickname, password, country_code or region_code' })
  @ApiResponse({ status: 409, description: 'nickname already taken' })
  register(@Body() body: register_dto): Promise<auth_response_dto> {
    return this.auth.register(body);
  }

  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Log in and receive a JWT' })
  @ApiResponse({ status: 200, type: auth_response_dto })
  @ApiResponse({ status: 401, description: 'invalid credentials' })
  login(@Body() body: credentials_dto): Promise<auth_response_dto> {
    return this.auth.login(body);
  }

  @Get('me')
  @UseGuards(jwt_auth_guard)
  @ApiBearerAuth()
  @ApiResponse({ status: 200, type: me_response_dto })
  me(@current_user() user: auth_user): Promise<me_response_dto> {
    return this.auth.me(user.user_id);
  }
}
