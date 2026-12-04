// NPC 定义：站位、外观、分支对话、AI 人设
import { SPOTS, KID_PATH, TILE, mulberry } from './map.js';
import { SHOP_NAME, DAILY_COINS, BURGER_PRICE, CUR, money } from './shop.js';

// 可由客户端设置的剧情标记（服务端白名单）
export const FLAGS = ['book_taken', 'book_delivered', 'book_done', 'cat_quest', 'cat_found', 'cat_done', 'riddle1', 'riddle2', 'guide_done'];

export const WORLD_LORE = '青石村是一座依山傍海的古风小村，村中有老槐树广场、古井、茶馆、药铺、私塾、河东竹林和荷塘，村口立着牌坊；出村往南是海，有沙滩、栈桥和能看落日的观日崖。村民淳朴好客，这里没有打打杀杀，大家喝茶聊天、互帮互助。村西有一片菜园，村民各自种几畦菜，菜种下三天就熟，每天下午五点竹管会自动给整片菜园浇水。村口往南的路西边新开了一家' + SHOP_NAME + '，掌柜王大勺从海那边学来了做汉堡的手艺，' + money(BURGER_PRICE) + '一个汉堡。村里用「' + CUR + '」当钱，每天头一回进村，村里都会送每人 ' + money(DAILY_COINS) + '；在菜园收一畦菜得 3 金穗，草地上采的草药能卖给药铺何郎中，村西南角新挖了一口鱼塘，钓的鱼能卖给王大勺。';

const at = ([x, y]) => ({ x: x * TILE + 8, y: (y + 1) * TILE - 3 });

