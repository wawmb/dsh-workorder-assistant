import http from 'node:http';
import https from 'node:https';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, inflateSync, brotliDecompressSync } from 'node:zlib';

const DEFAULT_BASE_URL = 'https://192.168.96.248';
const HERE = dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = join(HERE, 'config.ini');
const CANDIDATE_LIMIT = 500;

function md5(value) {
  return createHash('md5').update(value, 'utf8').digest('hex');
}

function readIni(filePath) {
  try {
    const text = readFileSync(filePath, 'utf8');
    const values = {};
    let section = '';
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('#') || line.startsWith(';')) continue;
      const sec = line.match(/^\[(.+)\]$/);
      if (sec) {
        section = sec[1].trim();
        continue;
      }
      const kv = line.match(/^([^=:]+)[=:](.*)$/);
      if (kv) values[`${section}.${kv[1].trim()}`] = kv[2].trim();
    }
    return {
      account: values['login.account'] || '',
      password: values['login.password'] || '',
      base_url: values['server.base_url'] || '',
    };
  } catch {
    return {};
  }
}

function writeIni(filePath, values) {
  const lines = [
    '[login]',
    `account = ${values.account ?? ''}`,
    `password = ${values.password ?? ''}`,
    '',
    '[server]',
    `base_url = ${values.base_url ?? DEFAULT_BASE_URL}`,
    '',
  ];
  writeFileSync(filePath, lines.join('\n'), 'utf8');
}

/** Minimal cookie-aware HTTP client; accepts self-signed certificates like the original tool. */
function createClient(baseUrl, signal) {
  const base = String(baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const cookies = new Map();

  function send(url, method, headers, body, redirects, timeoutMs) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new Error('操作已取消'));
        return;
      }
      const lib = url.protocol === 'https:' ? https : http;
      const h = {
        'User-Agent': 'Mozilla/5.0',
        'X-Requested-With': 'XMLHttpRequest',
        ...headers,
      };
      if (cookies.size) {
        h.Cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
      }
      if (body !== undefined) {
        h['Content-Length'] = Buffer.byteLength(body);
        h['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
      }
      const req = lib.request(url, {
        method,
        headers: h,
        rejectUnauthorized: false,
        timeout: timeoutMs,
      }, (res) => {
        for (const raw of res.headers['set-cookie'] ?? []) {
          const pair = String(raw).split(';')[0];
          const idx = pair.indexOf('=');
          if (idx > 0) cookies.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim());
        }
        const status = res.statusCode ?? 0;
        if ([301, 302, 303, 307, 308].includes(status) && res.headers.location && redirects < 5) {
          res.resume();
          send(
            new URL(res.headers.location, url),
            status === 303 ? 'GET' : method,
            headers,
            status === 303 ? undefined : body,
            redirects + 1,
            timeoutMs,
          ).then(resolve, reject);
          return;
        }
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          let buf = Buffer.concat(chunks);
          try {
            const enc = res.headers['content-encoding'];
            if (enc === 'gzip') buf = gunzipSync(buf);
            else if (enc === 'deflate') buf = inflateSync(buf);
            else if (enc === 'br') buf = brotliDecompressSync(buf);
          } catch {
            // Keep the original bytes when decompression fails.
          }
          resolve({ status, text: buf.toString('utf8') });
        });
        res.on('error', reject);
      });
      const abort = () => req.destroy(new Error('操作已取消'));
      if (signal) signal.addEventListener('abort', abort, { once: true });
      req.setTimeout(timeoutMs, () => req.destroy(new Error('请求超时')));
      req.on('error', reject);
      if (body !== undefined) req.write(body);
      req.end();
    });
  }

  function buildUrl(route, params) {
    const url = new URL(`${base}/${String(route).replace(/^\/+/, '')}`);
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
      }
    }
    return url;
  }

  return {
    get(route, params = {}) {
      return send(buildUrl(route, params), 'GET', {}, undefined, 0, 15000);
    },
    post(route, form = {}) {
      const body = new URLSearchParams(
        Object.entries(form)
          .filter(([, value]) => value !== undefined && value !== null)
          .map(([key, value]) => [key, String(value)]),
      ).toString();
      return send(buildUrl(route), 'POST', {}, body, 0, 15000);
    },
  };
}

