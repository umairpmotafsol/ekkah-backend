import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';

export class RequestEmailOtpDto {
  @ApiProperty({ description: 'Email to send the sign-in code to' })
  @IsNotEmpty({ message: 'Please provide email.' })
  @IsEmail({}, { message: 'Please provide a valid email.' })
  email: string;
}

export class VerifyEmailOtpDto {
  @ApiProperty({ description: 'Email the code was sent to' })
  @IsNotEmpty({ message: 'Please provide email.' })
  @IsEmail({}, { message: 'Please provide a valid email.' })
  email: string;

  @ApiProperty({
    description: '6-digit code from the email',
    example: '123456',
  })
  @IsNotEmpty({ message: 'Please provide code.' })
  @Matches(/^\d{6}$/, { message: 'Code must be 6 digits.' })
  code: string;

  @ApiPropertyOptional({
    description:
      "The guest's access token, to keep the guest's progress on the new account",
  })
  @IsOptional()
  @IsString()
  guestToken?: string;
}

export class GoogleSignInDto {
  @ApiProperty({ description: 'ID token from Google Sign-In on the phone' })
  @IsNotEmpty({ message: 'Please provide idToken.' })
  @IsString()
  idToken: string;

  @ApiPropertyOptional({
    description:
      "The guest's access token, to keep the guest's progress on the new account",
  })
  @IsOptional()
  @IsString()
  guestToken?: string;
}
