import 'dotenv/config';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  // 关闭默认 body 解析：body-parser 默认 limit 只有 100kb，
  // 前端把图片转 base64 后动辄几 MB，会直接被框架以 413 拒绝
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });

  // 手动注册并放宽上限，多图叠加也放得下
  app.useBodyParser('json', { limit: '20mb' });
  app.useBodyParser('urlencoded', { limit: '20mb', extended: true });

  // 统一前缀：所有接口都是 /api/xxx
  app.setGlobalPrefix('api');

  // 本地开发放开跨域，前端 5173 可以直接请求
  app.enableCors({ origin: false });

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);

  Logger.log(`服务已启动：http://localhost:${port}/api/health`, 'Bootstrap');
}

void bootstrap();
