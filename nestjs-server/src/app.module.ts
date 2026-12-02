import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import {SseModule} from './modules/sse/sse.module'
import {StreamModule} from './modules/stream/stream.module'
import {ChatModule} from './modules/chat/chat.module'

@Module({
  imports: [SseModule,StreamModule,ChatModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {

}
