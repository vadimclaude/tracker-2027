export const config = { api: { bodyParser: { sizeLimit: '5mb' } } };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  // The iPhone app (Capacitor) loads its page from capacitor://localhost and calls this API from there.
  const origin = req.headers.origin;
  if (origin === 'capacitor://localhost' || origin === 'ionic://localhost') {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'X-Tracker-Key, Content-Type');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  const { SUPABASE_URL, SUPABASE_SERVICE_KEY, TRACKER_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY || !TRACKER_KEY) return res.status(503).json({error:'Хмару ще не налаштовано'});
  if (req.headers['x-tracker-key'] !== TRACKER_KEY) return res.status(401).json({error:'Неправильний ключ'});
  const base = SUPABASE_URL.replace(/\/$/, '');
  const headers = {apikey:SUPABASE_SERVICE_KEY, Authorization:'Bearer ' + SUPABASE_SERVICE_KEY, 'Content-Type':'application/json'};
  const call = async (path, options={}) => {
    const r = await fetch(base + path, {...options, headers:{...headers,...options.headers}});
    if (!r.ok) throw Error('Storage request failed');
    return r;
  };
  const validId = id => typeof id === 'string' && /^(cover|settings|m-202[67]-(0[1-9]|1[0-2]))$/.test(id);
  const validPhoto = id => typeof id === 'string' && /^[a-zA-Z0-9-]{8,80}$/.test(id);
  try {
    const route = req.query.route;
    if (route === 'docs' && req.method === 'GET') {
      const r = await call('/rest/v1/docs?select=id,data,updated_at');
      return res.status(200).json(await r.json());
    }
    if (route === 'docs' && req.method === 'POST') {
      const {id, patch, replace} = req.body || {};
      if (!validId(id) || !patch || typeof patch !== 'object' || Array.isArray(patch)) return res.status(400).json({error:'Неправильний документ'});
      if (replace === true) await call('/rest/v1/docs?on_conflict=id', {method:'POST', headers:{Prefer:'resolution=merge-duplicates'}, body:JSON.stringify({id,data:patch,updated_at:new Date().toISOString()})});
      else await call('/rest/v1/rpc/patch_doc', {method:'POST', body:JSON.stringify({doc_id:id, doc_patch:patch})});
      return res.status(200).json({ok:true});
    }
    if (route === 'steps' && req.method === 'POST') {
      const {date, steps} = req.body || {};
      if (typeof date !== 'string' || !/^202[67]-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/.test(date) || !Number.isFinite(steps) || steps < 0 || !Number.isInteger(steps)) return res.status(400).json({error:'Неправильні дані'});
      const [year, month, day] = date.split('-');
      if (date.slice(0,7) < '2026-12' || new Date(Date.UTC(+year,+month-1,+day)).toISOString().slice(0,10) !== date) return res.status(400).json({error:'Дата поза межами блокнота'});
      await call('/rest/v1/rpc/patch_doc', {method:'POST', body:JSON.stringify({doc_id:'m-' + date.slice(0,7),doc_patch:{days:{[String(+day)]:{steps}}}})});
      return res.status(200).json({ok:true});
    }
    if (route === 'photo' && req.method === 'POST') {
      const {id, data} = req.body || {};
      if (!validPhoto(id) || typeof data !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(data)) return res.status(400).json({error:'Неправильне фото'});
      const mime = data.slice(5,data.indexOf(';'));
      const bytes = Buffer.from(data.slice(data.indexOf(',')+1),'base64');
      await call('/storage/v1/object/tracker-photos/' + id, {method:'POST', headers:{'Content-Type':mime}, body:bytes});
      return res.status(200).json({ok:true});
    }
    if (route === 'photo' && req.method === 'GET') {
      const id = req.query.id;
      if (!validPhoto(id)) return res.status(400).json({error:'Неправильне фото'});
      const r = await call('/storage/v1/object/authenticated/tracker-photos/' + id);
      res.setHeader('Content-Type', r.headers.get('content-type') || 'image/jpeg');
      return res.status(200).send(Buffer.from(await r.arrayBuffer()));
    }
    return res.status(405).json({error:'Дія недоступна'});
  } catch { return res.status(502).json({error:'Не вдалося звернутися до бази'}); }
}
