import { BadRequestException, Injectable } from '@nestjs/common';
import { Response, type CookieOptions } from 'express';
import { decode, sign } from 'jsonwebtoken';
import * as moment from 'moment';
import {
  createHash,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { SYSTEM_COOKIES, TOKEN_TYPE } from 'src/common/constants/enums/enums';
import { createCookieConfiguration } from 'src/common/helpers/helper';
import { ConfigService } from 'src/config/config.service';
import { IOtpCode } from '../user/entities/otp.entity';
import { IUser } from '../user/entities/user.entity';
import { UserRepository } from '../user/user.repository';
import { RefreshSessionRepository } from './refresh-session.repository';

@Injectable()
export class AuthFn {
  constructor(
    private readonly configService: ConfigService,
    private readonly userRepository: UserRepository,
    private readonly refreshSessionRepository: RefreshSessionRepository,
  ) {}

  private numberConfig(key: string, fallback: number): number {
    const value = Number(this.configService.get(key));
    return Number.isFinite(value) && value > 0 ? value : fallback;
  }

  get otpExpiresSeconds(): number {
    return this.numberConfig('OTP_EXPIRES_SECONDS', 600);
  }

  get otpResendSeconds(): number {
    return this.numberConfig('OTP_RESEND_SECONDS', 60);
  }

  get otpMaxAttempts(): number {
    return this.numberConfig('OTP_MAX_ATTEMPTS', 5);
  }

  signToken(
    id: string,
    expiresIn?: any,
    type: TOKEN_TYPE = TOKEN_TYPE.ACCESS,
    claims: Record<string, string> = {},
  ): string {
    return sign({ ...claims, id, type }, this.configService.get('JWT_SECRET'), {
      expiresIn: expiresIn || this.configService.get('JWT_EXPIRES_IN'),
    });
  }

  createSendToken(
    user: IUser,
    expiresIn?: string,
  ): { token: string; user: IUser } {
    const token = this.signToken(user?._id?.toString() as string, expiresIn);

    return { token, user };
  }

  // Issues an access token and a refresh token. The refresh token is recorded
  // so it can be used once and revoked; `family` carries a sign-in through its
  // refreshes and is new on every sign-in.
  async createAccessTokenAndRefreshToken(
    user: IUser,
    family: string = randomUUID(),
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const userId = user?._id?.toString() as string;
    const accessToken = this.signToken(
      userId,
      this.configService.get('JWT_EXPIRES_IN'),
      TOKEN_TYPE.ACCESS,
    );
    const jti = randomUUID();
    const refreshToken = this.signToken(
      userId,
      this.configService.get('JWT_REFRESH_EXPIRES_IN'),
      TOKEN_TYPE.REFRESH,
      { jti, fam: family },
    );
    const { exp } = decode(refreshToken) as { exp: number };
    await this.refreshSessionRepository.create({
      jti,
      family,
      user: userId,
      expireAt: new Date(exp * 1000),
    });

    user.password = undefined as any;
    user.confirmPassword = undefined as any;

    return { accessToken, refreshToken };
  }

  // 6-digit code. Only its hash is stored.
  generateOtp(): { code: string; hash: string } {
    const code = randomInt(100000, 1000000).toString();
    return { code, hash: this.hashOtp(code) };
  }

  hashOtp(code: string): string {
    return createHash('sha256').update(String(code).trim()).digest('hex');
  }

  otpMatches(storedHash: string, code: string): boolean {
    if (!storedHash || !code) return false;
    const given = Buffer.from(this.hashOtp(code), 'hex');
    const stored = Buffer.from(storedHash, 'hex');
    return given.length === stored.length && timingSafeEqual(given, stored);
  }

  async createUserOtp(
    user: IUser,
    resendCheck: boolean = false,
  ): Promise<{ code: string; expireAt: Date }> {
    if (
      resendCheck &&
      user?.otpCode?.expireAt &&
      moment.utc().isBefore(user.otpCode.expireAt)
    )
      throw new BadRequestException('Reset code has already been sent!');

    const { code, hash } = this.generateOtp();
    const expireAt = moment
      .utc()
      .add(this.otpExpiresSeconds, 'seconds')
      .toDate();

    await this.userRepository.updateUser(user._id.toString(), {
      otpCode: { code: hash, expireAt, attempts: 0 } as unknown as IOtpCode,
    });

    return { code, expireAt };
  }

  // Checks a code stored on the user (admin password reset). A wrong code only
  // counts an attempt; the stored code never changes until it is used or expires.
  async validateOtp(user: IUser, code: string): Promise<[Error | null]> {
    const clear = () =>
      this.userRepository.updateUser(user._id.toString(), {
        otpCode: {
          code: null,
          expireAt: null,
          attempts: 0,
        } as unknown as IOtpCode,
      });

    if (!user?.otpCode?.code)
      return [new BadRequestException('Please generate reset code first!')];

    if (moment.utc().isAfter(user.otpCode.expireAt)) {
      await clear();
      return [
        new BadRequestException(
          'Reset Code has been expired. Please generate again.',
        ),
      ];
    }

    if ((user.otpCode.attempts ?? 0) >= this.otpMaxAttempts) {
      await clear();
      return [
        new BadRequestException('Too many wrong codes. Please generate again.'),
      ];
    }

    if (!this.otpMatches(user.otpCode.code, String(code))) {
      await this.userRepository.updateUser(user._id.toString(), {
        'otpCode.attempts': (user.otpCode.attempts ?? 0) + 1,
      } as any);
      return [new BadRequestException('Please provide valid reset code!')];
    }

    await clear();
    return [null];
  }

  async setCookie(res: Response, accessToken: string, refreshToken: string) {
    const accessOpts = createCookieConfiguration({
      maxAge: 1000 * 60 * 60 * 24,
    }) as unknown as CookieOptions;
    const refreshOpts = createCookieConfiguration({
      maxAge: 1000 * 60 * 60 * 24 * 7,
    }) as unknown as CookieOptions;

    res.cookie(SYSTEM_COOKIES.ACCESS_TOKEN, accessToken, accessOpts);
    res.cookie(SYSTEM_COOKIES.REFRESH_TOKEN, refreshToken, refreshOpts);
  }

  clearAuthCookies(res: Response) {
    const clearOpts = createCookieConfiguration({
      maxAge: 0,
    }) as unknown as CookieOptions;

    res.clearCookie(SYSTEM_COOKIES.ACCESS_TOKEN, clearOpts);
    res.clearCookie(SYSTEM_COOKIES.REFRESH_TOKEN, clearOpts);
  }
}
