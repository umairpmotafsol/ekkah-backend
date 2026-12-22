import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

// Progress shown on Home. Sprint 2 (drills) writes to it.
@Schema({ _id: false })
class UserStats {
  @Prop({ type: Number, default: 1 })
  level!: number;

  @Prop({ type: Number, default: 0 })
  points!: number;

  @Prop({ type: Number, default: 0 })
  currentStreak!: number;

  @Prop({ type: Number, default: 0 })
  longestStreak!: number;

  // Last day the user trained; a streak ends when a whole day passes without training
  @Prop({ type: Date, default: null })
  lastActiveAt!: Date | null;
}

const UserStatsSchema = SchemaFactory.createForClass(UserStats);

export { UserStats, UserStatsSchema };
