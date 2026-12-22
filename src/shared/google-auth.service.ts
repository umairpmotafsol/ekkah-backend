import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { OAuth2Client, TokenPayload } from 'google-auth-library';
import { ConfigService } from 'src/config/config.service';

@Injectable()
export class GoogleAuthService {
  private readonly client = new OAuth2Client();

  constructor(private readonly configService: ConfigService) {}

  private get clientIds(): string[] {
    return this.configService
      .get('GOOGLE_CLIENT_IDS')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
  }

  // Checks the token's signature, expiry and that it was issued for one of our client IDs
  async verifyIdToken(idToken: string): Promise<TokenPayload> {
    const audience = this.clientIds;

    if (!audience.length)
      throw new ServiceUnavailableException(
        'Google sign-in is not configured.',
      );

    try {
      const ticket = await this.client.verifyIdToken({ idToken, audience });
      const payload = ticket.getPayload();
      if (!payload?.sub) throw new Error('No subject');
      return payload;
    } catch {
      throw new UnauthorizedException(
        'Google sign-in failed. Please try again.',
      );
    }
  }
}
