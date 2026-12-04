// WebSocket 连接与断线重连
export function createNet(onMessage, onStatus) {
  let ws, retry = 0, closedForGood = false;
  const queue = [];

  function connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}/ws`);
    ws.onopen = () => { retry = 0; onStatus('online'); while (queue.length) ws.send(queue.shift()); };
    ws.onmessage = (e) => { try { onMessage(JSON.parse(e.data)); } catch (err) { console.error(err); } };
    ws.onclose = (e) => {
      if (closedForGood) return;
      if (e.code === 4001 || e.code === 4002) { closedForGood = true; onStatus(e.code === 4002 ? 'replaced' : 'kicked'); return; }
      onStatus('offline');
      // 握手被拒（401）时浏览器给 1006；连续失败多次后检查会话是否还有效
      retry++;
      if (retry >= 3) {
        fetch('/', { redirect: 'manual' }).then((r) => {
          if (r.type === 'opaqueredirect' || r.status >= 300) { closedForGood = true; location.href = '/denied?r=noinvite'; }
        }).catch(() => {});
      }
      setTimeout(connect, Math.min(10000, 500 * 2 ** retry));
    };
  }
  connect();

  return {
    send(msg) {
      const s = JSON.stringify(msg);
      if (ws.readyState === 1) ws.send(s);
      else if (msg.t !== 'move' && queue.length < 20) queue.push(s);
    },
  };
}
