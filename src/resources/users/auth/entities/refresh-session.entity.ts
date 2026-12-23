import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

// One issued refresh token. Every refresh replaces it with a new one in the
// same family (one sign-in on one device), so logout can revoke the family and
// a stolen token that is used twice gives itself away.
@Schema({ collection: 'refreshSessions', timestamps: true })
class RefreshSession {
  // The token's `jti` claim
  @Prop({ type: String, required: true, unique: true })
  jti!: string;

  @Prop({ type: String, required: true, index: true })
  family!: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  user!: Types.ObjectId;

  // Set when the token is swapped for a new one; a second use is a replay
  @Prop({ type: Date, default: null })
  usedAt!: Date | null;

  // MongoDB deletes the document once the token has expired
  @Prop({ type: Date, required: true, expires: 0 })
  expireAt!: Date;
}

const RefreshSessionSchema = SchemaFactory.createForClass(RefreshSession);
type IRefreshSession = HydratedDocument<RefreshSession>;

export { IRefreshSession, RefreshSession, RefreshSessionSchema };
