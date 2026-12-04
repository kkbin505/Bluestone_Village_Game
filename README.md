# 青石村 Bluestone Village —— 古风像素多人社交网页游戏

一座依山傍水的小村子。受邀的朋友扫码进村，用手机或电脑浏览器就能玩：四处走走、聊天、打招呼，找村民说话、做小委托，在茶馆对坐猜拳掷骰子。没有打怪，主打社交。

## 玩法一览
- **6 个原创角色**：剑客、医女、书生、侠女、道士、少年
- **多人同屏**：看到彼此走动，头顶聊天气泡；频道分「附近 / 全村 / 私聊」
- **表情**：👋 🙏 😄 ❤️ 等，点别人还能作揖、私聊、看名帖
- **坐下**：广场长椅、荷塘边、茶馆茶桌
- **茶馆小游戏**：两人对坐同一张茶桌 → 猜拳（三局两胜）或掷骰子，战绩记在名帖上
- **NPC 与小委托**：帮桂花婶找猫、替白先生送书、猜小豆子的谜语、听说书
- **AI 闲聊**（可选）：茶馆周掌柜、说书人柳三更可以自由聊天，支持 **OpenAI** 和 **通义千问**
- **海边与观日崖**：出村口一路往南就是海——沙滩、栈桥、渔船和老渔夫陈阿海。往西走到观日崖，坐上「观日长椅」（或站到栈桥尽头按「眺望」），画面会切换成海上落日的远景：夕阳沉入海面、金色光路、远处渔村灯火、海鸥和帆影，还有轻柔的海浪声（右上角可静音）。坐在旁边的朋友会一起出现在崖边，聊天气泡照常显示。传说崖上的黄昏永远不落，所以任何时候去都是日落。
- **柯基「黄豆」**：全村一起养的狗，在老槐树广场南边来回跑，跑累了会坐一会儿。有人走近它就「汪！汪！」叫两声，还会转过来看着你。按「对话」可以摸摸它、扔小石子。它没有尾巴，开心了只好扭屁股。
- **游艺坊（FC 游戏机）**：村口往南的路边有一家游艺坊，门口摆着四台游戏机。走到机子前按「玩游戏」，放入你自己的 `.nes` 或 `.zip` 卡带文件就能玩。
  - 电脑：方向键 / WASD 移动，J 或 Z = B，K 或 X = A，回车 = START，Shift = SELECT，Esc 离开
  - 手机（iPhone / Android）：自动出现虚拟手柄（十字键支持斜方向），竖屏横屏都能玩；iPhone 从「文件」App 里选卡带
  - 玩过的卡带记在机子里，离开时自动保存进度，下次接着玩；另有一个手动存档位
  - 正在玩的人头顶会显示 🎮
  - 卡带只在玩家自己的设备上运行，不会上传到服务器。**仓库和服务器不提供任何游戏文件**，请只使用你有合法副本的游戏或允许自由分发的自制游戏
- **昼夜**：按北京时间入夜，灯笼会亮
- **操作**：电脑用 WASD/方向键移动、空格交互、T 聊天、Esc 关闭；手机用左下摇杆和右下按钮

## 本地试玩
```bash
npm install
cp .env.example .env      # 改 ADMIN_KEY；PUBLIC_URL 填 http://localhost:3000
npm start
```
打开 http://localhost:3000/admin ，用 ADMIN_KEY 登录 → 生成邀请 → 打开二维码下方的链接进村。
想用手机在同一个 WiFi 下测试：把 `PUBLIC_URL` 设成 `http://电脑局域网IP:3000`，重启后生成的二维码手机就能扫。

## 部署到 VPS（Docker + 自动 HTTPS）
1. 买个域名，加一条 A 记录指向 VPS 的公网 IP；VPS 防火墙/安全组放行 80 和 443。
2. 在 VPS 上装 Docker，把本项目传上去。
3. `cp .env.example .env`，填写 `DOMAIN`、`PUBLIC_URL=https://你的域名`、`ADMIN_KEY`，按需填 AI Key。
4. 在项目根目录运行：
   ```bash
   docker compose -f deploy/docker-compose.yml --env-file .env up -d --build
   ```
5. 访问 `https://你的域名/admin` 生成邀请。

数据保存在项目的 `data/db.json`，记得定期备份。更新代码后重复第 4 步即可。
> 国内云服务器使用 80/443 端口通常需要域名备案。

## 邀请机制
- 每个邀请对应一个专属二维码，**第一次打开时绑定到那台设备**（浏览器 cookie）。
- 二维码被转发给别人也进不来（会看到「已被绑定」）。
- 管理页操作：
  - **作废**：立刻踢下线，永久失效
  - **重置**：对方换手机或清了浏览器数据时用，保留角色，用原二维码重新进入
  - **删除**：作废后才能删，会一并删除角色数据

## AI 闲聊配置
| 变量 | 说明 |
|---|---|
| `OPENAI_API_KEY` | OpenAI 的 Key |
| `DASHSCOPE_API_KEY` | 通义千问（阿里云百炼）的 Key |
| `AI_PROVIDER` | `openai` 或 `qwen`：两个都配置时主用哪个，失败时自动切换到另一个 |
| `OPENAI_MODEL` / `QWEN_MODEL` | 模型，默认 `gpt-4o-mini` / `qwen-plus` |
| `OPENAI_BASE_URL` / `QWEN_BASE_URL` | 接口地址；国际版千问用 `https://dashscope-intl.aliyuncs.com/compatible-mode/v1` |
| `AI_RATE_PER_MIN` | 每人每分钟上限，默认 8 |

两个 Key 都不填时，「闲聊几句」选项会自动隐藏，其余功能不受影响。

## 目录
```
server/   index.js 路由 · auth.js 邀请与会话 · world.js 多人同步 · minigame.js 茶桌小游戏 · npcAi.js AI 闲聊 · db.js 存储
shared/   map.js 村庄地图 · characters.js 角色 · npcs.js NPC 与对话（前后端共用）
public/   index.html 游戏 · join.html 入村 · admin.html 管理 · js/ 渲染、输入、联网、界面
deploy/   Dockerfile · docker-compose.yml · Caddyfile
```

## 自己加内容
- **改对话 / 加 NPC**：编辑 `shared/npcs.js`。新增的剧情标记要加进 `FLAGS` 白名单。
- **改地图**：编辑 `shared/map.js` 里的 `build()`，房子、树、长椅都是一行代码。
- 调试：网址加 `?night` 或 `?day` 可以强制夜晚或白天。

## 许可证
[MIT](LICENSE)。游艺坊使用了 [JSNES](https://github.com/bfirsh/jsnes)（Apache-2.0）和 [fflate](https://github.com/101arrowz/fflate)（MIT）。
