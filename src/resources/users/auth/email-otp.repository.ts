import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { EmailOtp, IEmailOtp } from './entities/email-otp.entity';

@Injectable()
export class EmailOtpRepository {
  constructor(
    @InjectModel(EmailOtp.name) private readonly EmailOtp: Model<EmailOtp>,
  ) {}

  async findByEmail(email: string): Promise<IEmailOtp | null> {
    return await this.EmailOtp.findOne({ email });
  }

  // One live code per email: a new request replaces the old code
  async upsert(email: string, data: Partial<EmailOtp>): Promise<void> {
    await this.EmailOtp.updateOne(
      { email },
      { $set: { ...data, email } },
      { upsert: true },
    );
  }

  // Counts one attempt in a single atomic step and returns the code as it was
  // before. Null when there is no live code or no attempts are left, so parallel
  // guesses can never get past the limit.
  async claimAttempt(
    email: string,
    maxAttempts: number,
  ): Promise<IEmailOtp | null> {
    return await this.EmailOtp.findOneAndUpdate(
      { email, attempts: { $lt: maxAttempts }, expireAt: { $gt: new Date() } },
      { $inc: { attempts: 1 } },
    );
  }

  // Deletes the code only if it is still the same one. Only one of several
  // parallel requests with the right code gets true.
  async consume(email: string, codeHash: string): Promise<boolean> {
    const result = await this.EmailOtp.deleteOne({ email, code: codeHash });
    return result.deletedCount === 1;
  }

  async deleteByEmail(email: string): Promise<void> {
    await this.EmailOtp.deleteOne({ email });
  }
}
