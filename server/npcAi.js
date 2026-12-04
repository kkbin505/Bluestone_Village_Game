// NPC AI 闲聊：支持 OpenAI、通义千问（DashScope OpenAI 兼容接口）和 Claude（server/claudeAi.js）
import { WORLD_LORE } from '../shared/npcs.js';
import { charById } from '../shared/characters.js';

// Claude 默认用最便宜的 Haiku 5.5；SDK 只在配置了 Claude 密钥后才加载，没装也不影响开服
const CLAUDE_DEFAULT_MODEL = 'claude-haiku-5-5';

const PRESETS = {
  openai: {
    label: 'OpenAI',
    keys: ['OPENAI_API_KEY'],
    baseURL: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  qwen: {
    label: '通义千问',
    keys: ['DASHSCOPE_API_KEY', 'QWEN_API_KEY'],
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
  },
};

export function createAI(env = process.env) {
  const providers = [];
  for (const [name, p] of Object.entries(PRESETS)) {
    const key = p.keys.map((k) => env[k]).find(Boolean);
    if (!key) continue;
    const U = name.toUpperCase();
    providers.push({
      name, label: p.label, key,
      baseURL: (env[`${U}_BASE_URL`] || p.baseURL).replace(/\/$/, ''),
      model: env[`${U}_MODEL`] || p.model,
    });
  }
  const claudeKey = env.CLAUDE_API_KEY || env.ANTHROPIC_API_KEY;
  if (claudeKey) {
    const model = env.CLAUDE_MODEL || CLAUDE_DEFAULT_MODEL;
    let claude; // 第一次用到时再加载 SDK
    // Claude 的 system 单独传，messages 只含 user / assistant
    providers.push({
      name: 'claude', label: 'Claude', model,
      async call([sys, ...rest]) {
        claude ||= (await import('./claudeAi.js')).createClaude({ apiKey: claudeKey, model });
        return claude.reply(sys.content, rest);
      },
    });
  }
  // 主用方排在最前，其余作为失败时的备用
  const primary = (env.AI_PROVIDER || '').toLowerCase();
  providers.sort((a, b) => (b.name === primary) - (a.name === primary));

  if (providers.length) console.log(`[ai] 已启用：${providers.map((p) => `${p.label}(${p.model})`).join(' → ')}`);
  else console.log('[ai] 未配置 OPENAI_API_KEY / DASHSCOPE_API_KEY / CLAUDE_API_KEY，NPC 闲聊已关闭');

  const history = new Map(); // `${playerId}:${npcId}` -> messages
  const usage = new Map();   // playerId -> [timestamps]
  const PER_MIN = +env.AI_RATE_PER_MIN || 8;

  async function call(p, messages, maxTokens = 200) {
    if (p.call) return p.call(messages);
    const res = await fetch(`${p.baseURL}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.key}` },
      body: JSON.stringify({ model: p.model, messages, max_tokens: maxTokens, temperature: 0.8 }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`${p.label} HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const json = await res.json();
    const text = json.choices?.[0]?.message?.content?.trim();
    if (!text) throw new Error(`${p.label} 返回为空`);
    return text;
  }

  // opts.context：额外的系统提示（比如正在读的那段书）；opts.key：另开一份对话记录；opts.limit：回答字数上限
  async function chat(player, npc, text, opts = {}) {
    if (!providers.length) throw new Error('AI 未启用');
    const now = Date.now();
    const list = (usage.get(player.id) || []).filter((t) => now - t < 60000);
    if (list.length >= PER_MIN) throw new Error(`${npc.name}有些忙，稍后再聊吧`);
    list.push(now);
    usage.set(player.id, list);

    const hk = `${player.id}:${opts.key || npc.id}`;
    const limit = opts.limit || 60;
    const hist = history.get(hk) || [];
    const role = charById[player.charId]?.title || '旅人';
    const system = [
      npc.persona,
      `世界设定：${WORLD_LORE}`,
      `正在和你说话的是一位名叫「${player.name}」的${role}。`,
      `要求：始终用简体中文、以角色口吻回答，口语化，每次不超过 ${limit} 个字（人设里定了更短的字数或只能用叫声回应的，以人设为准）；不要提及自己是 AI 或模型；遇到现代事物时用古人的好奇口吻回应；不输出任何不适宜的内容。`,
      '关于村里的玩法、价格和规则，只按人设和世界设定里写的回答，不知道就说不清楚，不要编造；不提供、不推荐任何游戏或文件的下载来源。',
      opts.context || '',
    ].filter(Boolean).join('\n');
    const messages = [{ role: 'system', content: system }, ...hist, { role: 'user', content: text }];

    let lastErr;
    for (const p of providers) {
      try {
        const reply = (await call(p, messages, limit > 60 ? 320 : 200)).slice(0, Math.max(200, limit * 2));
        hist.push({ role: 'user', content: text }, { role: 'assistant', content: reply });
        history.set(hk, hist.slice(-8));
        return reply;
      } catch (e) {
        lastErr = e;
        console.warn(`[ai] ${e.message}`);
      }
    }
    throw new Error(`${npc.name}一时语塞（${lastErr?.name === 'TimeoutError' ? '超时' : '服务不可用'}）`);
  }

  return { enabled: providers.length > 0, chat };
}
