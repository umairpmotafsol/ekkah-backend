import { ApiProperty } from '@nestjs/swagger';

export class HomeStreak {
  @ApiProperty() current: number;
  @ApiProperty() longest: number;
}

export class HomeSummary {
  @ApiProperty({ nullable: true, type: String }) displayName: string | null;
  @ApiProperty() isGuest: boolean;
  @ApiProperty() level: number;
  @ApiProperty() points: number;
  @ApiProperty({ type: HomeStreak }) streak: HomeStreak;
}
