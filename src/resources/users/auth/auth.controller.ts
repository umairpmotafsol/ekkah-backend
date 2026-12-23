import {
  Body,
  Controller,
  HttpStatus,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { seconds, Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { SYSTEM_COOKIES } from 'src/common/constants/enums/enums';
import { Auth, RefreshAuth } from 'src/common/decorators/auth.decorator';
import { ApiAuth } from 'src/common/decorators/swagger.decorator';
import { GetUser } from 'src/common/decorators/user.decorator';
import { IUser } from '../user/entities/user.entity';
import { AppSignInResult, AuthService } from './auth.service';
import { AuthFn } from './authFn';
import {
  GoogleSignInDto,
  RequestEmailOtpDto,
  VerifyEmailOtpDto,
} from './dto/app-auth.dto';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto } from './dto/other.dto';
import { ResetPasswordUserDto } from './dto/reset-password.dto';
import { UpdateUserPasswordDto } from './dto/update-password.dto';
import { RefreshRequest } from './strategies/jwt.refresh';

@Controller('auth')
@ApiTags('Auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly authFn: AuthFn,
  ) {}

  // Mobile reads the tokens from the body; the cookies serve web clients
  private async sendSignIn(res: Response, result: AppSignInResult) {
    await this.authFn.setCookie(res, result.accessToken, result.refreshToken);

    return res.status(HttpStatus.OK).json({
      data: {
        user: result.user,
        token: result.accessToken,
        refreshToken: result.refreshToken,
        isNewUser: result.isNewUser,
        guestProgressDiscarded: result.guestProgressDiscarded,
      },
    });
  }

  // ---------- App sign-in ----------

  @Post('/email/request-otp')
  @ApiAuth('Send a 6-digit sign-in code to an email')
  @Throttle({ default: { limit: 5, ttl: seconds(60) } })
  async requestEmailOtp(@Body() dto: RequestEmailOtpDto) {
    const data = await this.authService.requestEmailOtp(dto);

    return { data };
  }

  @Post('/email/verify-otp')
  @ApiAuth('Sign in (or create the account) with the emailed code')
  @Throttle({ default: { limit: 10, ttl: seconds(60) } })
  async verifyEmailOtp(@Body() dto: VerifyEmailOtpDto, @Res() res: Response) {
    return this.sendSignIn(res, await this.authService.verifyEmailOtp(dto));
  }

  @Post('/google')
  @ApiAuth('Sign in (or create the account) with a Google ID token')
  @Throttle({ default: { limit: 10, ttl: seconds(60) } })
  async googleSignIn(@Body() dto: GoogleSignInDto, @Res() res: Response) {
    return this.sendSignIn(res, await this.authService.googleSignIn(dto));
  }

  @Post('/guest')
  @ApiAuth('Continue as guest: creates a guest account')
  @Throttle({ default: { limit: 5, ttl: seconds(60) } })
  async guest(@Res() res: Response) {
    return this.sendSignIn(res, await this.authService.createGuest());
  }

  // ---------- Admin ----------

  @Post('/admin/login')
  @ApiAuth('Login Api for admin')
  @Throttle({ default: { limit: 4, ttl: seconds(30) } })
  async adminLogin(@Body() loginDto: LoginDto, @Res() res: Response) {
    const { accessToken, refreshToken, user } =
      await this.authService.adminLogin(loginDto);

    await this.authFn.setCookie(res, accessToken, refreshToken);

    return res.status(HttpStatus.OK).json({ data: user });
  }

  @ApiAuth('Forgot Password Api')
  @Post('forgotPassword')
  @Throttle({ default: { limit: 4, ttl: seconds(60) } })
  async forgotPassword(@Body() forgotPasswordDto: ForgotPasswordDto) {
    const data = await this.authService.forgotPassword(forgotPasswordDto);

    return { data };
  }

  @ApiAuth('Reset Password Api after generating OTP using forgot password Api')
  @Patch('resetPassword')
  @Throttle({ default: { limit: 10, ttl: seconds(60) } })
  async resetPassword(@Body() resetPasswordDto: ResetPasswordUserDto) {
    const data = await this.authService.resetPassword(resetPasswordDto);

    return { data };
  }

  @Patch('update-password')
  @Auth()
  @ApiAuth('Update Password')
  async updateMe(
    @Body() updateUserPasswordDto: UpdateUserPasswordDto,
    @GetUser() user: IUser,
  ) {
    const data = await this.authService.updatePassword(
      updateUserPasswordDto,
      user,
    );

    return { data };
  }

  // ---------- Session ----------

  @Post('refresh-token')
  @RefreshAuth()
  @ApiAuth(
    'New token pair from the refresh token (Bearer header or cookie). The old refresh token stops working.',
  )
  async refreshToken(
    @Res() res: Response,
    @GetUser() user: IUser,
    @Req() req: RefreshRequest,
  ) {
    const { accessToken, refreshToken } = await this.authService.rotateTokens(
      user,
      req.refreshFamily as string,
    );

    const cookies = req.cookies as Record<string, string> | undefined;
    if (cookies?.[SYSTEM_COOKIES.REFRESH_TOKEN])
      await this.authFn.setCookie(res, accessToken, refreshToken);

    return res.status(HttpStatus.OK).json({
      data: {
        message: 'Token refreshed successfully',
        token: accessToken,
        refreshToken,
      },
    });
  }

  @Post('logout')
  @ApiAuth(
    'Revoke the sign-in of the refresh token (Bearer header or cookie) and clear auth cookies',
  )
  async logout(@Res() res: Response, @Req() req: Request) {
    const cookies = req.cookies as Record<string, string> | undefined;
    const bearer = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    await this.authService.logout([
      bearer,
      cookies?.[SYSTEM_COOKIES.REFRESH_TOKEN],
    ]);
    this.authFn.clearAuthCookies(res);

    return res.status(HttpStatus.OK).json({
      data: { message: 'Logged out successfully' },
    });
  }
}
