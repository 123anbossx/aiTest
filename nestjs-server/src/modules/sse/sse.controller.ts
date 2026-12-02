import { BadRequestException, Body, Controller, Get, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { SseService } from './sse.service';

@Controller('sse')
export class SseController {
  constructor(private readonly sseService: SseService) {}

  /** 接口一：GET /api/sse/connect —— 页面一进来就连接，挂住等推送 */
  @Get('connect')
  connect(@Res() res: Response) {
    this.sseService.connect(res);
  }

  /** 接口二：POST /api/sse/start —— 点按钮触发后端开始推流 */
  @Post('start')
  start() {
    return this.sseService.start();
  }
  @Get('stopPushStream')
   stopPushStream(){
    return this.sseService.stopPushStream()
  }
  /** 调试用：GET /api/sse/online —— 看看现在有几个客户端连着 */
  @Get('online')
  online() {
    return { online: this.sseService.onlineCount };
  }
  /** 调试用：GET /api/sse/featchTest —— 故意抛一个 400 错误，验证前端错误处理 */
  @Get('featchTest')
  async featchTest() {
     let data = await this.sseService.featchTest()
     return data
   
  }
  /** 调试用：POST /api/sse/fetchLaterTest —— 接收 fetchLater 的延迟请求 */
  @Post('fetchLaterTest')
  fetchLaterTest(@Body() body: Record<string, unknown>):void{
    // fetchLater 拿不到响应，只能靠服务端日志确认数据到底有没有送达
    console.log('[fetchLater] 收到数据:', body.name,body.age, new Date().toISOString());
  }

}

