import { Controller, Get, Param, Req, Res } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { public_route } from '../auth/public_route.js';
import { proxy_service } from '../proxy/proxy_service.js';
import { rate_limit_bucket } from '../rate_limit/rate_limit_guard.js';
import { api_errors } from './api_errors.js';

/** GET /media/{file} (outside the /api prefix): avatars and banners stored by social_service. */
@ApiTags('media')
@Controller('media')
export class media_controller {
  constructor(private readonly proxy: proxy_service) {}

  @Get(':file')
  @public_route()
  @rate_limit_bucket('skip')
  @ApiParam({ name: 'file', example: 'avatar_5f0c2b9d4e1a4c7f8a6b3d2e1f0a9b8c.webp' })
  @ApiProduces('image/webp')
  @ApiOperation({
    summary: 'Avatar / banner image',
    description: 'Public, proxied from social_service. File names are random and never reused: Cache-Control public, max-age=31536000, immutable.',
  })
  @ApiOkResponse({ description: 'The image bytes' })
  @api_errors(404)
  async media(@Param('file') file: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxy.forward_media(req, res, file);
  }
}
