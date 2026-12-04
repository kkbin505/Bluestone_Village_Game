// NPC 闲聊的 Claude 接入（Anthropic 官方 SDK）。默认用最便宜的 Claude Haiku 5.5。
// 密钥从 CLAUDE_API_KEY 读（也认 ANTHROPIC_API_KEY）；CLAUDE_MODEL 可换模型。
import Anthropic from '@anthropic-ai/sdk';

export const CLAUDE_DEFAULT_MODEL = 'claude-haiku-5-5';

export function createClaude({ apiKey, model = CLAUDE_DEFAULT_MODEL }) {
  // 失败由 npcAi.js 换下一家顶上，这里不让 SDK 多次重试，免得玩家干等
  const client = new Anthropic({ apiKey, timeout: 20_000, maxRetries: 1 });

  // system：人设与要求；messages：[{ role: 'user' | 'assistant', content }]
  async function reply(system, messages) {
    let res;
    try {
      res = await client.messages.create({
        model,
        max_tokens: 400,
        // NPC 一句话闲聊：关掉思考、低 effort，回得快也省钱
        thinking: { type: 'disabled' },
        output_config: { effort: 'low' },
        system,
        messages,
      });
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw new Error('Claude 密钥无效（检查 CLAUDE_API_KEY）');
      if (e instanceof Anthropic.RateLimitError) throw new Error('Claude 请求太频繁');
      if (e instanceof Anthropic.APIError) throw new Error(`Claude HTTP ${e.status}: ${String(e.message).slice(0, 200)}`);
      throw e;
    }
    if (res.stop_reason === 'refusal') throw new Error(`Claude 拒绝回答（${res.stop_details?.category ?? '未知原因'}）`);
    const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
    if (!text) throw new Error('Claude 返回为空');
    return text;
  }

  return { reply };
}
