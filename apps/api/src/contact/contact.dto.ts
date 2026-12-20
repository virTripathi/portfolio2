import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { contactLimits as limits, type ContactPayload } from '@portfolio/types';

const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class ContactDto implements ContactPayload {
  @Trim()
  @IsString()
  @MinLength(limits.name.min)
  @MaxLength(limits.name.max)
  name!: string;

  @Trim()
  @IsEmail()
  @MaxLength(limits.email.max)
  email!: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(limits.subject.max)
  subject?: string;

  @Trim()
  @IsString()
  @MinLength(limits.message.min)
  @MaxLength(limits.message.max)
  message!: string;

  /** Honeypot: bots fill this; real users never see it. */
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(limits.company.max)
  company?: string;
}
