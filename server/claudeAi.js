// NPC 闲聊的 Claude 接入（Anthropic 官方 SDK）。由 npcAi.js 在配置了密钥时按需加载。
// 密钥从 CLAUDE_API_KEY 读（也认 ANTHROPIC_API_KEY）；CLAUDE_MODEL 可换模型，默认 Claude Haiku 5.5。
import Anthropic from '@anthropic-ai/sdk';

export function createClaude({ apiKey, model }) {
  // 失败由 npcAi.js 换下一家顶上，所以 SDK 不重试，最多等 20 秒，和其他服务商一样
  const client = new Anthropic({ apiKey, timeout: 20_000, maxRetries: 0 });

  // system：人设与要求；messages：[{ role: 'user' | 'assistant', content }]
  async function reply(system, messages) {
    let res;
    try {
      res = await client.messages.create({
        model,
        max_tokens: 200, // 和其他服务商一致；回复反正会截到 200 字
        // NPC 一句话闲聊：关掉思考、低 effort，回得快也省钱
        thinking: { type: 'disabled' },
        output_config: { effort: 'low' },
        system,
        messages,
      });
    } catch (e) {
      // 超时要排在最前：它也是 APIError 的子类。名字设成 TimeoutError，npcAi.js 才会提示「超时」
      if (e instanceof Anthropic.APIConnectionTimeoutError) throw Object.assign(new Error('Claude 超时'), { name: 'TimeoutError' });
      if (e instanceof Anthropic.APIConnectionError) throw new Error(`Claude 连接失败：${String(e.message).slice(0, 200)}`);
      if (e instanceof Anthropic.AuthenticationError) throw new Error('Claude 密钥无效（检查 CLAUDE_API_KEY）');
      if (e instanceof Anthropic.RateLimitError) throw new Error('Claude 请求太频繁');
      if (e instanceof Anthropic.APIError) throw new Error(`Claude HTTP ${e.status ?? '?'}: ${String(e.message).slice(0, 200)}`);
      throw e;
    }
    if (res.stop_reason === 'refusal') throw new Error(`Claude 拒绝回答（${res.stop_details?.category ?? '未知原因'}）`);
    const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
    if (!text) throw new Error('Claude 返回为空');
    return text;
  }

  return { reply };
}
