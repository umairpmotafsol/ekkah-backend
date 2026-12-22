import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

// Sign-in code for an email address. Kept apart from users so that asking for
// a code never creates an account; the account is made when the code is verified.
@Schema({ collection: 'emailOtps', timestamps: true })
class EmailOtp {
  @Prop({
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  })
  email!: string;

  // SHA-256 hash of the code
  @Prop({ type: String, required: true })
  code!: string;

  // MongoDB deletes the document once this time has passed
  @Prop({ type: Date, required: true, expires: 0 })
  expireAt!: Date;

  @Prop({ type: Number, default: 0 })
  attempts!: number;

  @Prop({ type: Date, required: true })
  lastSentAt!: Date;
}

const EmailOtpSchema = SchemaFactory.createForClass(EmailOtp);
type IEmailOtp = HydratedDocument<EmailOtp>;

export { EmailOtp, EmailOtpSchema, IEmailOtp };
