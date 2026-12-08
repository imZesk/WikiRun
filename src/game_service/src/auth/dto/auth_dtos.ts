import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsString,
  Matches,
  MaxLength,
  MinLength,
  Validate,
  ValidatorConstraint,
  type ValidationArguments,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { COUNTRY_CODES, ES_REGIONS, SPAIN_COUNTRY_CODE, is_valid_country_code, is_valid_region_for_country } from '../../geo/geo_codes.js';

const upper_trimmed = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
const upper_trimmed_or_null = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim().toUpperCase();
  return trimmed === '' ? null : trimmed;
};

@ValidatorConstraint({ name: 'is_country_code' })
class is_country_code_constraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return is_valid_country_code(value);
  }
  defaultMessage(): string {
    return 'country_code must be an ISO 3166-1 alpha-2 country code (e.g. ES, FR, US)';
  }
}

@ValidatorConstraint({ name: 'region_matches_country' })
class region_matches_country_constraint implements ValidatorConstraintInterface {
  validate(value: unknown, args: ValidationArguments): boolean {
    return is_valid_region_for_country((args.object as { country_code?: unknown }).country_code, value);
  }
  defaultMessage(args: ValidationArguments): string {
    if ((args.object as { country_code?: unknown }).country_code === SPAIN_COUNTRY_CODE) {
      return `region_code is required when country_code is ES and must be one of ${ES_REGIONS.map((r) => r.code).join(', ')}`;
    }
    return 'region_code must be null unless country_code is ES';
  }
}

export class credentials_dto {
  @ApiProperty({ example: 'marco_f', description: '3-20 chars: a-z, 0-9, _' })
  @IsString()
  @Matches(/^[a-z0-9_]{3,20}$/, { message: 'nickname must be 3-20 characters of a-z, 0-9 or _' })
  nickname: string;

  @ApiProperty({ example: 'correct_horse_battery', minLength: 8 })
  @IsString()
  @MinLength(8, { message: 'password must be at least 8 characters' })
  @MaxLength(72, { message: 'password must be at most 72 characters' })
  password: string;
}

export class register_dto extends credentials_dto {
  @ApiProperty({ example: 'ES', description: 'ISO 3166-1 alpha-2 country code ("where are you from?")', enum: COUNTRY_CODES })
  @Transform(upper_trimmed)
  @Validate(is_country_code_constraint)
  country_code: string;

  @ApiPropertyOptional({
    example: 'ES-CE',
    nullable: true,
    enum: ES_REGIONS.map((r) => r.code),
    description: 'Required iff country_code is ES: autonomous community / city (ISO 3166-2:ES). Must be null otherwise.',
  })
  @Transform(upper_trimmed_or_null)
  @Validate(region_matches_country_constraint)
  region_code?: string | null;
}

export class public_user_dto {
  @ApiProperty() user_id: string;
  @ApiProperty() nickname: string;
}

export class auth_response_dto {
  @ApiProperty() access_token: string;
  @ApiProperty({ example: 'bearer' }) token_type: 'bearer';
  @ApiProperty({ type: public_user_dto }) user: public_user_dto;
}

export class me_response_dto {
  @ApiProperty() user_id: string;
  @ApiProperty() nickname: string;
  @ApiProperty({ nullable: true, example: 'ES' }) country_code: string | null;
  @ApiProperty({ nullable: true, example: 'ES-CE' }) region_code: string | null;
  @ApiProperty() created_at: string;
}
