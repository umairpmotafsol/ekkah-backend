import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { verify } from 'jsonwebtoken';
import * as moment from 'moment';
import { EmailTemplate, TOKEN_TYPE } from 'src/common/constants/enums/enums';
import { EmailPayload } from 'src/common/constants/interfaces/interface';
import { ConfigService } from 'src/config/config.service';
import { EmailService } from 'src/shared/email.service';
import { GoogleAuthService } from 'src/shared/google-auth.service';
import { ROLES } from '../role/enums/role.enum';
import { IRole } from '../role/entities/role.entity';
import { RoleRepository } from '../role/role.repository';
import { IUser } from '../user/entities/user.entity';
import {
  AUTH_PROVIDER,
  CREATED_BY,
  USER_STATUS,
} from '../user/enums/user.enum';
import { UserRepository } from '../user/user.repository';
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
import { RefreshSessionRepository } from './refresh-session.repository';
import { EmailOtpRepository } from './email-otp.repository';

export interface AppSignInResult {
  accessToken: string;
  refreshToken: string;
  user: IUser;
  isNewUser: boolean;
  // A guest signed in to an account that already existed: the guest's progress was not kept
  guestProgressDiscarded: boolean;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly roleRepository: RoleRepository,
    private readonly emailOtpRepository: EmailOtpRepository,
    private readonly authFn: AuthFn,
    private readonly emailService: EmailService,
    private readonly googleAuthService: GoogleAuthService,
    private readonly configService: ConfigService,
    private readonly refreshSessionRepository: RefreshSessionRepository,
  ) {}

  private async sendAuthEmail(
    template: EmailTemplate,
    user: { email: string; firstName?: string },
    payload?: EmailPayload,
  ): Promise<void> {
    try {
      await this.emailService.sendEmail(template, user, payload);
    } catch {
      throw new InternalServerErrorException(
        'Unable to send email. Please try again later.',
      );
    }
  }

  // Roles come from the seed; a fresh database without them must fail clearly, not crash on role._id
  private async getUserRole() {
    const role = await this.roleRepository.findByRoleName(ROLES.USER);
    if (!role) {
      throw new InternalServerErrorException(
        'User role is missing. Run the role seed.',
      );
    }
    return role;
  }

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  // ---------- App sign-in (email code, Google, guest) ----------

  async requestEmailOtp({ email }: RequestEmailOtpDto): Promise<{
    message: string;
    expiresInSeconds: number;
  }> {
    email = this.normalizeEmail(email);

    const existingUser = await this.userRepository.findByEmail(email);
    if (existingUser?.status === USER_STATUS.INACTIVE)
      throw new UnauthorizedException(
        'Your account has been deactivated. Please contact support.',
      );

    const current = await this.emailOtpRepository.findByEmail(email);
    if (
      current &&
      moment
        .utc()
        .isBefore(
          moment
            .utc(current.lastSentAt)
            .add(this.authFn.otpResendSeconds, 'seconds'),
        )
    )
      throw new HttpException(
        'Please wait a minute before asking for a new code.',
        HttpStatus.TOO_MANY_REQUESTS,
      );

    const { code, hash } = this.authFn.generateOtp();
    const expiresInSeconds = this.authFn.otpExpiresSeconds;

    await this.emailOtpRepository.upsert(email, {
      code: hash,
      expireAt: moment.utc().add(expiresInSeconds, 'seconds').toDate(),
      attempts: 0,
      lastSentAt: new Date(),
    });

    await this.sendAuthEmail(
      EmailTemplate.SEND_OTP,
      { email, firstName: existingUser?.firstName },
      { code, minutes: Math.round(expiresInSeconds / 60) },
    );

    return { message: 'Code sent.', expiresInSeconds };
  }

  async verifyEmailOtp({
    email,
    code,
    guestToken,
  }: VerifyEmailOtpDto): Promise<AppSignInResult> {
    email = this.normalizeEmail(email);

    const otp = await this.emailOtpRepository.claimAttempt(
      email,
      this.authFn.otpMaxAttempts,
    );

    if (!otp) {
      const current = await this.emailOtpRepository.findByEmail(email);
      if (current && moment.utc().isBefore(current.expireAt)) {
        await this.emailOtpRepository.deleteByEmail(email);
        throw new BadRequestException(
          'Too many wrong codes. Please ask for a new one.',
        );
      }
      throw new BadRequestException(
        'This code has expired. Please ask for a new one.',
      );
    }

    if (!this.authFn.otpMatches(otp.code, code))
      throw new BadRequestException('Wrong code. Please check and try again.');

    // A code works once, even when the same code arrives twice at the same time
    if (!(await this.emailOtpRepository.consume(email, otp.code)))
      throw new BadRequestException(
        'This code has already been used. Please ask for a new one.',
      );

    const existingUser = await this.userRepository.findByEmail(email);

    return await this.completeSignIn(existingUser, guestToken, {
      email,
      authProvider: AUTH_PROVIDER.EMAIL,
    });
  }

  async googleSignIn({
    idToken,
    guestToken,
  }: GoogleSignInDto): Promise<AppSignInResult> {
    const google = await this.googleAuthService.verifyIdToken(idToken);
    const email =
      google.email && google.email_verified
        ? this.normalizeEmail(google.email)
        : undefined;

    let existingUser = await this.userRepository.findByGoogleId(google.sub);

    // Same person signed in by email before: link Google to that account
    if (!existingUser && email) {
      existingUser = await this.userRepository.findByEmail(email);
      this.assertAppUser(existingUser);
      if (existingUser)
        existingUser = await this.userRepository.updateUser(
          existingUser._id.toString(),
          { googleId: google.sub },
        );
    }

    return await this.completeSignIn(existingUser, guestToken, {
      email,
      googleId: google.sub,
      firstName: google.given_name,
      lastName: google.family_name,
      authProvider: AUTH_PROVIDER.GOOGLE,
    });
  }

  async createGuest(): Promise<AppSignInResult> {
    const role = await this.getUserRole();

    const user = await this.userRepository.create({
      isGuest: true,
      authProvider: AUTH_PROVIDER.GUEST,
      createdBy: CREATED_BY.USER,
      status: USER_STATUS.ACTIVE,
      role: role._id as unknown as IRole,
    });

    return await this.issueTokens(user, true, false);
  }

  // App sign-in is for players only; admins must use the admin password login
  private assertAppUser(user: IUser | null): void {
    if (user && user.role?.name !== ROLES.USER)
      throw new UnauthorizedException(
        'This account cannot sign in to the app.',
      );
  }

  // The guest behind a guest access token, or null when the token is missing,
  // invalid, expired or not a guest's. A bad token never blocks signing in.
  private async findGuest(guestToken?: string): Promise<IUser | null> {
    if (!guestToken) return null;
    try {
      const payload = verify(
        guestToken,
        this.configService.get('JWT_SECRET'),
      ) as { id?: string; type?: string };
      if (payload.type !== TOKEN_TYPE.ACCESS || !payload.id) return null;
      const guest = await this.userRepository.findById(payload.id);
      return guest?.isGuest ? guest : null;
    } catch {
      return null;
    }
  }

  private async completeSignIn(
    existingUser: IUser | null,
    guestToken: string | undefined,
    profile: Partial<IUser>,
  ): Promise<AppSignInResult> {
    const guest = await this.findGuest(guestToken);
    // The app sent a guest session the server can no longer use (expired or
    // deleted): its progress cannot move, so the app must not say it did.
    const guestLost = !!guestToken && !guest;

    if (existingUser) {
      this.assertAppUser(existingUser);

      if (existingUser.status === USER_STATUS.INACTIVE)
        throw new UnauthorizedException(
          'Your account has been deactivated. Please contact support.',
        );

      // The account already exists, so the guest's separate progress is dropped
      const discardGuest =
        !!guest && guest._id.toString() !== existingUser._id.toString();
      if (discardGuest) {
        await this.userRepository.deleteById(guest._id.toString());
        await this.refreshSessionRepository.revokeUser(guest._id.toString());
      }

      return await this.issueTokens(
        existingUser,
        false,
        discardGuest || guestLost,
      );
    }

    const accountFields = Object.fromEntries(
      Object.entries(profile).filter(([, value]) => value !== undefined),
    ) as Partial<IUser>;

    // Guest creates an account: same user, so the progress stays
    if (guest) {
      const upgraded = await this.userRepository.updateUser(
        guest._id.toString(),
        { ...accountFields, isGuest: false },
      );
      // The guest's own sign-in ends once the upgrade is saved: only the
      // tokens issued below stay valid
      await this.refreshSessionRepository.revokeUser(guest._id.toString());
      return await this.issueTokens(upgraded, true, false);
    }

    const role = await this.getUserRole();
    const created = await this.userRepository.create({
      ...accountFields,
      isGuest: false,
      createdBy: CREATED_BY.USER,
      status: USER_STATUS.ACTIVE,
      role: role._id as unknown as IRole,
    });

    return await this.issueTokens(created, true, guestLost);
  }

  private async issueTokens(
    user: IUser,
    isNewUser: boolean,
    guestProgressDiscarded: boolean,
  ): Promise<AppSignInResult> {
    const fresh = await this.userRepository.findById(user._id.toString());
    const { accessToken, refreshToken } =
      await this.authFn.createAccessTokenAndRefreshToken(fresh);
    return {
      accessToken,
      refreshToken,
      user: fresh,
      isNewUser,
      guestProgressDiscarded,
    };
  }

  // ---------- Admin (password) ----------

  async adminLogin(
    adminLoginDto: LoginDto,
  ): Promise<{ accessToken: string; refreshToken: string; user: IUser }> {
    const { email, password } = adminLoginDto;

    const user = await this.userRepository.findByEmail(email, '+password');

    if (
      !user?.password ||
      !(await user.correctPassword(password, user.password))
    )
      throw new BadRequestException('Incorrect email or password.');

    if (user.role.name !== ROLES.SUPER_ADMIN)
      throw new BadRequestException('Access Denied');

    const { accessToken, refreshToken } =
      await this.authFn.createAccessTokenAndRefreshToken(user);

    return { accessToken, refreshToken, user };
  }

  async forgotPassword(forgotPasswordDto: ForgotPasswordDto): Promise<any> {
    const { email, type } = forgotPasswordDto;

    if (!email) throw new BadRequestException('Email address is invalid.');

    const user = await this.userRepository.findByEmailorPhone(
      type,
      email,
      '+otpCode',
    );

    if (!user)
      throw new BadRequestException(`There is no user with ${type} address.`);

    if (user?.status != USER_STATUS.ACTIVE)
      throw new BadRequestException('Please contact admin for support.');

    const { code } = await this.authFn.createUserOtp(user);

    await this.sendAuthEmail(
      EmailTemplate.FORGOT_PASSWORD,
      { email: user.email as string, firstName: user?.firstName },
      { code, minutes: Math.round(this.authFn.otpExpiresSeconds / 60) },
    );

    return {
      status: 'success',
      message: 'Reset code has been sent to ' + type + '!',
    };
  }

  async resetPassword(
    resetPasswordDto: ResetPasswordUserDto,
  ): Promise<{ message: string }> {
    const { email, code, password, confirmPassword, type } = resetPasswordDto;

    const user = await this.userRepository.findByEmailorPhone(
      type,
      email,
      '+otpCode',
    );

    if (!user)
      throw new BadRequestException(`Invalid ${type} (or) reset code.`);

    if (user?.status != USER_STATUS.ACTIVE)
      throw new BadRequestException('Please contact admin for support.');

    const [err] = await this.authFn.validateOtp(user, code);
    if (err) throw err;

    const fresh = await this.userRepository.findByEmailorPhone(type, email);
    fresh.password = password;
    fresh.confirmPassword = confirmPassword;
    await fresh.save();

    return { message: 'password reset successfully' };
  }

  async updatePassword(
    updateUserPasswordDto: UpdateUserPasswordDto,
    _user: IUser,
  ): Promise<{ message: string }> {
    const { newPassword, confirmPassword, currentPassword } =
      updateUserPasswordDto;

    const user = await this.userRepository.findByEmail(
      _user.email as string,
      '+password',
    );

    if (
      !user?.password ||
      !(await user.correctPassword(currentPassword, user.password))
    )
      throw new BadRequestException('Your current password is wrong.');

    user.password = newPassword;
    user.confirmPassword = confirmPassword;
    await user.save();

    await this.sendAuthEmail(EmailTemplate.RESET_PASSWORD, {
      email: user.email as string,
      firstName: user?.firstName,
    });

    return { message: 'password updated successfully ' };
  }

  // Swaps a used refresh token for a new pair in the same sign-in family
  async rotateTokens(
    user: IUser,
    family: string,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    return await this.authFn.createAccessTokenAndRefreshToken(user, family);
  }

  // Revokes the sign-in of every refresh token given (Bearer header and cookie:
  // a web client may send its access token as Bearer). Works with an expired
  // token, and anything that is not a refresh token is ignored: logout never fails.
  async logout(candidates: (string | undefined)[]): Promise<void> {
    for (const token of candidates) if (token) await this.revokeToken(token);
  }

  private async revokeToken(refreshToken: string): Promise<void> {
    try {
      const payload = verify(
        refreshToken,
        this.configService.get('JWT_SECRET'),
        {
          ignoreExpiration: true,
        },
      ) as { type?: string; fam?: string };
      if (payload.type === TOKEN_TYPE.REFRESH && payload.fam)
        await this.refreshSessionRepository.revokeFamily(payload.fam);
    } catch {
      // Not a token we issued: nothing to revoke
    }
  }
}
