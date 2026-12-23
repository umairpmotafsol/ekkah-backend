import { AuthFn } from './authFn';
import { ConfigService } from 'src/config/config.service';
import { UserRepository } from '../user/user.repository';
import { RefreshSessionRepository } from './refresh-session.repository';
import { IUser } from '../user/entities/user.entity';

const config = {
  get: (key: string) =>
    (({ OTP_MAX_ATTEMPTS: '5', JWT_SECRET: 'test' }) as Record<string, string>)[
      key
    ] ?? '',
} as unknown as ConfigService;

// In-memory user with a stored OTP; updateUser writes through like MongoDB would
function setup(code: string) {
  const authFn = new AuthFn(
    config,
    {} as UserRepository,
    {} as RefreshSessionRepository,
  );
  const user = {
    _id: { toString: () => 'u1' },
    otpCode: {
      code: authFn.hashOtp(code),
      expireAt: new Date(Date.now() + 60_000),
      attempts: 0,
    },
  } as unknown as IUser;
  const repo = {
    updateUser: jest.fn((_id: string, data: Record<string, unknown>) => {
      if (data.otpCode) Object.assign(user.otpCode, data.otpCode);
      if (data['otpCode.attempts'] !== undefined)
        user.otpCode.attempts = data['otpCode.attempts'] as number;
      return Promise.resolve(user);
    }),
  };
  (authFn as unknown as { userRepository: unknown }).userRepository = repo;
  return { authFn, user, repo };
}

describe('AuthFn OTP', () => {
  it('stores only a hash and matches the right code', () => {
    const { authFn } = setup('123456');
    const { code, hash } = authFn.generateOtp();
    expect(code).toMatch(/^\d{6}$/);
    expect(hash).not.toContain(code);
    expect(authFn.otpMatches(hash, code)).toBe(true);
    expect(authFn.otpMatches(hash, '000000')).toBe(false);
  });

  it('rejects a wrong code entered twice (boilerplate bug regression)', async () => {
    const { authFn, user } = setup('123456');
    const [first] = await authFn.validateOtp(user, '000000');
    const [second] = await authFn.validateOtp(user, '000000');
    expect(first).toBeInstanceOf(Error);
    expect(second).toBeInstanceOf(Error);
  });

  it('accepts the right code once, then clears it', async () => {
    const { authFn, user } = setup('123456');
    const [ok] = await authFn.validateOtp(user, '123456');
    expect(ok).toBeNull();
    const [again] = await authFn.validateOtp(user, '123456');
    expect(again).toBeInstanceOf(Error);
  });

  it('locks the code after too many wrong attempts', async () => {
    const { authFn, user } = setup('123456');
    for (let i = 0; i < 5; i++) await authFn.validateOtp(user, '000000');
    const [err] = await authFn.validateOtp(user, '123456');
    expect(err).toBeInstanceOf(Error);
  });
});
