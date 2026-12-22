// ============================================================
// 工具定义（给模型看的说明书） + 工具实现（真正执行的代码）
// ============================================================

// 模拟天气数据：真实项目里这里会去调天气 API
const MOCK_WEATHER = {
  北京: '晴，-3℃ ~ 6℃，微风',
  上海: '多云，5℃ ~ 12℃，东北风 2 级',
  广州: '晴，14℃ ~ 22℃，微风',
  深圳: '多云，16℃ ~ 24℃，微风',
  庆阳: '小雪转阴，-10℃ ~ -4℃，微风',
  西安: '阴，-2℃ ~ 5℃，微风',
  成都: '小雨，6℃ ~ 11℃，微风',
  杭州: '多云，3℃ ~ 10℃，微风',
};

// 实现计算器方法
function add(a, b) {
  return a + b;
}

// 查询天气：只支持上面写死的几个城市
function getWeather(city) {
  const key = String(city ?? '').trim();
  const desc = MOCK_WEATHER[key];
  if (!desc) {
    return `暂无「${key || '未知城市'}」的天气数据`;
  }
  return `${key}今天${desc}`;
}

// 工具名 → 函数。模型只返回工具名，要靠这张表找到真正要执行的函数
export const toolHandlers = {
  add,
  getWeather,
};

// 工具清单：原样塞进请求体的 tools 字段，模型靠它决定调用哪个
export const toolSchema = [
  {
    type: 'function',
    function: {
      name: 'add',
      description: '计算两个数字的和。当用户询问两个数相加、求和时调用。',
      parameters: {
        type: 'object',
        properties: {
          a: {
            type: 'number',
            description: '第一个加数',
          },
          b: {
            type: 'number',
            description: '第二个加数',
          },
        },
        required: ['a', 'b'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getWeather',
      description:
        '查询指定城市的实时天气。当用户询问某个城市今天或当前的天气、温度时调用此工具。',
      parameters: {
        type: 'object',
        properties: {
          city: {
            type: 'string',
            description: '城市名称，例如「北京」「庆阳」',
          },
        },
        required: ['city'],
      },
    },
  },
];
