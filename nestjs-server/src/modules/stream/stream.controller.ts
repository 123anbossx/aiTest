import { BadRequestException, Body, Controller, Get, NotFoundException, Post, Query, Res, Req } from '@nestjs/common';
import type { Response,Request } from 'express';
import { StreamService, LONG_TEXT } from './stream.service';
import {readFileSync,statSync,createReadStream} from 'fs'

/** 把 query 字符串安全地转成 [min, max] 区间内的整数，非法值回落到 fallback */
function toInt(value: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(value);
  if (value === undefined || value === '' || !Number.isFinite(n)) return fallback;
  return Math.min(Math.max(Math.trunc(n), min), max);
}

@Controller('stream')
export class StreamController {
  constructor(private readonly sseService: StreamService) {}
  @Get('start')
  start(@Req() req:Request,@Res() res: Response){
    let fileUrl = './video/1.mp4'
    try{
      let fileStat = statSync(fileUrl)
      const totalSize = fileStat.size
      const range = req.headers.range
      res.setHeader('Accept-Ranges', 'bytes')
      if(!range){
            res.writeHead(200,{'Content-Type': 'video/mp4', 'Content-Length': totalSize})
            createReadStream(fileUrl).pipe(res)
            
            return
      }
        const match = /bytes=(\d*)-(\d*)/.exec(range) || []
        const start = match[1]?parseInt(match[1], 10):0
        const end = match[2]?parseInt(match[2], 10):totalSize-1
  
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= totalSize) {
        res.writeHead(416, { 'Content-Range': `bytes */${totalSize}` });
        res.end();
        return;
      }
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${totalSize}`,
        'Content-Length': end - start + 1,
        'Content-Type': 'video/mp4',
      })
     const readStream =createReadStream(fileUrl, { start, end })
     readStream.on('close',()=>{
        res.end()
      })
      readStream.on('error',()=>{
        res.end()
      })
      readStream.pipe(res);

    }catch(e){
      throw new BadRequestException(`文件不存在:${fileUrl}`)
    }

    // let buffers = readFileSync('./video/1.mp4')
    // res.writeHead(200, {
    //   'Content-Type': 'video/mp4',
    //   'Content-Length': buffers.length,
    // })
    // res.write(buffers)
  }

  /**
   * GET /api/stream/text —— 流式返回 imgs/2.text
   * 慢速参数：?slow=1&interval=300&size=400
   *   slow=1    开启慢速（一段一段吐）
   *   interval  每块之间停多久，毫秒（默认 300，范围 20~5000）
   *   size      每块多少字节（默认 400，范围 50~64K）
   */
  @Get('text')
  async text(
    @Query('slow') slow: string,
    @Query('interval') interval: string,
    @Query('size') size: string,
    @Res() res: Response,
  ) {
    const fileUrl = './imgs/2.text';

    // 先确认文件存在：这一步失败时响应头还没发，可以正常抛异常让 Nest 转成 404
    let totalSize: number;
    try {
      totalSize = statSync(fileUrl).size;
    } catch {
      throw new NotFoundException(`文件不存在: ${fileUrl}`);
    }

    const isSlow = slow === '1' || slow === 'true';

    /* ---------------- 普通模式：全速流式（13KB 一个 chunk 就发完） ---------------- */
    if (!isSlow) {
      res.writeHead(200, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Length': totalSize,
        'Cache-Control': 'no-cache',
      });

      const stream = createReadStream(fileUrl);
      stream.on('error', () => res.destroy());
      res.on('close', () => stream.destroy());
      stream.pipe(res);
      return;
    }

    /* ------------- 慢速模式：不设 Content-Length，走 chunked，一块一块发 ------------- */
    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-cache',
      'X-Accel-Buffering': 'no',
    });

    let closed = false;
    // 每块大小与间隔都可调：?interval=500&size=200
    const delayMs = Math.min(Math.max(Number(interval) || 300, 20), 5000);
    const chunkSize = Math.min(Math.max(Number(size) || 400, 50), 64 * 1024);

    // encoding: 'utf8' 保证不会把汉字切断（StringDecoder 会处理多字节边界）
    const stream = createReadStream(fileUrl, { encoding: 'utf8', highWaterMark: chunkSize });

    res.on('close', () => {
      closed = true;
      stream.destroy();
    });
    stream.on('error', () => res.destroy());

    for await (const chunk of stream) {
      if (closed) break;

      // 背压：缓冲区满了就等 drain，别硬塞
      if (!res.write(chunk)) {
        await new Promise<void>((resolve) => res.once('drain', resolve));
      }

      // 人为延迟，模拟弱网/AI 吐字
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }

    if (!closed) res.end();
  }

  /**
   * GET /api/stream/sse —— 同样的文件内容，改用 text/event-stream 推送
   * 参数：?interval=150（每条事件之间停多久，默认 150ms）
   */
  @Get('sse')
  async sse(@Query('interval') interval: string, @Res() res: Response) {
    const fileUrl = './imgs/2.text';

    try {
      statSync(fileUrl);
    } catch {
      throw new NotFoundException(`文件不存在: ${fileUrl}`);
    }

    // SSE 必备响应头
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    res.write('retry: 3000\n\n'); // 断线 3 秒后自动重连
    res.write(': connected\n\n'); // 注释行，客户端忽略

    const delayMs = Math.min(Math.max(Number(interval) || 150, 20), 5000);
    const stream = createReadStream(fileUrl, { encoding: 'utf8' });

    let closed = false;
    res.on('close', () => {
      closed = true;
      stream.destroy();
    });
    stream.on('error', () => res.destroy());

    let buffer = '';
    let id = 0;

    // 发一条 SSE 事件：id + event + data，最后必须空行
    const sendEvent = async (line: string): Promise<void> => {
      id += 1;
      const ok = res.write(`id: ${id}\nevent: message\ndata: ${line}\n\n`);
      if (!ok) await new Promise<void>((resolve) => res.once('drain', resolve));
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    };

    // 按行发送；注意跨 chunk 的半行要留在 buffer 里
    for await (const chunk of stream) {
      if (closed) break;
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (closed) break;
        await sendEvent(line.replace(/\r$/, ''));
      }
    }

    if (!closed && buffer) await sendEvent(buffer.replace(/\r$/, ''));

    if (!closed) {
      res.write('event: done\ndata: [DONE]\n\n'); // 结束标记
      res.end();
    }
  }

  /**
   * GET /api/stream/bytes —— 逐字节流式返回 imgs/2.text
   * 参数：?delay=2（每字节间隔毫秒，默认 2）&limit=1500（最多发多少字节，默认 1500）
   */
  @Get('bytes')
  async bytes(
    @Query('delay') delay: string,
    @Query('limit') limit: string,
    @Res() res: Response,
  ) {
    const fileUrl = './imgs/2.text';

    let fileSize: number;
    try {
      fileSize = statSync(fileUrl).size;
    } catch {
      throw new NotFoundException(`文件不存在: ${fileUrl}`);
    }

    const delayMs = Math.min(Math.max(Number(delay) || 30, 0), 500);
    const maxBytes = Math.min(Math.max(Number(limit) || 300, 1), fileSize);

    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-cache',
      'X-Accel-Buffering': 'no',
    });

    // 关掉 Nagle 算法，否则内核会把连续的小包合并，逐字节的效果就看不到了
    res.socket?.setNoDelay(true);

    // highWaterMark: 1 → 每次只从文件读 1 个字节
    const stream = createReadStream(fileUrl, { highWaterMark: 1 });

    let sent = 0;
    let closed = false;

    res.on('close', () => {
      closed = true;
      stream.destroy();
    });
    stream.on('error', () => res.destroy());

    for await (const chunk of stream) {
      if (closed) break;

      // 一个字节写一次
      if (!res.write(chunk)) {
        await new Promise<void>((resolve) => res.once('drain', resolve));
      }

      sent += 1;
      if (sent >= maxBytes) break;
      if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    }

    stream.destroy();
    if (!closed) res.end();
  }

  /**
   * GET /api/stream/long-text —— 返回一大片文本（普通 JSON，一次性返回）
   *
   * 响应：
   *   { "text": "…约 2200 字…", "length": 2200 }
   *
   * 文本内容内联在 stream.service.ts 的 LONG_TEXT 里，不读磁盘文件。
   */
  @Get('long-text')
  getLongText(): { text: string; length: number } {
    return {
      text: LONG_TEXT,
      length: LONG_TEXT.length,
    };
  }

  /**
   * GET /api/stream/bytes-stream —— 流式返回**原始字节**，前端 read() 拿到的就是 Uint8Array
   *
   * 参数：
   *   size      每块多少字节（默认 16，范围 1~65536）
   *   interval  每块间隔毫秒（默认 30，范围 0~1000）
   *   limit     最多发多少字节（默认 1500，上限 = 文本总字节数 5573）
   *
   * 特点：
   *   - 按「字节」切，不按字符切 → 中文可能被劈成两半（size=16 时必劈）
   *     正好用来验证 TextDecoder 的 { stream: true } 为什么必要
   *   - 不设 Content-Length → chunked，前端能一块一块收到
   *   - Content-Type 是 application/octet-stream，明确告诉浏览器这是二进制
   *
   * 例：/api/stream/bytes-stream?size=16&interval=30&limit=1500
   */
  @Get('bytes-stream')
  async bytesStream(
    @Query('size') size: string,
    @Query('interval') interval: string,
    @Query('limit') limit: string,
    @Res() res: Response,
  ): Promise<void> {
    const buffer = Buffer.from(LONG_TEXT, 'utf8');

    const chunkSize = toInt(size, 16, 1, 65536);
    const delayMs = toInt(interval, 30, 0, 1000);
    let maxBytes = toInt(limit, 1500, 1, buffer.length);

    // 把截断点回退到最近的字符边界。
    // UTF-8 里以 10 开头的字节是"续接字节"，说明这个位置落在某个字符的中间，
    // 直接停在这里会让文件末尾多出半个汉字 → 整体不再是合法 UTF-8 → 编辑器拒绝打开。
    while (maxBytes > 0 && maxBytes < buffer.length && (buffer[maxBytes] & 0xc0) === 0x80) {
      maxBytes -= 1;
    }

    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    });

    // 关掉 Nagle，否则连续小包会被内核攒起来，前端就看不到"逐块到达"
    res.socket?.setNoDelay(true);

    let closed = false;
    res.on('close', () => {
      closed = true;
    });

    for (let i = 0; i < maxBytes; i += chunkSize) {
      if (closed) break;

      // subarray 是零拷贝视图，只改起止位置，不复制内存
      const chunk = buffer.subarray(i, Math.min(i + chunkSize, maxBytes));

      if (!res.write(chunk)) {
        await new Promise<void>((resolve) => res.once('drain', resolve));
      }

      if (delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    if (!closed) res.end();
  }
}