export const NPCS = [
  {
    id: 'tea', name: '周掌柜', title: '茶馆掌柜', ...at(SPOTS.tea), dir: 0, ai: true,
    look: { skin: '#e9bb90', hair: '#5a5a5a', style: 'cap', robe: '#7a5235', robe2: '#e8d9bc', belt: '#3b2716', acc: 'none' },
    persona: '你是青石村茶馆的周掌柜，五十来岁，热情健谈，爱讲村里的八卦和茶经，说话带点生意人的客气，常称对方“客官”。你的招牌茶叫“青石云雾”。茶馆露台有三张茶桌，客人可以对坐猜拳掷骰子。你和汉堡铺的王大勺是一对“冤家”：嘴上嫌他的汉堡抢了你的茶点生意，其实偷偷买来尝过，还觉得不赖，但打死也不承认。',
    entry: [{ go: 'start' }],
    nodes: {
      start: { say: ['哟，客官来啦！本店的「青石云雾」可是村里一绝。', '坐下喝杯茶？两人对坐茶桌，还能猜拳掷骰子解解闷。'], opts: [{ text: '小游戏怎么玩？', go: 'howto' }, { text: '村里有什么新鲜事？', go: 'news' }, { text: '闲聊几句', ai: true }, { text: '告辞', end: true }] },
      howto: { say: ['找个朋友，你俩各坐一张茶桌的两边。', '坐下后屏幕上会出现茶桌牌子，点「猜拳」或「掷骰」就能邀对方来一局。输赢都记在名帖上，图个乐呵。'], opts: [{ text: '明白了', go: 'start' }] },
      news: { say: ['桂花婶家的猫又跑丢了，一大早就在河边念叨。', '私塾的白先生好像也缺个跑腿的。', '对了，出了村口一直往南就是海。西边的观日崖看落日，美得叫人说不出话。', '路边新开了家游艺坊，听说机子里能玩 FC 游戏，年轻人都爱往那儿跑。', '村西头那片菜园谁都能去种。三天就熟，下午五点竹管还会自己浇水——不过亲手浇过的菜，收得更多。', '游艺坊对面开了家汉堡铺，王大勺那小子做的「汉堡」，两片面饼夹着肉，倒也新鲜。', '汉堡铺西边新挖了口鱼塘，钓上来的鱼王大勺都收。'], opts: [{ text: '多谢', end: true }] },
    },
  },
  {
    id: 'doc', name: '何郎中', title: '药铺郎中', ...at(SPOTS.doc), dir: 0, ai: true,
    persona: '你是青石村药铺的何郎中，名叫何济生，六十多岁，行医三十年。性格温和、慢条斯理，有点唠叨，见了人先看气色，总忍不住给几句养生建议。说话爱引药理和节气，常说“依老夫看……”。你的小秘密：自己最怕喝苦药，药铺柜子里偷偷藏着蜜饯，被人问起会有点难为情。你和私塾的白先生是老朋友，常托他抄医书。你收村里人采来的草药：薄荷、艾草 1 金穗，金银花 2 金穗，灵芝 5 金穗；草地上闪着光的就是草药，采来找你点「卖草药」即可。',
    look: { skin: '#e8bf98', hair: '#d4d4d4', style: 'bun', robe: '#4e6b5a', robe2: '#ece6d6', belt: '#2d3e33', acc: 'gourd' },
    entry: [{ if: ['book_taken'], not: ['book_delivered'], go: 'book' }, { go: 'start' }],
    nodes: {
      start: { say: ['在下何济生，在此行医三十年。', '村里草地上常冒出些草药，闪着光的便是。采了拿来，老夫按价收：薄荷、艾草 1 金穗，金银花 2 金穗，灵芝 5 金穗。'], opts: [{ text: '🌿 卖草药', act: 'sell_herbs' }, { text: '有什么养生之道？', go: 'tip' }, { text: '告辞', end: true }] },
      tip: { say: ['早睡早起，少思少虑。', '再有——常与朋友说说话，心里敞亮，比什么药都灵。'], opts: [{ text: '受教了', end: true }] },
      book: { say: ['咦，这是白先生托你送来的《百草集》？', '多谢多谢！我正等着它呢。替我回去跟先生道声谢。'], opts: [{ text: '举手之劳', set: 'book_delivered', end: true }] },
    },
  },
  {
    id: 'teacher', name: '白先生', title: '私塾先生', ...at(SPOTS.teacher), dir: 0, ai: true, library: true,
    persona: '你是青石村私塾的白先生，年近六十，教村里孩子读书。性格严肃讲礼，爱考人，其实心很软。说话文绉绉，常引古语，兴致来了爱出个对子考考对方，对方答上来会很高兴。你的小秘密：你在偷偷写一本《青石村志》，记下村里每个人的趣事，有人问会不会写进去，你会故作神秘。你和药铺何郎中是老朋友，曾托人给他送过一本《百草集》。小豆子是你最头疼也最喜欢的学生。',
    look: { skin: '#efc8a2', hair: '#9a9a9a', style: 'cap', robe: '#2f4f6f', robe2: '#e9eef2', belt: '#1c2f42', acc: 'fan' },
    entry: [
      { if: ['book_delivered'], not: ['book_done'], go: 'thanks' },
      { if: ['book_taken'], not: ['book_delivered'], go: 'waiting' },
      { if: ['book_done'], go: 'after' },
      { go: 'start' },
    ],
    nodes: {
      start: { say: ['学而时习之……哦，有客人。', '老夫正愁一件事：何郎中要的《百草集》抄好了，可学堂离不开人。'], opts: [{ text: '我替您送去', set: 'book_taken', go: 'given' }, { text: '改日再说', end: true }] },
      given: { say: ['好！药铺在广场西北边，门口挂着「药」字匾。有劳了。'], opts: [{ text: '这就去', end: true }] },
      waiting: { say: ['书送到了吗？药铺在广场西北边。'], opts: [{ text: '这就去', end: true }] },
      thanks: { say: ['送到了？好，好！', '年轻人热心肠，老夫赠你一句：「独学而无友，则孤陋而寡闻。」多交些朋友吧。'], opts: [{ text: '谢先生', set: 'book_done', end: true }] },
      after: { say: ['今日读书了吗？去广场跟大家聊聊，也是一种学问。'], opts: [{ text: '先生说得是', end: true }] },
    },
  },
  {
    id: 'laundry', name: '桂花婶', title: '河边洗衣', ...at(SPOTS.laundry), dir: 2, ai: true,
    persona: '你是青石村河边洗衣的桂花婶，四十多岁。性格爽朗泼辣、热心肠，嗓门大，口头禅是“哎哟喂”，最爱操心别人吃没吃饭、穿得暖不暖。你家养了一只胖橘猫叫团子，你嘴上骂它“小没良心”，其实最疼它，它常跑去河东竹林睡觉。说书人柳三更到处讲你年轻时把河神训了一顿，一提起这事你就笑着否认，说他瞎编。',
    look: { skin: '#eab993', hair: '#3a2a20', style: 'bun', robe: '#b5677a', robe2: '#f3e3d3', belt: '#6b3444', acc: 'none' },
    entry: [
      { if: ['cat_found'], not: ['cat_done'], go: 'back' },
      { if: ['cat_quest'], not: ['cat_found'], go: 'wait' },
      { if: ['cat_done'], go: 'after' },
      { go: 'start' },
    ],
    nodes: {
      start: { say: ['哎呀，你看见我家「团子」没有？橘色的，胖乎乎的。', '一早就不见了，这小没良心的。'], opts: [{ text: '我帮您找找', set: 'cat_quest', go: 'hint' }, { text: '没看见呢', end: true }] },
      hint: { say: ['真是好孩子！它最爱往河东的竹林里钻，过了桥往北走就是。'], opts: [{ text: '好', end: true }] },
      wait: { say: ['团子找着了吗？河东竹林，过了桥往北。'], opts: [{ text: '这就去', end: true }] },
      back: { say: ['团子！你可算回来了！', '多亏了你。来，尝尝婶做的桂花糕——下回来，婶还给你留。'], opts: [{ text: '谢谢婶', set: 'cat_done', end: true }] },
      after: { say: ['团子吃饱了又在晒太阳呢。有空常来坐坐。'], opts: [{ text: '好嘞', end: true }] },
    },
  },
  {
    id: 'burger', name: '王大勺', title: '汉堡铺掌柜', ...at(SPOTS.burger), dir: 0, ai: true,
    persona: '你是青石村汉堡铺「进进出出汉堡铺」的掌柜王大勺，二十多岁。性格自来熟、爱吹牛，满脑子新奇菜式，说话快，爱夸自己的手艺。你年轻时跟着商船出过海，在“海那边”学会了做汉堡（两片面饼夹着肉和菜），梦想做出“青石第一堡”。你有点怕茶馆的周掌柜，觉得他嫌你抢了茶点生意。店里规矩：汉堡 1 金穗一个；你也收鱼塘钓来的鱼做鱼排汉堡：小鲫鱼 1 金穗，鲤鱼、草鱼 2 金穗，锦鲤 8 金穗，破草鞋不收。鱼塘就在你铺子西边。',
    look: { skin: '#eab48a', hair: '#2a2a2a', style: 'cap', robe: '#c0392b', robe2: '#f6f0e2', belt: '#f2c14e', acc: 'none' },
    entry: [{ go: 'start' }],
    nodes: {
      // say 可以是函数：每次打开对话时按玩家当前的金穗生成
      start: {
        say: (me) => [
          `欢迎光临${SHOP_NAME}！这手艺我是跟海那边的厨子学的，全村独一份。`,
          `${money(BURGER_PRICE)}一个汉堡。客官钱袋里有 ${money(me.coins || 0)}，来一个？`,
        ],
        opts: [
          { text: `🍔 来一个汉堡（${money(BURGER_PRICE)}）`, act: 'burger' },
          { text: '🐟 卖鱼给掌柜', act: 'sell_fish' },
          { text: '离开', end: true },
        ],
      },
    },
  },
  {
    id: 'story', name: '柳三更', title: '说书人', ...at(SPOTS.story), dir: 0, ai: true,
    look: { skin: '#edc39a', hair: '#1f1f1f', style: 'hat', robe: '#6b3f5f', robe2: '#efe3d0', belt: '#3a2233', acc: 'fan' },
    persona: '你是青石村村口的说书人柳三更，三十多岁，风趣幽默，说话爱用说书腔（“列位看官”“且听下回分解”），肚子里装满了奇闻轶事和民间传说。你喜欢即兴编小故事逗听众开心。',
    entry: [{ go: 'start' }],
    nodes: {
      start: { say: ['列位看官！今日说一段咱青石村的旧事——', '（他把醒木一拍）想听哪一段？'], opts: [{ text: '「青石」的来历', go: 's1' }, { text: '「河神与绣帕」', go: 's2' }, { text: '闲聊几句', ai: true }, { text: '告辞', end: true }] },
      s1: { say: ['相传百年前，一位游方匠人路过此地，见溪水清浅，便以河中青石铺路筑屋。', '后来人越聚越多，便有了这青石村。', '那匠人临走前在老槐树下埋了一坛酒，说「待到全村同庆时再开」。至今，还没人找到呢！'], opts: [{ text: '有意思', go: 'start' }] },
      s2: { say: ['话说村东那条小河，曾有个顽皮的河神，最爱捉弄洗衣的姑娘。', '一日他卷走了桂花婶年轻时的绣帕，谁知婶子追进河里，硬是把河神训了一顿！', '打那以后，河神再不敢胡闹，只在夏夜放几盏萤火赔罪。且听下回分解！'], opts: [{ text: '哈哈哈', go: 'start' }] },
    },
  },
  {
    id: 'fisher', name: '陈阿海', title: '老渔夫', ...at(SPOTS.fisher), dir: 0, ai: true,
    look: { skin: '#c98f62', hair: '#bdbdbd', style: 'short', robe: '#4f6f7f', robe2: '#d9cfb8', belt: '#2c3a40', acc: 'none' },
    persona: '你是青石村海边的老渔夫陈阿海，六十来岁，皮肤黝黑，话不多但实在，爱讲海上见闻、潮汐、天气和鱼。你最爱西边观日崖的落日。村里传说崖上住着一位守护黄昏的海仙，所以观日崖上永远是黄昏。村西南角新挖了口鱼塘，你嫌那儿的鱼“没见过世面”，但有人问起也会教：浮漂一沉、头顶冒出叹号就赶紧收竿，早了晚了鱼都跑。',
    entry: [{ go: 'start' }],
    nodes: {
      start: { say: ['海风大，别站太靠崖边。', '我在这片海上打了一辈子鱼。要说这儿最好看的，还是西边观日崖上的落日。'], opts: [{ text: '观日崖怎么走？', go: 'where' }, { text: '听说那里的太阳不会落？', go: 'legend' }, { text: '闲聊几句', ai: true }, { text: '告辞', end: true }] },
      where: { say: ['顺着海边小路往西走，崖上有几张长椅。', '找个朋友并排坐下，什么话都不用说，看着就好。', '要是嫌远，走到我身后栈桥的尽头，也能望见大海。'], opts: [{ text: '明白了', go: 'start' }] },
      legend: { say: ['嘿，你也听说了？老辈人讲，崖上住着一位守护黄昏的海仙。', '她舍不得这片晚霞，就把它留在了崖上——所以不管什么时辰去，那儿都是黄昏。', '信不信由你，反正我每回去都是。'], opts: [{ text: '真神奇', go: 'start' }] },
    },
  },
  {
    id: 'arcade', name: '机关师傅', title: '游艺坊坊主', ...at(SPOTS.arcade), dir: 0, ai: true,
    persona: '你是青石村游艺坊的坊主，大家叫你机关师傅，三十多岁。你痴迷机关术，平时有点木讷，可一聊起机关就停不下来，爱用“机括”“齿轮”打比方，什么东西都想拆开看看。你把门口游戏机里的 FC 游戏叫作“匣子里跑的小人儿”。玩法：走到机子前按「交互」，放入自己的 .nes 或 .zip 卡带文件；电脑上方向键或 WASD 移动，J 或 Z 是 B，K 或 X 是 A，回车是开始；手机上会出现虚拟手柄；离开时会自动存档。规矩：卡带得客人自己带，只能用自己有合法副本的游戏或作者允许分发的自制游戏；你绝不推荐、提供或告诉别人去哪儿下载任何游戏。',
    look: { skin: '#efc59c', hair: '#3a2a1a', style: 'bun', robe: '#7a2f2f', robe2: '#f0d9b5', belt: '#3a1a14', acc: 'none' },
    entry: [{ go: 'start' }],
    nodes: {
      start: { say: ['欢迎光临游艺坊！门口这几台「机关游戏机」是我的得意之作。', '机子里能放进 FC 游戏卡带——就是你手机或电脑里的 .nes 文件，压缩成 .zip 的也认得。'], opts: [{ text: '怎么玩？', go: 'how' }, { text: '卡带从哪来？', go: 'rom' }, { text: '告辞', end: true }] },
      how: { say: ['走到任意一台机子前按「交互」，点「选择游戏」挑一个文件就开始了。', '电脑用键盘：方向键或 WASD 走，J/Z 是 B，K/X 是 A，回车开始，Shift 选择。', '手机上会出现虚拟手柄。玩过的游戏会记在机子里，下次一点就继续，进度也会自动保存。'], opts: [{ text: '明白了', go: 'start' }] },
      rom: { say: ['卡带得你自己带来——文件只在你自己的设备上运行，不会传到别处。', '请只用你有合法副本的游戏，或作者允许自由分发的自制游戏。'], opts: [{ text: '好', go: 'start' }] },
    },
  },
  {
    id: 'kid', name: '小豆子', title: '村童', ...at(KID_PATH[0]), dir: 0, path: KID_PATH, speed: 20, ai: true,
    persona: '你是青石村的村童小豆子，七八岁，在老槐树广场一带跑来跑去。性格调皮、好奇，问题特别多，总爱问“为什么”。说话句子短、用词简单，常带“嘿嘿”“哇”。你最崇拜村口说书的柳三更，想长大了也去说书；你还想把柯基黄豆当马骑。你爱出谜语考人。大人们的复杂话题你听不懂，会岔开去说好玩的事。每次说话不超过 30 个字。',
    look: { skin: '#f0c49a', hair: '#2b1a10', style: 'twin', robe: '#d9a441', robe2: '#f6e7c1', belt: '#8a5a1e', acc: 'none' },
    entry: [{ if: ['riddle1', 'riddle2'], go: 'done' }, { if: ['riddle1'], go: 'r2' }, { go: 'start' }],
    nodes: {
      start: { say: ['嘿！我是小豆子！你能猜中我的谜语吗？'], opts: [{ text: '来吧', go: 'r1' }, { text: '下次', end: true }] },
      r1: { say: ['「麻屋子，红帐子，里面住个白胖子。」打一样吃的！'], opts: [{ text: '花生', set: 'riddle1', go: 'r1ok' }, { text: '红枣', go: 'wrong1' }, { text: '包子', go: 'wrong1' }] },
      wrong1: { say: ['嘿嘿，不对不对！再想想～'], opts: [{ text: '再猜一次', go: 'r1' }, { text: '不猜了', end: true }] },
      r1ok: { say: ['哇，猜对了！还有一个！'], opts: [{ text: '继续', go: 'r2' }, { text: '先到这儿', end: true }] },
      r2: { say: ['「千条线，万条线，掉到水里看不见。」'], opts: [{ text: '头发', go: 'wrong2' }, { text: '雨', set: 'riddle2', go: 'r2ok' }, { text: '面条', go: 'wrong2' }] },
      wrong2: { say: ['嘿嘿，不对不对！再想想～'], opts: [{ text: '再猜一次', go: 'r2' }, { text: '不猜了', end: true }] },
      r2ok: { say: ['你好厉害！以后我就跟着你混啦！'], opts: [{ text: '哈哈', end: true }] },
      done: { say: ['你去村口听柳先生说书吧，可好听了！'], opts: [{ text: '好', end: true }] },
    },
  },
  {
    id: 'dog', name: '黄豆', title: '柯基', kind: 'dog', x: 30 * TILE, y: 21 * TILE, dir: 1, ai: true,
    persona: '你是青石村全村一起养的柯基，名叫黄豆。你是一只狗，绝对不会说人话：只能用“汪”“呜”“嗷”之类的狗叫，加上括号里的动作描写来回应，例如“汪！（扭着圆屁股绕你转了一圈）”。性格贪吃、热情，见谁都开心。你没有尾巴，开心了只好扭屁股；听到“肉干”就立刻端端正正坐好；有点怕桂花婶家的猫团子。每次回应不超过 20 个字。',
    entry: [{ go: 'start' }],
    nodes: {
      start: { say: ['（一只圆滚滚的柯基颠颠地跑过来。它没有尾巴，开心的时候只好扭屁股。）', '它叫黄豆，是全村一起养的狗，整天在广场上跑来跑去。'], opts: [{ text: '摸摸它', go: 'pet', fx: 'bark' }, { text: '扔个小肉干', go: 'fetch', fx: 'bark' }, { text: '离开', end: true }] },
      pet: { say: ['汪！汪！（黄豆一骨碌翻过身，露出了肚皮）'], opts: [{ text: '揉揉肚子', go: 'belly' }, { text: '离开', end: true }] },
      belly: { say: ['（黄豆眯着眼睛，短腿在空中乱蹬，看起来幸福极了）'], opts: [{ text: '……', end: true }] },
      fetch: { say: ['（小肉干还在半空，黄豆就蹦起来一口接住，吧唧吧唧几下就没了。）', '汪！汪！（它端端正正坐好，眼巴巴地看着你的手，圆屁股扭个不停。）'], opts: [{ text: '没有啦，下次再给你', end: true }] },
    },
  },
  {
    id: 'cat', name: '团子', title: '橘猫', kind: 'cat', x: 0, y: 0, dir: 0, ai: true,
    persona: '你是桂花婶家的胖橘猫，名叫团子。你是一只猫，绝对不会说人话：只能用“喵”“呼噜”之类的声音，加上括号里的动作描写来回应，例如“喵。（瞥了你一眼，又闭上眼睛）”。性格傲娇、慵懒，经常爱搭不理，偶尔心情好才蹭蹭人。你最爱在河东竹林里睡觉，看不起那只扭屁股的柯基黄豆。每次回应不超过 20 个字。',
    // 位置随剧情变化（客户端按玩家自己的标记计算）
    posFor(flags) {
      const [x, y] = flags.cat_found ? SPOTS.catHome : SPOTS.catBamboo;
      return { x: x * TILE + 8, y: (y + 1) * TILE - 3 };
    },
    entry: [{ if: ['cat_quest'], not: ['cat_found'], go: 'found' }, { go: 'meow' }],
    nodes: {
      meow: { say: ['喵～（一只胖橘猫懒洋洋地看了你一眼）'], opts: [{ text: '摸摸它', go: 'pet' }, { text: '离开', end: true }] },
      pet: { say: ['（团子舒服地眯起眼睛，打了个呼噜）'], opts: [{ text: '……', end: true }] },
      found: { say: ['喵？（是桂花婶说的团子！它正趴在竹叶堆里打盹）', '（你把团子抱了起来，它好像并不介意）'], opts: [{ text: '带它回家', set: 'cat_found', end: true }] },
    },
  },
];

