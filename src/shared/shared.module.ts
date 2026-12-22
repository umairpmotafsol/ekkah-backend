import { Global, Module } from '@nestjs/common';
import { EmailService } from './email.service';
import { GoogleAuthService } from './google-auth.service';
import { LogService } from './log.service';
import { S3Service } from './s3.service';
@Global()
@Module({
  imports: [],
  providers: [EmailService, GoogleAuthService, S3Service, LogService],
  exports: [EmailService, GoogleAuthService, S3Service, LogService],
})
export class SharedModule {}
