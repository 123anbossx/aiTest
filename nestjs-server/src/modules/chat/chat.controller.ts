import { BadRequestException, Body, Controller, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import * as https from 'https';

interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  /**
   * assistant 申请调用工具时带这个字段，结构：
   * [{ id, type: 'function', function: { name, arguments } }]
   * 回传给上游时必须原样保留，否则上游会认为「tool 消息找不到对应的调用」
   */
  tool_calls?: unknown[];
  /** role 为 tool 时，对应哪一次 tool_call（就是上面那个 id） */
  tool_call_id?: string;
  /** role 为 tool 时的工具名，可选 */
  name?: string;
}

interface ChatBody {
  messages?: ChatMessage[];
  model?: string;
  stream?: boolean;
  temperature?: number;
  max_tokens?: number;
  /** Function Calling：工具清单（OpenAI 兼容格式，原样透传给上游） */
  tools?: unknown[];
  /** Function Calling：工具选择策略，如 'auto' / 'none' / 指定某个工具 */
  tool_choice?: unknown;
  /**
   * 调试用：不复用上游，直接返回一段假的 SSE，
   * 用于验证前端对「流式中途异常」的处理
   * - mid-error：吐几段后直接销毁连接（触发网络层报错）
   * - mid-truncate：吐几段后正常结束，但不发 [DONE]（触发静默截断）
   */
  simulate?: 'mid-error' | 'mid-truncate';
}

@Controller('chat')
export class ChatController {
  /**
   * POST /api/chat
   *
   * 作用：浏览器 → 本服务 → DeepSeek，把 Key 留在服务端。
   * 上游返回的 SSE 流会原样透传，所以前端拿到的格式和直连 DeepSeek 完全一致。
   *
   * 请求体：{ messages: [{ role, content }], model?: string, ... }
   * 响应：text/event-stream，每行 `data: {...}`，以 `data: [DONE]` 结束
   */
  @Post()
  chat(@Body() body: ChatBody, @Res() res: Response): void {
    // 调试分支：不看真实 Key，直接跑模拟流
    if (body?.simulate) {
      this.mockBrokenStream(body.simulate, res);
      return;
    }

    const apiKey = process.env.DEEPSEEK_API_KEY;
    if (!apiKey) {
      throw new BadRequestException('服务端未配置 DEEPSEEK_API_KEY，请检查 nestjs-server/.env');
    }

    if (!Array.isArray(body?.messages) || body.messages.length === 0) {
      throw new BadRequestException('messages 不能为空');
    }

    // 默认流式；前端传 stream: false 时走一次性返回，方便先把 Function Calling 跑通
    const isStream = body.stream !== false;

    const payload = JSON.stringify({
      model: body.model ?? 'deepseek-flash',
      messages: body.messages,
      stream: isStream,
      temperature: body.temperature ?? 0.7,
      max_tokens: body.max_tokens ?? 8192,
      // Function Calling：原样透传，前端定义成什么样就发给上游什么样
      ...(body.tools ? { tools: body.tools } : {}),
      ...(body.tool_choice !== undefined ? { tool_choice: body.tool_choice } : {}),
    });

    const upstream = https.request(
      {
        hostname: 'api.deepseek.com',
        path: '/chat/completions',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          Accept: isStream ? 'text/event-stream' : 'application/json',
        },
      },
      (upRes) => {
        // 透传状态码：401 / 402 / 429 这些错误也要让前端看得到真实原因
        const rawType = upRes.headers['content-type'];
        const contentType = Array.isArray(rawType)
          ? rawType[0]
          : rawType ?? 'text/event-stream; charset=utf-8';

        res.writeHead(upRes.statusCode ?? 502, {
          'Content-Type': contentType,
          'Cache-Control': 'no-cache, no-transform',
          'X-Accel-Buffering': 'no',
        });

        // 原样转发字节流，不做任何解析
        upRes.pipe(res);
      },
    );

    upstream.on('error', (e: Error) => {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      }
      res.end(JSON.stringify({ error: e.message }));
    });

    // 浏览器断开（用户点停止 / 关页面）→ 立刻掐掉上游，别继续烧 token
    res.on('close', () => {
      if (!res.writableFinished) {
        upstream.destroy();
      }
    });

    upstream.write(payload);
    upstream.end();
  }

  /**
   * 造一条「半途而废」的 SSE：先正常吐 3 段内容，然后按模式制造异常
   * mid-error    → res.destroy()，客户端 reader.read() 会抛网络错误
   * mid-truncate → res.end()，客户端收到 done=true，但永远等不到 [DONE]
   */
  private mockBrokenStream(
    mode: 'mid-error' | 'mid-truncate',
    res: Response,
  ): void {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const chunks = [
      '这是第一段正常输出的内容，',
      '这是第二段正常输出的内容，',
      '这是第三段正常输出的内容，',
    ];
    let index = 0;

    const timer = setInterval(() => {
      if (index < chunks.length) {
        res.write(
          `data: ${JSON.stringify({
            id: 'mock',
            choices: [{ index: 0, delta: { content: chunks[index] } }],
          })}\n\n`,
        );
        index += 1;
        return;
      }

      clearInterval(timer);

      if (mode === 'mid-truncate') {
        res.end();
        return;
      }

      res.destroy();
    }, 400);

    // 客户端提前断开时别让定时器继续跑
    res.on('close', () => clearInterval(timer));
  }
}