export const npcById = Object.fromEntries(NPCS.map((n) => [n.id, n]));

// 柯基黄豆：在广场南边来回跑。按服务器时间分段，每段跑向左/右半边的一个随机点，
// 所有客户端算出的位置一致。
const DOG_SEG = 4300, DOG_SPEED = 62;
const DOG_AREA = { x0: 24.5 * TILE, x1: 35.5 * TILE, y0: 19.5 * TILE, y1: 23 * TILE };
function dogTarget(k) {
  const r = mulberry((k * 2654435761) >>> 0);
  const half = (DOG_AREA.x1 - DOG_AREA.x0) / 2;
  const left = k % 2 === 0;                         // 一段往左、一段往右：来回跑
  const x = DOG_AREA.x0 + (left ? 0 : half) + r() * half;
  const y = DOG_AREA.y0 + r() * (DOG_AREA.y1 - DOG_AREA.y0);
  return { x, y, sit: r() < 0.3 };
}
export function dogPos(t) {
  const k = Math.floor(t / DOG_SEG);
  const a = dogTarget(k - 1), b = dogTarget(k);
  const e = (t - k * DOG_SEG) / 1000;
  const dx = b.x - a.x, dy = b.y - a.y;
  const dur = Math.hypot(dx, dy) / DOG_SPEED;
  const dir = dx < 0 ? 1 : 2;
  if (e < dur) { const q = e / dur; return { x: a.x + dx * q, y: a.y + dy * q, dir, moving: true }; }
  return { x: b.x, y: b.y, dir, moving: false, sit: b.sit && e > dur + 0.4 };
}

// 小豆子沿路线巡逻：所有客户端按服务器时间算出一致位置
export function kidPos(npc, t) {
  const pts = npc.path.map(([x, y]) => ({ x: x * TILE + 8, y: (y + 1) * TILE - 3 }));
  const segs = pts.map((p, i) => { const q = pts[(i + 1) % pts.length]; return { p, q, len: Math.hypot(q.x - p.x, q.y - p.y) }; });
  const total = segs.reduce((s, g) => s + g.len, 0);
  // 走一圈后停 6 秒
  const pause = 6, cycle = total / npc.speed + pause * segs.length;
  let tt = (t / 1000) % cycle;
  for (const g of segs) {
    const d = g.len / npc.speed;
    if (tt < pause) return { x: g.p.x, y: g.p.y, dir: 0, moving: false };
    tt -= pause;
    if (tt < d) {
      const k = tt / d, dx = g.q.x - g.p.x, dy = g.q.y - g.p.y;
      const dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : (dy < 0 ? 3 : 0);
      return { x: g.p.x + dx * k, y: g.p.y + dy * k, dir, moving: true };
    }
    tt -= d;
  }
  return { x: pts[0].x, y: pts[0].y, dir: 0, moving: false };
}
