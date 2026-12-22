import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Auth } from 'src/common/decorators/auth.decorator';
import { ApiAuth } from 'src/common/decorators/swagger.decorator';
import { GetUser } from 'src/common/decorators/user.decorator';
import { ROLES } from '../users/role/enums/role.enum';
import { IUser } from '../users/user/entities/user.entity';
import { HomeSummary } from './dto/home-summary.dto';
import { HomeService } from './home.service';

@SkipThrottle()
@ApiTags('Home')
@Controller('home')
export class HomeController {
  constructor(private readonly homeService: HomeService) {}

  @Get()
  @Auth([ROLES.USER])
  @ApiAuth('Level, points and streak for the Home screen')
  @ApiOkResponse({ type: HomeSummary })
  getHome(@GetUser() user: IUser) {
    const data = this.homeService.getSummary(user);

    return { data };
  }
}
