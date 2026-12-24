import { EmailTemplate } from 'src/common/constants/enums/enums';
import { EmailService } from 'src/shared/email.service';
import { RoleRepository } from '../role/role.repository';
import { UserRepository } from '../user/user.repository';
import { USER_STATUS } from '../user/enums/user.enum';
import { AuthFn } from './authFn';
import { AuthService } from './auth.service';

describe('AuthService.forgotPassword', () => {
  it('emails the real lifetime of the reset code', async () => {
    const sendEmail = jest.fn().mockResolvedValue(undefined);
    const service = new AuthService(
      {
        findByEmailorPhone: () =>
          Promise.resolve({
            email: 'admin@example.com',
            firstName: 'Sara',
            status: USER_STATUS.ACTIVE,
          }),
      } as unknown as UserRepository,
      {} as RoleRepository,
      {} as never,
      {
        otpExpiresSeconds: 900,
        createUserOtp: () => Promise.resolve({ code: '435121' }),
      } as unknown as AuthFn,
      { sendEmail } as unknown as EmailService,
      {} as never,
      {} as never,
      {} as never,
    );

    await service.forgotPassword({
      email: 'admin@example.com',
      type: 'email',
    } as never);

    expect(sendEmail).toHaveBeenCalledWith(
      EmailTemplate.FORGOT_PASSWORD,
      { email: 'admin@example.com', firstName: 'Sara' },
      { code: '435121', minutes: 15 },
    );
  });
});
