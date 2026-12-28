window.__ModuleLoader__.load({
  id: 'dsh-workorder-assistant',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const ROUTE = 'plugins/dsh-workorder-assistant/api';
    const PANEL_ID = 'workorder-assistant';
    const PANEL_TITLE = '工单助手';
    const DEFAULT_BASE_URL = 'https://192.168.96.248';
    const FIELDS = [
      '传票号', '产品型号', '产品类别', '成品料号', '客户代码', '工单类型',
      '工单状态', '投产总数', '线体', '投产单位', '审核员', '是否导入自动化',
    ];

    function apiUrl() {
      try {
        const url = new URL(ROUTE, document.baseURI);
        return `${url.pathname}${url.search}`;
      } catch {
        return `/${ROUTE}`;
      }
    }

    const card = {
      border: '1px solid var(--dsw-alias-border-l1, #cfd8dc)',
      borderRadius: 10,
      background: 'var(--dsw-alias-bg-layer-1, transparent)',
      padding: '20px 22px',
      margin: '0 auto 18px',
      width: 'min(960px, 100%)',
      boxSizing: 'border-box',
    };
    const title = {
      margin: '0 0 10px',
      fontSize: 14,
      fontWeight: 600,
      color: 'var(--dsw-alias-label-primary, #263238)',
    };
    const sectionTitle = {
      margin: '0 0 8px',
      fontSize: 13,
      fontWeight: 600,
      color: 'var(--dsw-alias-label-primary, #263238)',
    };
    const hint = {
      margin: '0 0 12px',
      fontSize: 12,
      color: 'var(--dsw-alias-label-secondary, #607d8b)',
      lineHeight: 1.5,
    };
    const label = {
      display: 'block',
      fontSize: 12,
      color: 'var(--dsw-alias-label-secondary, #607d8b)',
      marginBottom: 5,
    };
    const input = {
      width: '100%',
      boxSizing: 'border-box',
      padding: '7px 10px',
      fontSize: 13,
      borderRadius: 7,
      border: '1px solid var(--dsw-alias-border-l2, #cfd8dc)',
      background: 'var(--dsw-alias-bg-base, transparent)',
      color: 'var(--dsw-alias-label-primary, #263238)',
      outline: 'none',
    };
    const button = {
      padding: '7px 14px',
      fontSize: 13,
      fontWeight: 600,
      borderRadius: 7,
      border: '1px solid var(--dsw-alias-border-l2, #cfd8dc)',
      background: 'var(--dsw-alias-bg-layer-2, transparent)',
      color: 'var(--dsw-alias-brand-primary, #1976d2)',
      whiteSpace: 'nowrap',
      cursor: 'pointer',
    };
    const buttonMuted = {
      ...button,
      color: 'var(--dsw-alias-label-primary, #263238)',
      fontWeight: 400,
    };
    const buttonDanger = {
      ...button,
      color: 'var(--dsw-alias-state-error-primary, #e53935)',
    };
    const row = { display: 'flex', gap: 8, alignItems: 'center' };
    const field = { marginBottom: 12 };
    const mono = { fontFamily: 'Consolas, "Microsoft YaHei", monospace', fontSize: 12 };

    function WorkorderPanel() {
      const [data, setData] = React.useState({ items: [], logs: [], latest: null, querySeq: 0 });
      const [config, setConfig] = React.useState({ configured: false, account: '', base_url: DEFAULT_BASE_URL });
      const [account, setAccount] = React.useState('');
      const [password, setPassword] = React.useState('');
      const [baseUrl, setBaseUrl] = React.useState(DEFAULT_BASE_URL);
      const [showLogin, setShowLogin] = React.useState(false);
      const [activeCp, setActiveCp] = React.useState('');
      const [cpInput, setCpInput] = React.useState('');
      const [matchInput, setMatchInput] = React.useState('');
      const [nr01Only, setNr01Only] = React.useState(false);
      const [selectedId, setSelectedId] = React.useState('');
      const [confirming, setConfirming] = React.useState(false);
      const [busy, setBusy] = React.useState(false);
      const [status, setStatus] = React.useState({ text: '', ok: true });
      const initializedConfig = React.useRef(false);
      const lastLatest = React.useRef('');
      const lastSeq = React.useRef(null);
      const syncedItem = React.useRef('');

      function applyPayload(payload) {
        if (!payload || !payload.ok) {
          if (payload?.error) setStatus({ text: payload.error, ok: false });
          return false;
        }
        if (payload.config) {
          setConfig(payload.config);
          if (!initializedConfig.current) {
            setAccount(payload.config.account || '');
            setBaseUrl(payload.config.base_url || DEFAULT_BASE_URL);
            setShowLogin(!payload.config.configured);
            initializedConfig.current = true;
          }
        }
        setData({
          items: payload.items || [],
          logs: payload.logs || [],
          latest: payload.latest || null,
          querySeq: payload.querySeq || 0,
        });
        const nextLatest = payload.latest || '';
        if (nextLatest !== lastLatest.current) {
          lastLatest.current = nextLatest;
          setActiveCp(nextLatest);
          setSelectedId('');
          setConfirming(false);
        }
        if (typeof payload.querySeq === 'number' && payload.querySeq !== lastSeq.current) {
          const initial = lastSeq.current === null;
          lastSeq.current = payload.querySeq;
          if (!initial && nextLatest) {
            setActiveCp(nextLatest);
            setSelectedId('');
            setConfirming(false);
          }
        }
        if (payload.result) {
          setStatus({
            text: payload.result.ok
              ? `导入成功：${payload.result.message || ''}`
              : `导入失败：${payload.result.message || ''}`,
            ok: payload.result.ok,
          });
        }
        return true;
      }

      async function refresh() {
        try {
          const res = await fetch(apiUrl(), { credentials: 'same-origin', cache: 'no-store' });
          const json = await res.json().catch(() => ({}));
          applyPayload(json);
        } catch {
          // Keep the last rendered state when a poll fails.
        }
      }

      React.useEffect(() => {
        refresh();
        const timer = setInterval(refresh, 2000);
        return () => clearInterval(timer);
      }, []);

      const active = data.items.find((item) => item.chuanpiaohao === activeCp) || data.items[0] || null;
      React.useEffect(() => {
        if (!active) return;
        const key = `${active.chuanpiaohao}@${active.updatedAt}`;
        if (syncedItem.current === key) return;
        syncedItem.current = key;
        setMatchInput(active.match_text || '');
        setNr01Only(!!active.nr01_only);
        setCpInput(active.chuanpiaohao);
      }, [active && active.chuanpiaohao, active && active.updatedAt]);

      async function post(payload, successText) {
        setBusy(true);
        try {
          const res = await fetch(apiUrl(), {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          const json = await res.json().catch(() => ({}));
          if (applyPayload(json)) {
            if (payload.action === 'saveConfig') setPassword('');
            if (successText) setStatus({ text: successText, ok: true });
          }
        } catch (err) {
          setStatus({ text: `请求失败：${err.message || String(err)}`, ok: false });
        } finally {
          setBusy(false);
        }
      }

      const selected = active && active.candidates.find((c) => c.id === selectedId) || null;

      return h('section', { style: card },
        h('div', { style: { ...row, justifyContent: 'space-between', marginBottom: 12 } },
          h('h3', { style: { ...title, margin: 0 } }, PANEL_TITLE),
          h('button', {
            type: 'button', style: buttonMuted, disabled: busy,
            onClick: () => setShowLogin((v) => !v),
          }, showLogin ? '收起登录设置' : '登录设置'),
        ),

        showLogin ? h('div', {
          style: {
            border: '1px solid var(--dsw-alias-border-l1, #cfd8dc)',
            borderRadius: 8, padding: '12px 14px', marginBottom: 16,
          },
        },
          h('p', { style: hint }, '账号密码以明文保存在插件目录的 config.ini 中，可直接编辑；密码留空表示不修改已保存的密码。'),
          h('div', { style: row },
            h('div', { style: { ...field, flex: 1 } },
              h('label', { style: label, htmlFor: 'wo-account' }, '账户'),
              h('input', {
                id: 'wo-account', style: input, type: 'text', autoComplete: 'off',
                value: account, placeholder: '生产管理系统 / ATE 共用账号',
                onChange: (e) => setAccount(e.target.value),
              }),
            ),
            h('div', { style: { ...field, flex: 1 } },
              h('label', { style: label, htmlFor: 'wo-password' }, '密码'),
              h('input', {
                id: 'wo-password', style: input, type: 'password', autoComplete: 'new-password',
                value: password, placeholder: '已保存时留空则不修改',
                onChange: (e) => setPassword(e.target.value),
              }),
            ),
            h('div', { style: { ...field, flex: 1 } },
              h('label', { style: label, htmlFor: 'wo-base-url' }, '服务器地址'),
              h('input', {
                id: 'wo-base-url', style: input, type: 'text', autoComplete: 'off',
                value: baseUrl, placeholder: DEFAULT_BASE_URL,
                onChange: (e) => setBaseUrl(e.target.value),
              }),
            ),
          ),
          h('button', {
            type: 'button', style: button, disabled: busy,
            onClick: () => post({
              action: 'saveConfig',
              account: account.trim(),
              password: password || undefined,
              base_url: baseUrl.trim() || undefined,
            }, '登录设置已保存。'),
          }, '保存登录设置'),
        ) : null,

        h('div', { style: { ...row, flexWrap: 'wrap' } },
          h('div', { style: { width: 150 } },
            h('label', { style: label, htmlFor: 'wo-cp' }, '传票号'),
            h('input', {
              id: 'wo-cp', style: input, type: 'text', autoComplete: 'off',
              value: cpInput, placeholder: '输入或从对话查询',
              onChange: (e) => setCpInput(e.target.value),
            }),
          ),
          h('button', {
            type: 'button', style: { ...button, marginTop: 21 }, disabled: busy || !cpInput.trim(),
            onClick: () => post({ action: 'query', chuanpiaohao: cpInput.trim() }, `已查询 ${cpInput.trim()}`),
          }, '查询'),
          h('div', { style: { flex: '1 1 160px', minWidth: 140 } },
            h('label', { style: label, htmlFor: 'wo-match' }, '匹配名称'),
            h('input', {
              id: 'wo-match', style: input, type: 'text', autoComplete: 'off',
              value: matchInput, placeholder: '多个关键词用空格分隔',
              onChange: (e) => setMatchInput(e.target.value),
            }),
          ),
          h('button', {
            type: 'button', style: { ...buttonMuted, marginTop: 21 },
            disabled: busy || !active,
            onClick: () => post({
              action: 'search', chuanpiaohao: active && active.chuanpiaohao,
              match_text: matchInput, nr01_only: nr01Only,
            }, '已重新匹配'),
          }, '搜索匹配'),
          h('label', {
            style: {
              marginTop: 21, display: 'flex', alignItems: 'center', gap: 5,
              fontSize: 12, color: 'var(--dsw-alias-label-secondary, #607d8b)', whiteSpace: 'nowrap',
            },
          },
            h('input', {
              type: 'checkbox', checked: nr01Only,
              onChange: (e) => {
                const next = e.target.checked;
                setNr01Only(next);
                if (active) post({ action: 'search', chuanpiaohao: active.chuanpiaohao, match_text: matchInput, nr01_only: next });
              },
            }),
            '仅显示 NR01 开头',
          ),
        ),

        data.items.length > 0 ? h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap', margin: '12px 0', alignItems: 'center' } },
          data.items.map((item) => {
            const isActive = item.chuanpiaohao === activeCp;
            const chipBorder = isActive
              ? 'var(--dsw-alias-brand-primary, #1976d2)'
              : 'var(--dsw-alias-border-l2, #cfd8dc)';
            return h('div', {
              key: item.chuanpiaohao,
              style: {
                display: 'inline-flex', alignItems: 'stretch', overflow: 'hidden',
                borderRadius: 7, border: `1px solid ${chipBorder}`,
                background: 'var(--dsw-alias-bg-layer-2, transparent)',
              },
            },
              h('button', {
                type: 'button',
                style: {
                  ...buttonMuted, border: 'none', borderRadius: 0, padding: '4px 8px', fontSize: 12,
                  color: isActive
                    ? 'var(--dsw-alias-brand-primary, #1976d2)'
                    : 'var(--dsw-alias-label-secondary, #607d8b)',
                  fontWeight: isActive ? 600 : 400,
                },
                onClick: () => { setActiveCp(item.chuanpiaohao); setSelectedId(''); setConfirming(false); },
              }, `${item.chuanpiaohao} (${item.candidate_count})`),
              h('button', {
                type: 'button', title: `删除 ${item.chuanpiaohao}`,
                'aria-label': `删除 ${item.chuanpiaohao}`,
                disabled: busy,
                style: {
                  border: 'none', borderLeft: `1px solid ${chipBorder}`,
                  background: 'transparent', color: 'var(--dsw-alias-label-secondary, #607d8b)',
                  padding: '4px 7px', fontSize: 14, lineHeight: 1, cursor: 'pointer',
                },
                onClick: () => post({ action: 'remove', chuanpiaohao: item.chuanpiaohao }, `已删除 ${item.chuanpiaohao}`),
              }, '×'),
            );
          }),
        ) : null,

        active ? h('div', null,
          h('div', { style: { marginTop: 16 } },
            h('h4', { style: sectionTitle }, '产品型号信息'),
            h('div', {
              style: {
                display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '6px 20px',
                padding: '10px 12px', borderRadius: 8,
                background: 'var(--dsw-alias-bg-base, transparent)',
                border: '1px solid var(--dsw-alias-border-l1, #cfd8dc)',
              },
            }, FIELDS.map((name) => h('div', {
              key: name, style: { fontSize: 12, display: 'flex', gap: 6, minWidth: 0 },
            },
              h('span', { style: { color: 'var(--dsw-alias-label-secondary, #607d8b)', flexShrink: 0 } }, `${name}:`),
              h('span', {
                style: {
                  color: 'var(--dsw-alias-label-primary, #263238)', wordBreak: 'break-all',
                  fontWeight: name === '产品型号' || name === '传票号' ? 600 : 400,
                },
              }, String(active.workorder[name] ?? '')),
            ))),
          ),

          h('div', { style: { marginTop: 16 } },
            h('div', { style: { ...row, justifyContent: 'space-between', marginBottom: 8 } },
              h('h4', { style: { ...sectionTitle, margin: 0 } },
                `匹配选择（共 ${active.candidate_count} 个候选${active.truncated ? '，仅显示前 500 个' : ''}）`),
              active.auto_matched_id
                ? h('span', { style: { ...hint, margin: 0 } }, `ATE 自动匹配产品 ID: ${active.auto_matched_id}`)
                : null,
            ),
            h('div', {
              style: {
                border: '1px solid var(--dsw-alias-border-l2, #cfd8dc)',
                borderRadius: 7, maxHeight: 220, overflow: 'auto',
                background: 'var(--dsw-alias-bg-base, transparent)',
              },
            }, active.candidates.length === 0
              ? h('div', { style: { ...hint, padding: 12, margin: 0 } }, '当前关键词没有匹配项，请修改匹配名称后点「搜索匹配」。')
              : active.candidates.map((opt) => h('div', {
                key: opt.id,
                style: {
                  ...mono, padding: '6px 10px', whiteSpace: 'nowrap', cursor: 'pointer',
                  borderBottom: '1px solid var(--dsw-alias-border-l1, #cfd8dc)',
                  borderLeft: `3px solid ${opt.id === selectedId ? 'var(--dsw-alias-brand-primary, #1976d2)' : 'transparent'}`,
                  background: opt.id === selectedId ? 'var(--dsw-alias-bg-layer-2, transparent)' : 'transparent',
                  color: 'var(--dsw-alias-label-primary, #263238)',
                },
                onClick: () => { setSelectedId(opt.id); setConfirming(false); },
              }, `[${opt.id}] ${opt.label}`))),
            h('p', {
              style: {
                margin: '8px 0', fontSize: 12, wordBreak: 'break-all',
                color: 'var(--dsw-alias-label-primary, #263238)',
              },
            }, selected ? `已选: [${selected.id}] ${selected.label}` : '已选: 无'),
            h('div', { style: row },
              h('button', {
                type: 'button', style: button, disabled: busy || !selected,
                onClick: () => setConfirming(true),
              }, '导入所选产测属性'),
              confirming && selected ? h('div', { style: { ...row, flexWrap: 'wrap' } },
                h('span', { style: { ...hint, margin: 0 } }, `确认导入 ${active.chuanpiaohao} → [${selected.id}]？`),
                h('button', {
                  type: 'button', style: button, disabled: busy,
                  onClick: () => {
                    setConfirming(false);
                    post({ action: 'import', chuanpiaohao: active.chuanpiaohao, fproduct: selected.id });
                  },
                }, '确认导入'),
                h('button', {
                  type: 'button', style: buttonMuted, disabled: busy,
                  onClick: () => setConfirming(false),
                }, '取消'),
              ) : null,
            ),
          ),
        ) : h('p', { style: hint }, '发送含传票号的图片给对话，查询结果会自动显示在这里；也可以直接在上方输入传票号查询。'),

        h('div', { style: { marginTop: 16 } },
          h('h4', { style: sectionTitle }, '导入结果'),
          h('div', {
            style: {
              ...mono, maxHeight: 140, overflow: 'auto', padding: '8px 10px',
              borderRadius: 7, border: '1px solid var(--dsw-alias-border-l1, #cfd8dc)',
              background: 'var(--dsw-alias-bg-base, transparent)',
              color: 'var(--dsw-alias-label-primary, #263238)',
            },
          }, data.logs.length === 0
            ? h('div', { style: hint }, '暂无导入记录')
            : [...data.logs].reverse().map((entry, idx) => h('div', {
              key: `${entry.time}-${entry.chuanpiaohao}-${entry.fproduct}-${idx}`,
              style: { marginBottom: 4, wordBreak: 'break-all' },
            },
              h('span', { style: { color: entry.ok ? 'var(--dsw-alias-state-success-primary, #43a047)' : 'var(--dsw-alias-state-error-primary, #e53935)' } },
                `${entry.ok ? '✓ 成功' : '✗ 失败'}`),
              ` | ${entry.chuanpiaohao} | [${entry.fproduct}] ${entry.label} | ${entry.message}${entry.check_msg ? ` | 检查: ${entry.check_msg}` : ''}`,
            ))),
        ),

        status.text ? h('p', {
          style: {
            margin: '10px 0 0', fontSize: 12,
            color: status.ok
              ? 'var(--dsw-alias-label-secondary, #607d8b)'
              : 'var(--dsw-alias-state-error-primary, #e53935)',
          },
        }, status.text) : null,
      );
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const PanelIcon = ({ size = 20, active = false }) => h('svg', {
          width: size, height: size, viewBox: '0 0 36 36', fill: 'none',
          'aria-hidden': true, style: { display: 'block' },
        },
          h('rect', { x: 5, y: 4, width: 22, height: 28, rx: 3, fill: active ? 'var(--dsw-alias-brand-primary, #1976d2)' : 'var(--dsw-alias-label-secondary, #607d8b)' }),
          h('path', { d: 'M10 12h12M10 17h9M10 22h6', stroke: 'var(--dsw-alias-bg-layer-1, #fff)', strokeWidth: 2, strokeLinecap: 'round' }),
          h('circle', { cx: 27, cy: 26, r: 6, fill: 'var(--dsw-alias-state-success-primary, #43a047)', stroke: 'var(--dsw-alias-bg-layer-1, #fff)', strokeWidth: 2 }),
        );

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 2,
          label: () => PANEL_TITLE,
        }, PanelIcon));

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
        }, WorkorderPanel));

        // Open the Workorder Assistant panel when a new query result arrives from chat.
        const layout = ctx.get('layout');
        if (layout) {
          let seenSeq = null;
          ctx.effect(() => {
            let active = true;
            const poll = async () => {
              try {
                const res = await fetch(apiUrl(), { credentials: 'same-origin', cache: 'no-store' });
                const json = await res.json().catch(() => ({}));
                if (!active || !json || !json.ok) return;
                const seq = typeof json.querySeq === 'number' ? json.querySeq : null;
                if (seq !== null && seq !== seenSeq) {
                  const initial = seenSeq === null;
                  seenSeq = seq;
                  if (!initial) {
                    try { layout.selectPanel(PANEL_ID); } catch {}
                  }
                }
              } catch {}
            };
            poll();
            const timer = setInterval(poll, 2000);
            return () => { active = false; clearInterval(timer); };
          }, 'workorder-assistant: watch queries');
        }
      },
    };
  },
});
