import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

@Schema({ collection: 'otpCodes', timestamps: true })
class OtpCode {
  // SHA-256 hash of the code; the plain code only ever exists in the email
  @Prop({ type: String, default: null })
  code!: string;

  @Prop({ type: Date, default: null })
  expireAt!: Date;

  @Prop({ type: Number, default: 0 })
  attempts!: number;
}

const OtpCodeSchema = SchemaFactory.createForClass(OtpCode);
type IOtpCode = HydratedDocument<OtpCode>;

export { IOtpCode, OtpCode, OtpCodeSchema };
