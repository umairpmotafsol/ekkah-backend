import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { SYSTEM_COOKIES, TOKEN_TYPE } from 'src/common/constants/enums/enums';
import { userValidationHandling } from 'src/common/helpers/helper';
import { ConfigService } from 'src/config/config.service';
import { IUser } from 'src/resources/users/user/entities/user.entity';
import { UserRepository } from 'src/resources/users/user/user.repository';
import { RefreshSessionRepository } from '../refresh-session.repository';

interface JwtPayload {
  id: string;
  iat: number;
  type?: TOKEN_TYPE;
  jti?: string;
  fam?: string;
}

// How long a used refresh token may be sent again without counting as theft
const REUSE_GRACE_SECONDS = 30;

/** The request after the refresh guard: the family the new tokens belong to. */
export interface RefreshRequest extends Request {
  refreshFamily?: string;
}

@Injectable()
export class JwtRefreshStrategy extends PassportStrategy(
  Strategy,
  'jwt-refresh',
) {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly configService: ConfigService,
    private readonly refreshSessionRepository: RefreshSessionRepository,
  ) {
    super({
      secretOrKey: configService.get('JWT_SECRET'),
      ignoreExpiration: false,
      passReqToCallback: true,
      // Mobile apps send "Authorization: Bearer <token>"; the web admin uses the cookie
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        (request: Request) =>
          (request?.cookies as Record<string, string> | undefined)?.[
            SYSTEM_COOKIES.REFRESH_TOKEN
          ] ?? null,
      ]),
    });
  }

  async validate(req: RefreshRequest, payload: JwtPayload): Promise<IUser> {
    const { id, iat, type, jti, fam } = payload;

    if (type !== TOKEN_TYPE.REFRESH || !jti || !fam)
      throw new UnauthorizedException('Invalid token type');

    const user = await this.userRepository.findById(id);

    if (!user) throw new UnauthorizedException('User not found');

    const [err] = userValidationHandling(user, iat);

    if (err) throw err;

    // Each refresh token works once. A second use means two parties hold it,
    // so the whole sign-in is revoked and both must sign in again. Checked
    // after the user so a rejected request does not use the token up.
    const session = await this.refreshSessionRepository.claim(jti);
    if (session) {
      req.refreshFamily = session.family;
    } else {
      const used = await this.refreshSessionRepository.findByJti(jti);
      // Grace window: the app sent the same token again within seconds, most
      // likely because the reply with the new pair was lost on a bad network.
      // It gets a new pair; revoking here would sign a guest out for good.
      const graceMs = REUSE_GRACE_SECONDS * 1000;
      if (used?.usedAt && Date.now() - used.usedAt.getTime() < graceMs) {
        req.refreshFamily = used.family;
      } else {
        if (used) await this.refreshSessionRepository.revokeFamily(used.family);
        throw new UnauthorizedException(
          'Session expired. Please sign in again.',
        );
      }
    }

    user.passwordChangedAt = null as unknown as number;
    user.password = null as unknown as string;

    return user;
  }
}
