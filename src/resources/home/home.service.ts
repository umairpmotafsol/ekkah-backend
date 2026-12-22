import { Injectable } from '@nestjs/common';
import * as moment from 'moment';
import { IUser } from '../users/user/entities/user.entity';
import { HomeSummary } from './dto/home-summary.dto';

@Injectable()
export class HomeService {
  getSummary(user: IUser): HomeSummary {
    const stats = user.stats ?? ({} as IUser['stats']);

    return {
      displayName: user.isGuest ? null : (user.firstName ?? null),
      isGuest: !!user.isGuest,
      level: stats.level ?? 1,
      points: stats.points ?? 0,
      streak: {
        current: this.currentStreak(stats.currentStreak, stats.lastActiveAt),
        longest: stats.longestStreak ?? 0,
      },
    };
  }

  // A streak counts while the last training was today or yesterday (UTC days for now)
  private currentStreak(streak = 0, lastActiveAt?: Date | null): number {
    if (!streak || !lastActiveAt) return 0;
    const daysAgo = moment
      .utc()
      .startOf('day')
      .diff(moment.utc(lastActiveAt).startOf('day'), 'days');
    return daysAgo <= 1 ? streak : 0;
  }
}
