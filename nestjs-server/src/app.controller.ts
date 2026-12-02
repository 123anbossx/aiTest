import { Controller, Get } from '@nestjs/common';
import { AppService, type HealthResponse } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  /** GET /api/health —— 只用来确认服务跑起来了，可以删 */
  @Get('health')
  getHealth(): HealthResponse {
    return this.appService.getHealth();
  }
}
