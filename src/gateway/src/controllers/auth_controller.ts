import { Body, Controller, Get, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { public_route } from '../auth/public_route.js';
import { auth_token_response, login_request, me_response, register_request } from '../dto/auth_dtos.js';
import { proxy_service } from '../proxy/proxy_service.js';
import { rate_limit_bucket } from '../rate_limit/rate_limit_guard.js';
import { api_errors } from './api_errors.js';

/** Stricter budget for credential endpoints (brute force / account spam protection). */
const auth_throttle = () => rate_limit_bucket('auth');

@ApiTags('auth')
@Controller('auth')
export class auth_controller {
  constructor(private readonly proxy: proxy_service) {}

  @Post('register')
  @public_route()
  @auth_throttle()
  @ApiOperation({
    summary: 'Create an account and receive a JWT',
    description: 'Body: nickname, password, country_code (ISO 3166-1 alpha-2) and region_code (required iff country_code is ES).',
  })
  @ApiCreatedResponse({ type: auth_token_response })
  @api_errors(400, [409, 'Nickname already taken'])
  async register(@Body() _body: register_request, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/auth/register');
  }

  @Post('login')
  @public_route()
  @auth_throttle()
  @ApiOperation({ summary: 'Log in with nickname + password and receive a JWT' })
  @ApiOkResponse({ type: auth_token_response })
  @api_errors(400, [401, 'Wrong nickname or password'])
  async login(@Body() _body: login_request, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/auth/login');
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Current account' })
  @ApiOkResponse({ type: me_response })
  @api_errors(401)
  async me(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward(req, res, '/auth/me');
  }
}
