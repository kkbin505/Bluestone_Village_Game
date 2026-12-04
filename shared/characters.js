// 6 个原创可选角色（外观参数由 sprites.js 绘制）
export const CHARACTERS = [
  {
    id: 'jianke', title: '剑客', desc: '青衫一袭，长剑在背，行走江湖只为看遍山河。',
    look: { skin: '#f1c9a0', hair: '#1d1410', style: 'bun', robe: '#3f6f8a', robe2: '#e6eef2', belt: '#1f2d38', acc: 'sword' },
  },
  {
    id: 'yinv', title: '医女', desc: '自幼随师父采药，腰间香囊里总有几味草药。',
    look: { skin: '#f5d2b0', hair: '#2a1a12', style: 'long', robe: '#7fae8c', robe2: '#f4efe2', belt: '#4b6b54', acc: 'pin' },
  },
  {
    id: 'shusheng', title: '书生', desc: '满腹诗书，手不离扇，最爱在茶馆里高谈阔论。',
    look: { skin: '#f3cfa8', hair: '#1b1b1b', style: 'cap', robe: '#e6dfcc', robe2: '#6b8aa6', belt: '#4a5a6a', acc: 'fan' },
  },
  {
    id: 'xianv', title: '侠女', desc: '红衣马尾，性子爽利，路见不平一声吼。',
    look: { skin: '#f2c8a2', hair: '#22160f', style: 'ponytail', robe: '#b8433f', robe2: '#f3d9c4', belt: '#3b2a24', acc: 'sword' },
  },
  {
    id: 'daoshi', title: '道士', desc: '云游四方的小道长，葫芦里装的不是药，是桂花酿。',
    look: { skin: '#efc59c', hair: '#2a2a2a', style: 'hat', robe: '#5a5f78', robe2: '#f0f0f0', belt: '#2c2f3e', acc: 'gourd' },
  },
  {
    id: 'shaonian', title: '少年', desc: '村里长大的机灵少年，哪条小路通哪儿都门儿清。',
    look: { skin: '#e9b98c', hair: '#2b1a10', style: 'short', robe: '#c08a3e', robe2: '#f0e0b8', belt: '#5b3d1e', acc: 'none' },
  },
];

export const charById = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));
