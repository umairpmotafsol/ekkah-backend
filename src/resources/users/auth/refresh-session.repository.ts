import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  IRefreshSession,
  RefreshSession,
} from './entities/refresh-session.entity';

@Injectable()
export class RefreshSessionRepository {
  constructor(
    @InjectModel(RefreshSession.name)
    private readonly RefreshSession: Model<RefreshSession>,
  ) {}

  async create(data: {
    jti: string;
    family: string;
    user: string;
    expireAt: Date;
  }): Promise<void> {
    await this.RefreshSession.create({
      ...data,
      user: new Types.ObjectId(data.user),
    });
  }

  // Marks the token used in one atomic step. Null when it was already used,
  // revoked or expired, so two parallel refreshes cannot both succeed.
  async claim(jti: string): Promise<IRefreshSession | null> {
    return await this.RefreshSession.findOneAndUpdate(
      { jti, usedAt: null, expireAt: { $gt: new Date() } },
      { $set: { usedAt: new Date() } },
    );
  }

  async findByJti(jti: string): Promise<IRefreshSession | null> {
    return await this.RefreshSession.findOne({ jti });
  }

  async revokeFamily(family: string): Promise<void> {
    await this.RefreshSession.deleteMany({ family });
  }

  async revokeUser(userId: string): Promise<void> {
    await this.RefreshSession.deleteMany({ user: new Types.ObjectId(userId) });
  }
}
