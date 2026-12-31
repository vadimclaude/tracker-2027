// Cloud connection is optional. The server keeps the database credential.
window.TrackerCloud = (() => {
  let key = localStorage.getItem('tracker-cloud-key') || '';
  let queue = JSON.parse(localStorage.getItem('tracker-outbox') || '[]'), running = false;
  const images = new Map();
  // In the iPhone app the page is not served by Vercel, so the API needs the full address.
  const API = /^https?:$/.test(location.protocol) ? './api/' : 'https://tracker-2027-eight.vercel.app/api/';
  async function request(path, body, candidate = key) {
    const r = await fetch(API + path, {
      method:body === undefined ? 'GET' : 'POST',
      headers:{'X-Tracker-Key':candidate, ...(body === undefined ? {} : {'Content-Type':'application/json'})},
      ...(body === undefined ? {} : {body:JSON.stringify(body)})
    });
    if (!r.ok) throw Error('Хмара недоступна або ключ неправильний.');
    return r.headers.get('content-type')?.includes('application/json') ? r.json() : r.blob();
  }
  async function drain() {
    if (running || !key) return;
    running = true;
    try {
      while (queue.length) {
        await request('docs', queue[0]);
        queue.shift(); localStorage.setItem('tracker-outbox', JSON.stringify(queue));
      }
      window.dispatchEvent(new Event('cloud-saved'));
    } catch { window.dispatchEvent(new Event('cloud-failed')); }
    finally { running = false; }
  }
  function enqueue(id, patch, replace = false) {
    if (!key) return;
    queue.push({id,patch,replace});
    localStorage.setItem('tracker-outbox', JSON.stringify(queue));
    drain();
  }
  setInterval(() => { if (queue.length) drain(); }, 15000);
  if (queue.length) drain();
  return {
    get connected(){ return !!key; },
    get pending(){ return queue.length > 0 || running; },
    async connect(candidate){
      const docs = await request('docs', undefined, candidate);
      key = candidate; localStorage.setItem('tracker-cloud-key', key); return docs;
    },
    async docs(){ return request('docs'); },
    enqueue,
    disconnect(){ key = ''; localStorage.removeItem('tracker-cloud-key'); },
    async upload(id, data){ await request('photo', {id,data}); images.set(id,data); },
    image(id){ return images.get(id) || ''; },
    async loadImage(id){
      if (images.has(id)) return;
      const blob = await request('photo?id=' + encodeURIComponent(id));
      const data = await new Promise((resolve,reject) => {
        const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(blob);
      });
      images.set(id,data);
    }
  };
})();
