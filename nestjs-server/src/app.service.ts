import { Injectable } from '@nestjs/common';

export interface HealthResponse {
  status: string;
  service: string;
  time: string;
}

@Injectable()
export class AppService {
  getHealth(): HealthResponse {
    return {
      status: 'ok',
      service: 'nestjs-server',
      time: new Date().toISOString(),
    };
  }
}
