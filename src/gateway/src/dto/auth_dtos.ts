import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';

export class credentials_request {
  @ApiProperty({ example: 'marco_runner', minLength: 3, maxLength: 20, pattern: '^[a-z0-9_]{3,20}$' })
  @IsString()
  @Length(3, 20)
  @Matches(/^[a-z0-9_]{3,20}$/, { message: 'nickname must be 3-20 characters of a-z, 0-9 or _' })
  nickname: string;

  @ApiProperty({ example: 'correct_horse_42', minLength: 8, format: 'password' })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;
}

export class register_request extends credentials_request {
  @ApiProperty({
    example: 'ES',
    pattern: '^[A-Za-z]{2}$',
    description: '"Where are you from?": ISO 3166-1 alpha-2 country code (validated against the full list by game_service)',
  })
  @IsString()
  @Matches(/^[A-Za-z]{2}$/, { message: 'country_code must be an ISO 3166-1 alpha-2 code (e.g. ES)' })
  country_code: string;

  @ApiPropertyOptional({
    example: 'ES-CE',
    nullable: true,
    description:
      'Required iff country_code is ES: one of the 17 autonomous communities + 2 autonomous cities (ISO 3166-2:ES, e.g. ES-AN, ES-MD, ES-CE, ES-ML). Must be null otherwise.',
  })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z]{2}-[A-Za-z]{2}$/, { message: 'region_code must look like ES-CE' })
  region_code?: string | null;
}

export class login_request extends credentials_request {}

export class public_user {
  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty({ example: 'marco_runner' })
  nickname: string;
}

export class auth_token_response {
  @ApiProperty({ description: 'HS256 JWT, send as `Authorization: Bearer <access_token>`' })
  access_token: string;

  @ApiProperty({ example: 'bearer', enum: ['bearer'] })
  token_type: string;

  @ApiProperty({ type: public_user })
  user: public_user;
}

export class me_response {
  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty({ example: 'marco_runner' })
  nickname: string;

  @ApiProperty({ example: 'ES', nullable: true, description: 'null only for accounts created before v3' })
  country_code: string | null;

  @ApiProperty({ example: 'ES-CE', nullable: true })
  region_code: string | null;

  @ApiProperty({ format: 'date-time' })
  created_at: string;
}