function safeJson(text) {
  try {
    let data = JSON.parse(text);
    if (typeof data === 'string') data = JSON.parse(data);
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

async function loginProd(client, account, password) {
  await client.get('/Index/Login/index');
  const res = await client.post('/index/login/check_login', {
    account,
    password: md5(password),
    SerialNum: '',
    MacInfo: '',
  });
  return safeJson(res.text).success === true;
}

async function loginAte(client, account, password) {
  await client.get('/ate/index/index');
  const res = await client.post('/ate/login/check_login.html', {
    account,
    password: md5(password),
  });
  return safeJson(res.text).success === true;
}

async function queryWorkorder(client, chuanpiaohao) {
  const res = await client.get('/index/workorder/get_data', {
    page: 1,
    limit: 10,
    query: 1,
    chuanpiaohao,
    gongdantype: '',
    status: '',
    cpxh: '',
    khdm: '',
    chengpinliaohao: '',
    check_man: '',
    kaidan_start_time: '',
    kaidan_end_time: '',
    kaigong_start_time: '',
    kaigong_end_time: '',
    wangong_start_time: '',
    wangong_end_time: '',
    ruanjianyaoqiu: '',
    xianti: '',
    is_beyond_check: '',
    unit: '',
    process_num: '',
    dev_software: '',
    is_fauto: '',
  });
  const data = safeJson(res.text);
  return Array.isArray(data.data) ? data.data : [];
}

async function ateSelProduct(client, chuanpiaohao) {
  const res = await client.get(`/ate/woimport/selProduct/chuanph/${encodeURIComponent(chuanpiaohao)}`);
  return safeJson(res.text);
}

async function ateGetFproductOptions(client) {
  const res = await client.get('/ate/Woimport/index');
  let text = res.text;
  if (text.startsWith('"')) {
    try {
      text = JSON.parse(text);
    } catch {
      // Keep response as-is.
    }
  }
  const options = [];
  const pattern = /<option value="(\d+)">([\s\S]*?)<\/option>/g;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    options.push({ id: match[1], label: match[2].trim() });
  }
  return options;
}

async function ateCheckChuanph(client, chuanpiaohao) {
  const res = await client.post('/ate/woimport/check_chuanph', { chuanpiaohao });
  return safeJson(res.text);
}

async function ateImport(client, chuanpiaohao, fproduct) {
  const res = await client.post('/ate/woimport/import', {
    chuanpiaohao,
    fproduct,
    flag: '0',
    node: '1',
  });
  return safeJson(res.text);
}

const TYPE_MAP = {
  1: '正常工单',
  2: '整改工单',
  5: '中试工单',
  4: '翻新工单',
  6: '样试工单',
  7: 'CTO工单',
  8: '加工工单',
};
const STATUS_MAP = {
  0: '品管审核中',
  1: '工艺审核中',
  2: '进行中',
  3: '审核不通过',
  5: '已完成',
};

function displayWorkorder(order) {
  const fields = [
    ['传票号', 'chuanpiaohao'],
    ['产品型号', 'chanpinxinghao'],
    ['产品类别', 'chanpinleibie'],
    ['成品料号', 'chengpinliaohao'],
    ['客户代码', 'kehudaima'],
    ['工单类型', 'gongdantype'],
    ['工单状态', 'status'],
    ['投产总数', 'touchannum'],
    ['线体', 'xianti'],
    ['投产单位', 'unit'],
    ['审核员', 'check_man'],
    ['是否导入自动化', 'is_fauto'],
  ];
  const out = {};
  for (const [label, key] of fields) {
    let val = order[key] ?? '';
    if (key === 'gongdantype' && val !== '') val = TYPE_MAP[val] ?? String(val);
    if (key === 'status' && val !== '') val = STATUS_MAP[val] ?? String(val);
    out[label] = val;
  }
  return out;
}

function extractMatchKeywords(chanpinxinghao) {
  if (!chanpinxinghao) return [];
  return String(chanpinxinghao)
    .split('-')
    .map((part) => part.trim())
    .filter((part) => /^(HPC|SPC)/i.test(part));
}

function filterOptions(options, matchText, nr01Only = false) {
  const keywords = String(matchText || '').trim().split(/\s+/).filter(Boolean);
  return options.filter(({ label }) => {
    if (nr01Only && !label.trim().toUpperCase().startsWith('NR01')) return false;
    if (keywords.length === 0) return true;
    const upper = label.toUpperCase();
    return keywords.some((kw) => upper.includes(kw.toUpperCase()));
  });
}

export const inject = ['tools'];

export function apply(ctx, config = {}) {
  const configPath = config.configPath || CONFIG_PATH;
  const store = { byChuanpiaohao: new Map(), latest: null, querySeq: 0, logs: [] };

  function loadLogin(overrides = {}) {
    const ini = readIni(configPath);
    return {
      account: overrides.account || ini.account || '',
      password: overrides.password || ini.password || '',
      baseUrl: overrides.base_url || ini.base_url || config.base_url || DEFAULT_BASE_URL,
    };
  }

  function saveLogin(fields = {}) {
    let account = fields.account || '';
    let password = fields.password || '';
    let baseUrl = fields.base_url || '';
    if (account || password || baseUrl) {
      const current = readIni(configPath);
      writeIni(configPath, {
        account: account || current.account || '',
        password: password || current.password || '',
        base_url: baseUrl || current.base_url || DEFAULT_BASE_URL,
      });
    }
    const login = loadLogin();
    return {
      ok: true,
      configured: Boolean(login.account && login.password),
      account: login.account,
      base_url: login.baseUrl,
    };
  }

  function viewState() {
    return {
      latest: store.latest,
      querySeq: store.querySeq,
      items: [...store.byChuanpiaohao.values()].map((s) => ({
        chuanpiaohao: s.chuanpiaohao,
        workorder: s.workorder,
        keywords: s.keywords,
        match_text: s.matchText,
        nr01_only: s.nr01Only,
        auto_matched_id: s.autoMatchedId,
        total_options: s.totalOptions,
        candidate_count: s.candidates.length,
        candidates: s.candidates.slice(0, CANDIDATE_LIMIT),
        truncated: s.candidates.length > CANDIDATE_LIMIT,
        updatedAt: s.updatedAt,
      })),
      logs: store.logs.slice(-30),
    };
  }

  async function runQuery(chuanpiaohao, matchText, overrides = {}, signal) {
    const cp = String(chuanpiaohao || '').trim();
    if (!cp) throw new Error('传票号为空');
    const login = loadLogin(overrides);
    if (!login.account || !login.password) {
      throw new Error('尚未配置登录账号密码，请先在插件「登录设置」中填写并保存。');
    }
    const prod = createClient(login.baseUrl, signal);
    if (!(await loginProd(prod, login.account, login.password))) {
      throw new Error('登录生产管理系统失败，请检查账号密码和服务器地址。');
    }
    const orders = await queryWorkorder(prod, cp);
    if (orders.length === 0) throw new Error(`未找到传票号 ${cp} 对应的整机工单。`);
    const order = orders[0];
    const keywords = extractMatchKeywords(order.chanpinxinghao);
    const effectiveMatch = String(matchText || '').trim()
      || keywords.join(' ')
      || String(order.chengpinliaohao || '').trim();

    const ate = createClient(login.baseUrl, signal);
    if (!(await loginAte(ate, login.account, login.password))) {
      throw new Error('登录ATE系统失败，请检查账号密码和服务器地址。');
    }
    const sel = await ateSelProduct(ate, cp);
    const autoMatchedId = sel.success ? String(sel.msg) : null;
    const options = await ateGetFproductOptions(ate);
    const candidates = filterOptions(options, effectiveMatch, false);
    const state = {
      chuanpiaohao: cp,
      login,
      workorder: displayWorkorder(order),
      keywords,
      matchText: effectiveMatch,
      nr01Only: false,
      autoMatchedId,
      totalOptions: options.length,
      allOptions: options,
      candidates,
      ate,
      updatedAt: new Date().toISOString(),
    };
    store.byChuanpiaohao.delete(cp);
    store.byChuanpiaohao.set(cp, state);
    store.latest = cp;
    store.querySeq += 1;
    return state;
  }

  function runRemove(chuanpiaohao) {
    const cp = String(chuanpiaohao || '').trim();
    if (!cp) throw new Error('请指定要删除的传票号。');
    const removed = store.byChuanpiaohao.delete(cp);
    if (store.latest === cp) {
      const remaining = [...store.byChuanpiaohao.keys()];
      store.latest = remaining.length ? remaining[remaining.length - 1] : null;
    }
    return removed;
  }

  function runSearch(chuanpiaohao, matchText, nr01Only = false) {
    const cp = String(chuanpiaohao || '').trim() || store.latest;
    const state = cp ? store.byChuanpiaohao.get(cp) : undefined;
    if (!state) throw new Error('请先查询传票号。');
    const text = String(matchText || '').trim();
    state.matchText = text;
    state.nr01Only = nr01Only === true;
    state.candidates = filterOptions(state.allOptions, text, state.nr01Only);
    state.updatedAt = new Date().toISOString();
    return state;
  }

  async function runImport(chuanpiaohao, fproduct, signal) {
    const cp = String(chuanpiaohao || '').trim();
    const id = String(fproduct || '').trim();
    const state = cp ? store.byChuanpiaohao.get(cp) : undefined;
    if (!state) throw new Error('请先查询该传票号。');
    if (!id) throw new Error('请选择一个产测属性。');
    const chosen = state.candidates.find((item) => item.id === id);
    if (!chosen) throw new Error(`产测属性 ${id} 不在当前候选列表中，请重新选择。`);

    const attempt = async (client) => {
      const check = await ateCheckChuanph(client, cp);
      const result = await ateImport(client, cp, id);
      return { check_msg: check.msg ?? '', result };
    };
    let outcome;
    try {
      outcome = await attempt(state.ate);
    } catch {
      const ate = createClient(state.login.baseUrl, signal);
      if (!(await loginAte(ate, state.login.account, state.login.password))) {
        throw new Error('重新登录ATE系统失败，无法导入。');
      }
      state.ate = ate;
      outcome = await attempt(ate);
    }
    const ok = outcome.result.success === true;
    const message = outcome.result.msg ?? '';
    store.logs.push({
      time: new Date().toLocaleString('zh-CN', { hour12: false }),
      chuanpiaohao: cp,
      fproduct: id,
      label: chosen.label,
      ok,
      message,
      check_msg: outcome.check_msg,
    });
    return { ok, chuanpiaohao: cp, fproduct: id, label: chosen.label, check_msg: outcome.check_msg, message };
  }

  function respond(res, status, payload) {
    res.statusCode = status;
    res.end(JSON.stringify(payload));
  }

  // The interactive left-sidebar panel talks to this one Host route.
  ctx.inject(['webServer'], (webCtx) => webCtx.effect(() => webCtx.webServer.register({
    kind: 'exact',
    path: '/plugins/dsh-workorder-assistant/api',
    handler: async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      try {
        if (req.method === 'GET') {
          respond(res, 200, { ok: true, config: saveLogin({}), ...viewState() });
          return;
        }
        if (req.method !== 'POST') {
          respond(res, 405, { ok: false, error: '只支持 GET 与 POST' });
          return;
        }
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 65536) {
            respond(res, 413, { ok: false, error: '请求内容过大' });
            return;
          }
          chunks.push(chunk);
        }
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          respond(res, 400, { ok: false, error: '请求格式无效' });
          return;
        }
        if (body.action === 'saveConfig') {
          respond(res, 200, { ok: true, config: saveLogin(body) });
        } else if (body.action === 'query') {
          await runQuery(body.chuanpiaohao, body.match_text);
          respond(res, 200, { ok: true, ...viewState() });
        } else if (body.action === 'search') {
          runSearch(body.chuanpiaohao, body.match_text, body.nr01_only);
          respond(res, 200, { ok: true, ...viewState() });
        } else if (body.action === 'remove') {
          const removed = runRemove(body.chuanpiaohao);
          respond(res, 200, { ok: true, removed, ...viewState() });
        } else if (body.action === 'import') {
          const result = await runImport(body.chuanpiaohao, body.fproduct);
          respond(res, 200, { ok: result.ok, result, ...viewState() });
        } else {
          respond(res, 400, { ok: false, error: `未知操作: ${body.action}` });
        }
      } catch (error) {
        respond(res, 200, { ok: false, error: error.message || String(error), ...viewState() });
      }
    },
  })));

  // Chat-side tool: extract the voucher number from an image and trigger a query only.
  // Importing is intentionally not offered here; it happens in the plugin UI.
  ctx.tools.register({
    name: 'workorder_query',
    description: '从用户提供的图片中读取传票号并查询整机工单与ATE产测属性候选；只查询、不导入。图片中有多行传票号时，必须读取全部传票号并通过 chuanpiaohao_list 一次性传入（也可多次调用本工具），每条结果都会同步显示在左侧栏「工单助手」中供切换查看；完整信息、重新匹配和导入操作都由用户在「工单助手」中完成。不要让用户输入传票号，也不要尝试自行导入。',
    parameters: {
      type: 'object',
      properties: {
        chuanpiaohao: { type: 'string', description: '从用户图片中识别出的单个传票号；与 chuanpiaohao_list 二选一必填。' },
        chuanpiaohao_list: { type: 'array', items: { type: 'string' }, description: '图片中多行传票号组成的列表，传多个时使用本参数，会自动去重并逐条查询。' },
        match_text: { type: 'string', description: '可选，自定义ATE产测属性匹配关键词；留空时自动从产品型号提取 HPC/SPC 段，或回退到成品料号。' },
      },
      required: [],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args, exec) {
      const list = [...(Array.isArray(args.chuanpiaohao_list) ? args.chuanpiaohao_list : []), ...(args.chuanpiaohao ? [args.chuanpiaohao] : [])]
        .map((cp) => String(cp || '').trim())
        .filter(Boolean);
      const unique = [...new Set(list)];
      if (unique.length === 0) {
        return JSON.stringify({ ok: false, error: '未识别到传票号，请从图片中读取后传入 chuanpiaohao 或 chuanpiaohao_list。' });
      }
      try {
        const results = [];
        for (let i = 0; i < unique.length; i += 3) {
          const batch = unique.slice(i, i + 3);
          const settled = await Promise.all(batch.map(async (cp) => {
            try {
              const state = await runQuery(cp, args.match_text, {}, exec.signal);
              return {
                ok: true,
                chuanpiaohao: state.chuanpiaohao,
                产品型号: state.workorder['产品型号'],
                工单类型: state.workorder['工单类型'],
                工单状态: state.workorder['工单状态'],
                candidate_count: state.candidates.length,
              };
            } catch (error) {
              return { ok: false, chuanpiaohao: cp, error: error.message || String(error) };
            }
          }));
          results.push(...settled);
        }
        return JSON.stringify({
          ok: results.some((item) => item.ok),
          queried: unique.length,
          results,
          ui: '左侧栏「工单助手」',
          note: '完整工单信息、全部候选产测属性和导入操作请在左侧栏「工单助手」中查看与操作；对话不执行导入。',
        }, null, 2);
      } catch (error) {
        return JSON.stringify({ ok: false, error: error.message || String(error) });
      }
    },
  });
}
