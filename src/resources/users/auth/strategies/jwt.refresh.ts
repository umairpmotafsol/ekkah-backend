import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { SYSTEM_COOKIES, TOKEN_TYPE } from 'src/common/constants/enums/enums';
import { userValidationHandling } from 'src/common/helpers/helper';
import { ConfigService } from 'src/config/config.service';
import { IUser } from 'src/resources/users/user/entities/user.entity';
import { UserRepository } from 'src/resources/users/user/user.repository';

interface JwtPayload {
  id: string;
  iat: number;
  type?: TOKEN_TYPE;
}

@Injectable()
export class JwtRefreshStrategy extends PassportStrategy(
  Strategy,
  'jwt-refresh',
) {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly configService: ConfigService,
  ) {
    super({
      secretOrKey: configService.get('JWT_SECRET'),
      ignoreExpiration: false,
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

  async validate(payload: JwtPayload): Promise<IUser> {
    const { id, iat, type } = payload;

    if (type !== TOKEN_TYPE.REFRESH)
      throw new UnauthorizedException('Invalid token type');

    const user = await this.userRepository.findById(id);

    if (!user) throw new UnauthorizedException('User not found');

    const [err] = userValidationHandling(user, iat);

    if (err) throw err;

    user.passwordChangedAt = null as unknown as number;
    user.password = null as unknown as string;

    return user;
  }
}
