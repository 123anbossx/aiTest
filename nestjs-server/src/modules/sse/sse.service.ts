import { Injectable } from '@nestjs/common';
import type { Response } from 'express';

/** 写死的推送内容：想改只动这里 */
const STREAM_TEXT = [
  'SSE（Server-Sent Events）是一种基于 HTTP 的单向推送技术。',
  '客户端发起一次普通的 GET 请求，服务端返回 Content-Type: text/event-stream，然后把这个响应一直挂住不关闭，',
  '之后每当有数据，就往这条连接里写一段文本。',
  '每段文本由若干字段行组成，格式是「字段名: 值」，并且必须以一个空行结束，否则浏览器不会派发事件。',
  '常见字段有四个：data 是消息正文，event 是自定义事件名，id 是事件编号，retry 是断线后的重连间隔。',
  '浏览器收到流之后会自动解析：没有 event 字段的消息派发给 onmessage，有 event 字段的派发给同名监听器。',
  '如果连接意外断开，EventSource 会按照 retry 指定的时间自动重连，并在请求头带上 Last-Event-ID，',
  '服务端可以据此把断开期间漏掉的消息补发回来。',
  '和 WebSocket 相比，SSE 是单向的、更轻量，还自带自动重连，',
  '非常适合大模型逐字吐字这种「服务端持续输出、客户端只管接收」的场景。',
].join('');

/** 按单个字符切开逐个推（Array.from 能正确处理中文和 emoji） */
const CHUNKS = Array.from(STREAM_TEXT);
/** 每个字之间的间隔，调小推得更快 */
const INTERVAL_MS = 60;
const HEARTBEAT_MS = 15000;

@Injectable()
export class SseService {
  /** 所有在线的 SSE 连接 */
  private readonly clients = new Set<Response>();
  /** 当前是否正在推送（防止重复点击叠加定时器） */
  private timer: NodeJS.Timeout | null = null;

  /** 接口一：页面进来就调，只负责「登记连接 + 保持住」，不发业务数据 */
  connect(res: Response): void {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    res.write('retry: 3000\n\n'); // 断线 3s 后自动重连
    res.write(': connected\n\n'); // 注释行，客户端忽略

    this.clients.add(res);

    // 心跳：长时间没数据会被网关掐断
    const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);

    // 页面关闭 / 刷新时清掉，防止连接泄漏
    res.on('close', () => {
      clearInterval(heartbeat);
      this.clients.delete(res);
    });
  }

  /** 接口二：点按钮调，后端开始向所有在线连接推数据 */
  start(): { clients: number; message: string } {
    if (!this.clients.size) {
      return { clients: 0, message: '当前没有客户端连接，请先连 /api/sse/connect' };
    }
    if (this.timer) {
      clearInterval(this.timer); // 重复点击就重新开始
    }

    let index = 0;
    this.timer = setInterval(() => {
      if (index >= CHUNKS.length) {
        this.broadcast('event: done\ndata: [DONE]\n');
        clearInterval(this.timer as NodeJS.Timeout);
        this.timer = null;
        return;
      }

      const payload = JSON.stringify({ delta: CHUNKS[index], index: index + 1 });
      this.broadcast(`id: ${index + 1}\nevent: delta\ndata: ${payload}\n`);
      index += 1;
    }, INTERVAL_MS);

    return { clients: this.clients.size, message: '开始推送' };
  }
  stopPushStream():{status:boolean}{
     this.timer && clearInterval(this.timer)
     this.timer = null
     return {status:true}
  }
   featchTest():Promise<{name:number}>{
       return new Promise((resolve,reject)=>{
           setTimeout(()=>{
               resolve({
                  name:123
               })
           },3000)
       })
   }
  /** 在线连接数（调试用） */
  get onlineCount(): number {
    return this.clients.size;
  }

  /** 给所有在线连接发一段原始报文，自动补结尾空行 */
  private broadcast(raw: string): void {
    const payload = raw.endsWith('\n\n') ? raw : `${raw}\n\n`;
    for (const res of this.clients) {
      res.write(payload);
    }
  }
}
