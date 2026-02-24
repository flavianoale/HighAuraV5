// ASCENSÃO OS — UI ONLY (PWA offline-first, no frameworks)
// Interface + navigation/state architecture only. No business logic.
//
// Files: index.html, styles.css, app.js, manifest.json, sw.js
// Architecture:
// - Central UIState in store (createStore + reducer)
// - Modular DOM components (functions returning DOM nodes)
// - Event delegation via data-action
// - Modal + Overlay (bottom sheet) + Toast queue
// - Boot screen (Start unlocks audio; Skip bypasses)
// - Persist only UI settings (tab/theme/sound/lock)
//
// NOTE: "contracts" below define future schemas (examples), not implemented.

/////////////////////////////
// Contracts (future logic) //
/////////////////////////////

export const CONTRACTS = {
  AppState: {
    // profile: { name, age, heightCm, weightKg, ... }
    // settings: { ... }
    // plan: { ... }               // diet/workout/mission plans etc.
    // game: { dayIndex, totalDays, rank, lvl, xp, int, streak, ... }
    // logs: { dayLogs: [...], ... }
    // db: { driver: 'indexeddb'|'localstorage', version, ... }
  },
  DayLog: {
    dateISO: '2026-02-23',
    summaryText: '...',
    metrics: { xp: 0, streak: 0, sleep: 0, mood: 0 },
    events: [{ ts: 0, type: 'MISSION_DONE', payload: {} }]
  },
  Mission: {
    id: 'm-001',
    title: '...',
    type: 'daily|weekly|challenge',
    tags: ['shape','intelecto','psico','espiritual'],
    status: 'locked|available|done|failed',
    reward: { xp: 0, items: [] }
  },
  Workout: { id:'w-001', title:'...', blocks:[{name:'', durationMin:0}], meta:{} },
  Meal: { id:'meal-001', title:'...', macros:{kcal:0,p:0,c:0,f:0}, variants:[] }
};

////////////////////////
// Minimal UI Store    //
////////////////////////

function clamp(n, a, b){ return Math.max(a, Math.min(b, n)); }

function loadPersisted(){
  try{
    const raw = localStorage.getItem('ascensao_ui_persist');
    return raw ? JSON.parse(raw) : {};
  }catch{ return {}; }
}
function savePersisted(partial){
  const prev = loadPersisted();
  const next = { ...prev, ...partial };
  localStorage.setItem('ascensao_ui_persist', JSON.stringify(next));
}

function createStore(initialState, reducer){
  let state = initialState;
  const subs = new Set();
  return {
    getState: ()=>state,
    dispatch: (action)=>{
      const next = reducer(state, action);
      state = next;
      subs.forEach(fn=>fn(state, action));
    },
    subscribe: (fn)=>{ subs.add(fn); return ()=>subs.delete(fn); }
  };
}

////////////////////////
// UI State + Reducer  //
////////////////////////

const persisted = loadPersisted();

const UIState0 = {
  currentTab: persisted.currentTab || 'hoje',
  modal: { open:false, type:'', payload:null },
  overlay: { open:false, type:'', payload:null },
  toastQueue: [],
  theme: persisted.theme || { mode:'atari', accent:'green', fontScale: 1.0 },
  soundUI: persisted.soundUI || { enabled:true, volume:0.35, ambient:false },
  lockUI: { enabled: !!persisted.lockEnabled, focusTab: null, message: null },
  isBooting: true,
  bootProgress: 0,
  bootLog: []
};

function enqueueToast(state, toast){
  const q = state.toastQueue.concat({
    id: String(Date.now()) + Math.random().toString(16).slice(2),
    type: toast.type || 'info',
    msg: toast.msg || '',
    meta: toast.meta || '',
    ttl: toast.ttl ?? 2200
  }).slice(-4);
  return { ...state, toastQueue: q };
}

function reducer(state, action){
  switch(action.type){
    case 'SET_TAB': {
      const tab = action.tab;
      if(state.lockUI.enabled){
        const ft = state.lockUI.focusTab || 'hoje';
        if(tab !== ft){
          return enqueueToast(state, { type:'warn', msg:'MODO ESTRITO: aba bloqueada.', meta:'lockUI' });
        }
      }
      const next = { ...state, currentTab: tab };
      savePersisted({ currentTab: tab });
      return next;
    }
    case 'OPEN_MODAL': return { ...state, modal: { open:true, type: action.modalType, payload: action.payload || null } };
    case 'CLOSE_MODAL': return { ...state, modal: { open:false, type:'', payload:null } };
    case 'OPEN_OVERLAY': {
      const next = { ...state, overlay: { open:true, type: action.overlayType, payload: action.payload || null } };
      savePersisted({ lastOverlay: next.overlay.open ? { type: next.overlay.type } : null });
      return next;
    }
    case 'CLOSE_OVERLAY': {
      const next = { ...state, overlay: { open:false, type:'', payload:null } };
      savePersisted({ lastOverlay: null });
      return next;
    }
    case 'TOAST_PUSH': return enqueueToast(state, action.toast);
    case 'TOAST_POP': return { ...state, toastQueue: state.toastQueue.slice(1) };
    case 'THEME_SET': {
      const theme = { ...state.theme, ...action.patch };
      savePersisted({ theme });
      return { ...state, theme };
    }
    case 'SOUND_SET': {
      const soundUI = { ...state.soundUI, ...action.patch };
      savePersisted({ soundUI });
      return { ...state, soundUI };
    }
    case 'LOCK_SET': {
      const lockUI = { ...state.lockUI, ...action.patch };
      savePersisted({ lockEnabled: !!lockUI.enabled });
      return { ...state, lockUI };
    }
    case 'BOOT_LOG': return { ...state, bootLog: state.bootLog.concat(action.line).slice(-120) };
    case 'BOOT_PROGRESS': return { ...state, bootProgress: clamp(action.value, 0, 100) };
    case 'BOOT_DONE': return { ...state, isBooting:false, bootProgress: 100 };
    case 'UI_RELOAD': return { ...UIState0, currentTab: state.currentTab, isBooting:false };
    default: return state;
  }
}

const store = createStore(UIState0, reducer);

////////////////////////
// DOM helpers         //
////////////////////////

const $ = (sel, el=document)=>el.querySelector(sel);

function el(tag, attrs={}, children=[]){
  const node = document.createElement(tag);
  for(const [k,v] of Object.entries(attrs || {})){
    if(k === 'class') node.className = v;
    else if(k === 'text') node.textContent = v;
    else if(k === 'html') node.innerHTML = v; // use only for trusted strings
    else if(k.startsWith('aria-')) node.setAttribute(k, v);
    else if(k === 'role') node.setAttribute('role', v);
    else if(k === 'tabindex') node.setAttribute('tabindex', String(v));
    else if(k === 'type') node.setAttribute('type', v);
    else if(k === 'value') node.value = v;
    else if(k === 'checked') node.checked = !!v;
    else if(k.startsWith('data-')) node.setAttribute(k, v);
    else if(k === 'for') node.setAttribute('for', v);
    else node.setAttribute(k, v);
  }
  for(const c of children){
    if(c == null) continue;
    node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return node;
}

////////////////////////
// UI Sound (optional) //
////////////////////////

let audioCtx = null;
function ensureAudio(){
  if(audioCtx) return audioCtx;
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx;
}
function blip(freq=440, dur=0.04){
  const s = store.getState().soundUI;
  if(!s.enabled) return;
  try{
    const ctx = ensureAudio();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'square';
    o.frequency.value = freq;
    g.gain.value = s.volume * 0.08;
    o.connect(g); g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + dur);
  }catch{}
}

////////////////////////
// Components          //
////////////////////////

function Card({ title, right, body, actions }){
  return el('section', { class:'card fadeIn' }, [
    el('div', { class:'cardTitle' }, [
      el('div', { text: title }),
      right ? el('div', { class:'small', text: right }) : el('div')
    ]),
    body,
    actions ? el('div', { class:'hr' }) : null,
    actions ? el('div', { class:'row' }, actions) : null
  ]);
}

function PillStatus(items){
  return el('div', { class:'pills' }, items.map(it=>{
    const dotClass = it.state === 'ok' ? 'dot ok' : (it.state === 'warn' ? 'dot warn' : 'dot bad');
    return el('div', { class:'pill' }, [
      el('span', { class: dotClass, 'aria-label': it.state }),
      el('span', { text: it.label })
    ]);
  }));
}

function kvItem(k, v){
  return el('div',{class:'kvItem'},[
    el('div',{class:'k',text:k}),
    el('div',{class:'v',text:v})
  ]);
}

function HUDHeader(){
  const hud = $('#hud');
  hud.innerHTML = '';

  const left = el('div', { class:'hudCell' }, [
    el('div', { class:'k', text:'DIA' }),
    el('div', { class:'v', text:`${String(mockDay().day).padStart(2,'0')}/${mockDay().total}` })
  ]);
  const center = el('div', { class:'hudCell' }, [
    el('div', { class:'k', text:'RANK / LVL' }),
    el('div', { class:'v', text:`${mockGame().rank} / ${mockGame().lvl}` })
  ]);
  const right = el('div', { class:'hudCell' }, [
    el('div', { class:'k', text:'XP / INT / STREAK' }),
    el('div', { class:'v', text:`${mockGame().xp} / ${mockGame().int} / ${mockGame().streak}` })
  ]);

  hud.append(left, center, right);
  hud.onclick = ()=> { store.dispatch({ type:'OPEN_OVERLAY', overlayType:'HUDOverlay', payload:{} }); blip(620); };
  hud.onkeydown = (e)=>{ if(e.key==='Enter' || e.key===' '){ e.preventDefault(); hud.click(); } };
}

function attachLongPress(node, fn){
  let t = null;
  const start = ()=>{ clearTimeout(t); t = setTimeout(()=>fn(), 420); };
  const cancel = ()=>{ clearTimeout(t); t=null; };
  node.addEventListener('pointerdown', start);
  node.addEventListener('pointerup', cancel);
  node.addEventListener('pointercancel', cancel);
  node.addEventListener('pointerleave', cancel);
}

function TabBar(state){
  const tabs = [
    { id:'hoje', label:'HOJE', ic:'[H]' },
    { id:'missoes', label:'MISSÕES', ic:'[M]' },
    { id:'timer', label:'TIMER', ic:'[T]' },
    { id:'mapa', label:'MAPA', ic:'[P]' },
    { id:'relatorio', label:'RELATÓRIO', ic:'[R]' },
    { id:'config', label:'CONFIG', ic:'[C]' },
  ];

  const nav = $('#tabs');
  nav.innerHTML = '';
  tabs.forEach(t=>{
    const btn = el('button', {
      class:'tabBtn',
      'aria-selected': String(state.currentTab===t.id),
      'aria-label': t.label,
      'data-action': 'tab',
      'data-tab': t.id
    }, [
      el('div', { class:'ic', text: t.ic }),
      el('div', { class:'lb', text: t.label })
    ]);

    attachLongPress(btn, ()=>{
      store.dispatch({ type:'OPEN_OVERLAY', overlayType:'QuickActions', payload:{ from:t.id } });
      blip(740);
    });

    nav.appendChild(btn);
  });
}

////////////////////////
// Views (Tabs)        //
////////////////////////

function ViewRoot(state){
  const view = $('#view');
  view.innerHTML = '';

  if(state.lockUI.enabled){
    view.appendChild(el('div',{class:'lockBanner'},[
      el('div',{text: state.lockUI.message || 'MODO ESTRITO ATIVO: foco total. Outras abas bloqueadas.'}),
      el('div',{class:'small',text:'Desative em CONFIG (UI only).'})
    ]));
  }

  const container = el('div',{class:'fadeIn'});
  if(state.currentTab==='hoje') container.appendChild(ViewHoje());
  if(state.currentTab==='missoes') container.appendChild(ViewMissoes());
  if(state.currentTab==='timer') container.appendChild(ViewTimer());
  if(state.currentTab==='mapa') container.appendChild(ViewMapa());
  if(state.currentTab==='relatorio') container.appendChild(ViewRelatorio());
  if(state.currentTab==='config') container.appendChild(ViewConfig());
  view.appendChild(container);
}

function ViewHoje(){
  const wrap = el('div',{});
  wrap.append(
    Card({
      title:'MISSÃO PRINCIPAL',
      right:'mock',
      body: el('div',{},[
        el('div',{class:'small',text:'(placeholder) Objetivo principal do dia.'}),
        el('div',{class:'hr'}),
        PillStatus([{label:'Shape',state:'ok'},{label:'Intelecto',state:'warn'},{label:'Psico',state:'ok'},{label:'Espiritual',state:'bad'}])
      ]),
      actions:[
        el('button',{class:'btn','data-variant':'accent','data-action':'toast',text:'MARCAR (mock)'}),
        el('button',{class:'btn','data-action':'openModal','data-modal':'ConfirmModal',text:'DETALHAR'})
      ]
    }),
    Card({
      title:'PRÓXIMA AÇÃO',
      right:'mock',
      body: el('div',{},[
        el('div',{class:'small',text:'(placeholder) Próximo bloco recomendado.'}),
        el('div',{class:'hr'}),
        el('div',{class:'grid2'},[
          timerBtn('Anti-impulso'),
          timerBtn('Estudo'),
          timerBtn('Treino guiado'),
          el('button',{class:'btn','data-action':'openOverlay','data-overlay':'QuickActions',text:'AÇÕES'})
        ])
      ])
    }),
    Card({
      title:'PLACAR DO DIA',
      right:'mock',
      body: el('div',{class:'kv'},[
        kvItem('XP','+120'),
        kvItem('INT','+18'),
        kvItem('STREAK','3'),
        kvItem('DOPAMINA','BAIXA')
      ])
    })
  );
  return wrap;
}

function ViewMissoes(){
  const wrap = el('div',{});
  wrap.append(
    Card({
      title:'ALVOS DO DIA',
      right:'mock',
      body: el('div',{},[
        el('div',{class:'small',text:'(placeholder) Lista de alvos.'}),
        el('div',{class:'hr'}),
        el('div',{class:'grid2'},[
          el('button',{class:'btn','data-action':'toast',text:'MARCAR 1'}),
          el('button',{class:'btn','data-action':'toast',text:'MARCAR 2'}),
          el('button',{class:'btn','data-action':'openModal','data-modal':'PickerModal',text:'SELECIONAR'}),
          el('button',{class:'btn','data-action':'openOverlay','data-overlay':'SearchOverlay',text:'BUSCAR'})
        ])
      ])
    })
  );

  const sections = [
    { title:'SHAPE', items:['Treino (mock)','Passos (mock)','Sono (mock)'] },
    { title:'INTELECTO', items:['Revisão ativa (mock)','Leitura (mock)','Aula (mock)'] },
    { title:'PSICOLÓGICO', items:['Rotina (mock)','Anti-impulso (mock)','Planejamento (mock)'] },
    { title:'ESPIRITUAL', items:['Oração (mock)','Exame (mock)','Missa (mock)'] },
  ];
  sections.forEach(s=>{
    wrap.appendChild(Card({
      title:s.title,
      right:'mock',
      body: el('div',{},[
        ...s.items.map(x=>el('div',{class:'small',text:`• ${x}`})),
        el('div',{class:'hr'}),
        PillStatus([{label:'ok',state:'ok'},{label:'warn',state:'warn'},{label:'bad',state:'bad'}])
      ]),
      actions:[ el('button',{class:'btn','data-action':'openModal','data-modal':'FormModal',text:'EDITAR (mock)'}) ]
    }));
  });

  return wrap;
}

function timerBtn(label){
  return el('button',{
    class:'btn',
    'data-action':'openModal',
    'data-modal':'TimerModal',
    'data-label': label.toUpperCase(),
    text: label
  });
}

function ViewTimer(){
  const wrap = el('div',{});
  wrap.append(
    Card({
      title:'TIMER',
      right:'UI',
      body: el('div',{},[
        el('div',{class:'small',text:'Escolha um modo. Abre TimerModal (contador simulado).'}),
        el('div',{class:'hr'}),
        el('div',{class:'grid2'},[
          timerBtn('Treino guiado'),
          timerBtn('Estudo'),
          timerBtn('Respiração'),
          timerBtn('Mobilidade'),
          timerBtn('Anti-impulso'),
          timerBtn('Descanso')
        ])
      ])
    })
  );
  return wrap;
}

function ViewMapa(){
  const wrap = el('div',{});
  const prog = el('div',{class:'progress'},[ el('div',{style:'width:48%'}) ]);
  wrap.append(
    Card({
      title:'PROGRESSO',
      right:'mock',
      body: el('div',{},[
        el('div',{class:'small',text:'(placeholder) Progresso geral.'}),
        el('div',{style:'margin-top:8px'},[prog]),
        el('div',{class:'small',style:'margin-top:8px',text:'48% concluído (mock).'})
      ])
    })
  );

  const trees = [
    { name:'Força', pct: 32 },
    { name:'Disciplina', pct: 58 },
    { name:'Intelecto', pct: 41 },
    { name:'Espiritual', pct: 19 },
    { name:'Social', pct: 27 }
  ];
  trees.forEach(t=>{
    const bar = el('div',{class:'progress'},[ el('div',{style:`width:${t.pct}%`}) ]);
    wrap.appendChild(Card({
      title:`SKILL TREE: ${t.name}`,
      right:`${t.pct}%`,
      body: el('div',{},[
        el('div',{class:'small',text:'(placeholder) Desbloqueios e perks aqui no futuro.'}),
        el('div',{style:'margin-top:8px'},[bar]),
        el('div',{class:'hr'}),
        el('div',{class:'row'},[
          el('button',{class:'btn','data-action':'toast',text:'UPGRADE (mock)'}),
          el('button',{class:'btn','data-action':'openOverlay','data-overlay':'HUDOverlay',text:'DETALHES'})
        ])
      ])
    }));
  });

  return wrap;
}

function ViewRelatorio(){
  const wrap = el('div',{});
  const ta = el('textarea',{class:'bootLog', readonly:'true', 'aria-label':'Relatório'},[]);
  ta.value = [
    'ASCENSÃO OS — RELATÓRIO (mock)',
    '',
    '- Dia: 12/90',
    '- Rank/Lvl: B / 7',
    '- XP/INT/STREAK: 1280 / 64 / 3',
    '',
    'Resumo:',
    '• (placeholder) Execução parcial.',
    '• (placeholder) Ponto fraco: consistência.',
    '',
    'Plano de correção:',
    '1) (placeholder) cortar ruído',
    '2) (placeholder) timer anti-impulso',
    '3) (placeholder) bloco estudo',
  ].join('\n');

  wrap.append(
    Card({
      title:'RELATÓRIO',
      right:'mock',
      body: el('div',{},[
        el('div',{class:'small',text:'Textarea readonly com template mock.'}),
        el('div',{class:'hr'}),
        ta
      ]),
      actions:[
        el('button',{class:'btn','data-action':'copyReport',text:'COPIAR'}),
        el('button',{class:'btn','data-action':'downloadTxt',text:'BAIXAR TXT'}),
        el('button',{class:'btn','data-action':'downloadJson',text:'BAIXAR JSON'})
      ]
    })
  );
  return wrap;
}

function ViewConfig(){
  const st = store.getState();
  const wrap = el('div',{});

  const weight = el('input',{class:'input',type:'number',placeholder:'Peso (mock)', value:'86', 'aria-label':'Peso'});
  const trainMode = el('select',{'aria-label':'Modo treino'},[
    el('option',{value:'A',text:'Modo A (mock)'}),
    el('option',{value:'B',text:'Modo B (mock)'}),
    el('option',{value:'C',text:'Modo C (mock)'})
  ]);
  const sleep = el('select',{'aria-label':'Sono'},[
    el('option',{value:'21',text:'Dormir 21:00 (mock)'}),
    el('option',{value:'22',text:'Dormir 22:00 (mock)'})
  ]);

  const vol = el('input',{class:'input',type:'range',min:'0',max:'1',step:'0.01', value:String(st.soundUI.volume), 'aria-label':'Volume'});
  const soundToggle = el('input',{type:'checkbox',checked: st.soundUI.enabled, 'aria-label':'Sons'});
  const ambientToggle = el('input',{type:'checkbox',checked: st.soundUI.ambient, 'aria-label':'Ambiente'});

  const strictToggle = el('input',{type:'checkbox',checked: st.lockUI.enabled, 'aria-label':'Modo estrito'});
  const strictMsg = el('input',{class:'input',placeholder:'Mensagem do modo estrito (mock)', value: st.lockUI.message || 'Foco total.', 'aria-label':'Mensagem modo estrito'});

  const themeScale = el('input',{class:'input',type:'range',min:'0.9',max:'1.25',step:'0.05', value:String(st.theme.fontScale), 'aria-label':'Escala de fonte'});

  wrap.appendChild(el('div',{},[
    el('div',{class:'small',text:'Configurações de UI (persistem). Conteúdo real entra depois.'}),
    el('div',{class:'hr'}),
    Card({
      title:'PERFIL (mock)',
      right:'UI',
      body: el('div',{},[
        labelWrap('Peso', weight),
        labelWrap('Modo treino', trainMode),
        labelWrap('Sono', sleep),
      ])
    }),
    Card({
      title:'SOM (UI real)',
      right:'persist',
      body: el('div',{},[
        labelRow('Sons', soundToggle),
        labelWrap('Volume', vol),
        labelRow('Ambiente', ambientToggle),
      ]),
      actions:[
        el('button',{class:'btn','data-action':'testSound','data-variant':'accent',text:'TESTAR SOM'})
      ]
    }),
    Card({
      title:'TEMA',
      right:'persist',
      body: el('div',{},[
        labelWrap('Escala de fonte', themeScale),
        el('div',{class:'small',text:'Sem troca de paleta por enquanto (Atari fixo).'})
      ])
    }),
    Card({
      title:'MODO ESTRITO (UI)',
      right:'persist',
      body: el('div',{},[
        labelRow('Ativar', strictToggle),
        labelWrap('Mensagem', strictMsg),
        el('div',{class:'small',text:'Quando ativo, bloqueia troca de abas exceto foco (mock).'})
      ]),
      actions:[
        el('button',{class:'btn','data-action':'setLockFocus',text:'FOCO EM HOJE'}),
        el('button',{class:'btn','data-action':'clearLockFocus',text:'FOCO LIVRE'})
      ]
    }),
    Card({
      title:'RESET',
      right:'UI',
      body: el('div',{class:'small',text:'Reset de UI state/persistência.'}),
      actions:[
        el('button',{class:'btn','data-variant':'danger','data-action':'resetUI',text:'RESET TOTAL'})
      ]
    }),
    el('div',{class:'row'},[
      el('button',{class:'btn','data-variant':'accent','data-action':'saveConfig',text:'SALVAR'}),
      el('button',{class:'btn','data-action':'toast',text:'TOAST'}),
    ])
  ]));
  return wrap;
}

function labelWrap(label, inputNode){
  const id = inputNode.id || ('i' + Math.random().toString(16).slice(2));
  inputNode.id = id;
  return el('div',{style:'margin-bottom:10px'},[
    el('label',{class:'small',for:id,text:label}),
    inputNode
  ]);
}
function labelRow(label, inputNode){
  const id = inputNode.id || ('i' + Math.random().toString(16).slice(2));
  inputNode.id = id;
  return el('div',{style:'display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px'},[
    el('label',{class:'small',for:id,text:label}),
    inputNode
  ]);
}

////////////////////////
// Modal System        //
////////////////////////

function closeModal(){ store.dispatch({ type:'CLOSE_MODAL' }); blip(330); }
function closeOverlay(){ store.dispatch({ type:'CLOSE_OVERLAY' }); blip(330); }

function ModalRoot(state){
  const root = $('#modalRoot');
  root.innerHTML = '';
  if(!state.modal.open) return;

  const cfg = modalConfig(state.modal.type, state.modal.payload);
  const allowBackdropClose = cfg.backdropClose !== false;

  const backdrop = el('div', { class:'backdrop', 'data-action':'modalBackdrop', 'aria-label':'Fechar modal' });
  const modal = el('div', { class:'modal', role:'dialog', 'aria-modal':'true' }, [
    el('div', { class:'modalHeader' }, [
      el('div', { class:'title', text: cfg.title || 'MODAL' }),
      el('button', { class:'xbtn', 'aria-label':'Fechar', 'data-action':'modalClose', text:'X' })
    ]),
    el('div', { class:'hr' }),
    cfg.body || el('div', { class:'small', text:'(conteúdo mock)' }),
    cfg.actions ? el('div', { class:'hr' }) : null,
    cfg.actions ? el('div', { class:'row' }, cfg.actions) : null
  ]);

  root.append(backdrop, modal);

  // ESC closes
  const onEsc = (e)=>{ if(e.key==='Escape'){ closeModal(); } };
  window.addEventListener('keydown', onEsc, { once:true });

  if(allowBackdropClose) backdrop.onclick = ()=> closeModal();
}

function modalConfig(type, payload){
  if(type==='ConfirmModal'){
    return {
      title: 'CONFIRMAR',
      body: el('div', { class:'small' }, [
        el('div', { text: payload?.message || 'Confirmar ação?' }),
        el('div', { class:'hr' }),
        PillStatus([{label:'Sem travar', state:'ok'},{label:'Saída garantida', state:'ok'}])
      ]),
      actions: [
        el('button', { class:'btn', 'data-action':'modalClose', text:'CANCELAR' }),
        el('button', { class:'btn', 'data-variant':'danger', 'data-action':'mockConfirm', text:'CONFIRMAR' })
      ]
    };
  }
  if(type==='FormModal'){
    return {
      title: 'FORMULÁRIO',
      body: el('div', {}, [
        el('label', { class:'small', for:'fm1', text:'Campo mock' }),
        el('input', { class:'input', id:'fm1', placeholder:'...' }),
        el('div', { class:'small', text:'Sem lógica de validação aqui (UI only).' })
      ]),
      actions: [
        el('button', { class:'btn', 'data-action':'modalClose', text:'FECHAR' }),
        el('button', { class:'btn', 'data-variant':'accent', 'data-action':'mockSave', text:'SALVAR' })
      ]
    };
  }
  if(type==='PickerModal'){
    const list = ['Opção A','Opção B','Opção C','Opção D'].map((x,i)=>
      el('button',{ class:'btn', 'data-action':'mockPick', 'data-value':x, text:`${i+1}. ${x}` })
    );
    return {
      title: 'SELECIONAR',
      body: el('div', { class:'grid2' }, list),
      actions: [ el('button', { class:'btn', 'data-action':'modalClose', text:'FECHAR' }) ]
    };
  }
  if(type==='TimerModal'){
    return TimerModalUI(payload);
  }
  return { title: type || 'MODAL', body: el('div', { class:'small', text:'Modal mock.' }), actions:[ el('button',{class:'btn','data-action':'modalClose',text:'OK'}) ] };
}

function TimerModalUI(payload){
  const container = el('div', {});
  const label = el('div', { class:'small', text: payload?.label || 'TIMER (simulado)' });
  const readout = el('div', { style:'font-weight:900;font-size:40px;letter-spacing:.08em;margin-top:6px', text:'05:00' });
  const hint = el('div', { class:'small', text:'Contador simulado (UI). Botões só alteram estado visual.' });
  const row = el('div', { class:'row', style:'margin-top:10px' }, [
    el('button', { class:'btn', 'data-variant':'accent', 'data-action':'timerStart', text:'START' }),
    el('button', { class:'btn', 'data-action':'timerPause', text:'PAUSE' }),
    el('button', { class:'btn', 'data-action':'timerReset', text:'RESET' }),
  ]);
  container.append(label, readout, hint, el('div',{class:'hr'}), row);

  let running = false;
  let secs = 5*60;
  let iv = null;

  function render(){
    const m = String(Math.floor(secs/60)).padStart(2,'0');
    const s = String(secs%60).padStart(2,'0');
    readout.textContent = `${m}:${s}`;
  }
  function stop(){ running=false; if(iv){ clearInterval(iv); iv=null; } }
  function start(){
    if(running) return;
    running=true;
    iv = setInterval(()=>{
      secs = Math.max(0, secs-1);
      render();
      if(secs===0){
        stop();
        store.dispatch({ type:'TOAST_PUSH', toast:{ type:'ok', msg:'Timer terminou (mock).', meta:'timer' } });
      }
    }, 1000);
  }

  container.addEventListener('click', (e)=>{
    const a = e.target?.closest?.('[data-action]');
    if(!a) return;
    const act = a.getAttribute('data-action');
    if(act==='timerStart'){ start(); blip(660); }
    if(act==='timerPause'){ stop(); blip(420); }
    if(act==='timerReset'){ stop(); secs=5*60; render(); blip(380); }
  });

  const unsub = store.subscribe((st, action)=>{
    if(action.type==='CLOSE_MODAL'){ stop(); unsub(); }
  });

  return { title: 'TIMER', body: container, actions:[ el('button',{class:'btn','data-action':'modalClose',text:'FECHAR'}) ] };
}

////////////////////////
// Overlay System      //
////////////////////////

function attachSwipeToClose(sheet, onClose){
  let y0 = null;
  let t0 = null;

  sheet.addEventListener('pointerdown', (e)=>{
    if(e.pointerType === 'mouse') return;
    y0 = e.clientY;
    t0 = Date.now();
    sheet.setPointerCapture(e.pointerId);
  });

  sheet.addEventListener('pointerup', (e)=>{
    if(y0 == null) return;
    const dy = e.clientY - y0;
    const dt = Date.now() - t0;
    y0 = null; t0 = null;
    if(dy > 80 && dt < 450) onClose();
  });

  sheet.addEventListener('pointercancel', ()=>{ y0=null; t0=null; });
}

function overlayConfig(type, payload){
  if(type==='HUDOverlay'){
    return {
      title:'PAINEL HUD',
      body: el('div', {}, [
        Card({
          title:'DETALHES (mock)',
          right:'UI only',
          body: el('div', {}, [
            el('div', { class:'small', text:'Aqui entra o detalhamento real do HUD no futuro.' }),
            el('div', { class:'hr' }),
            PillStatus([{ label:'Dia', state:'ok' },{ label:'Rank/Lvl', state:'ok' },{ label:'Streak', state:'warn' }])
          ]),
          actions: [
            el('button',{class:'btn','data-action':'openSearch',text:'SEARCH (mock)'}),
            el('button',{class:'btn','data-action':'openQuick',text:'AÇÕES (mock)'})
          ]
        }),
        Card({
          title:'STATUS',
          right:'mock',
          body: el('div', { class:'kv' }, [
            kvItem('Energia','72%'),
            kvItem('Foco','61%'),
            kvItem('Sono','6h40'),
            kvItem('Pressão','Alta')
          ])
        })
      ])
    };
  }
  if(type==='QuickActions'){
    return {
      title:'ATALHOS',
      body: el('div', {}, [
        el('div', { class:'small', text:`Origem: ${payload?.from || '—'}` }),
        el('div', { class:'hr' }),
        el('div', { class:'grid2' }, [
          el('button',{class:'btn','data-action':'openModal','data-modal':'FormModal',text:'ABRIR FORM'}),
          el('button',{class:'btn','data-action':'openModal','data-modal':'PickerModal',text:'ABRIR PICKER'}),
          el('button',{class:'btn','data-action':'toast',text:'TOAST'}),
          el('button',{class:'btn','data-action':'lockToggle',text:'TOGGLE ESTRITO'}),
        ])
      ])
    };
  }
  if(type==='SearchOverlay'){
    return {
      title:'SEARCH',
      body: el('div', {}, [
        el('input', { class:'input', placeholder:'Buscar... (mock)', 'aria-label':'Campo de busca' }),
        el('div', { class:'small', style:'margin-top:8px', text:'Sem dados reais. Este overlay é um plug para lógica futura.' }),
        el('div', { class:'hr' }),
        Card({
          title:'RESULTADOS',
          right:'mock',
          body: el('div', {}, [
            el('div',{class:'small',text:'• Resultado 1 (placeholder)'}),
            el('div',{class:'small',text:'• Resultado 2 (placeholder)'}),
            el('div',{class:'small',text:'• Resultado 3 (placeholder)'})
          ])
        })
      ])
    };
  }
  return { title: type || 'OVERLAY', body: el('div',{class:'small',text:'Overlay mock.'}) };
}

function OverlayRoot(state){
  const root = $('#overlayRoot');
  root.innerHTML = '';
  if(!state.overlay.open) return;

  const cfg = overlayConfig(state.overlay.type, state.overlay.payload);

  const backdrop = el('div', { class:'backdrop', 'data-action':'overlayBackdrop', 'aria-label':'Fechar overlay' });
  const sheet = el('div', { class:'sheet', role:'dialog', 'aria-modal':'true' }, [
    el('div', { class:'handle', 'aria-hidden':'true' }),
    el('div', { class:'sheetHeader' }, [
      el('div', { class:'title', text: cfg.title || 'PAINEL' }),
      el('button', { class:'xbtn', 'aria-label':'Fechar', 'data-action':'overlayClose', text:'X' })
    ]),
    cfg.body || el('div', { class:'small', text:'Overlay mock.' })
  ]);

  root.append(backdrop, sheet);

  window.addEventListener('keydown', (e)=>{ if(e.key==='Escape') closeOverlay(); }, { once:true });
  attachSwipeToClose(sheet, closeOverlay);
  backdrop.onclick = ()=> closeOverlay();
}

////////////////////////
// Toast System        //
////////////////////////

let toastTimer = null;
function ToastRoot(state){
  const root = $('#toastRoot');
  root.innerHTML = '';
  if(!state.toastQueue.length) return;

  const stack = el('div', { class:'toastStack' }, state.toastQueue.map(t=>{
    const meta = t.meta ? `• ${t.meta}` : '';
    return el('div', { class:'toast' }, [
      el('div', {}, [
        el('div', { class:'msg', text: t.msg }),
        el('div', { class:'meta', text: meta })
      ]),
      el('button', { class:'xbtn', 'data-action':'toastClose', 'aria-label':'Fechar toast', text:'X' })
    ]);
  }));
  root.appendChild(stack);

  clearTimeout(toastTimer);
  const first = state.toastQueue[0];
  toastTimer = setTimeout(()=> store.dispatch({ type:'TOAST_POP' }), first.ttl);
}

////////////////////////
// Boot Screen (UI)    //
////////////////////////

let bootSim = null;
function startBootSimulation(){
  if(bootSim) return;
  const lines = [
    '[OK] MOUNT /ui',
    '[OK] LOAD theme',
    '[OK] INIT store',
    '[OK] INIT renderer',
    '[OK] PREP overlays',
    '[OK] PREP modals',
    '[OK] PREP toasts',
    '[OK] CHECK offline-first',
    '[OK] READY'
  ];
  let i = 0;
  bootSim = setInterval(()=>{
    const st = store.getState();
    if(!st.isBooting){ clearInterval(bootSim); bootSim=null; return; }
    if(i < lines.length){
      store.dispatch({ type:'BOOT_LOG', line: lines[i] });
      store.dispatch({ type:'BOOT_PROGRESS', value: Math.round(((i+1)/lines.length)*100) });
      i++;
    } else {
      clearInterval(bootSim); bootSim=null;
    }
  }, 180);
}

function bootDone(withAudio){
  if(withAudio){
    try{
      const ctx = ensureAudio();
      if(ctx.state === 'suspended') ctx.resume();
      blip(880, 0.06); blip(660, 0.05);
    }catch{}
    store.dispatch({ type:'TOAST_PUSH', toast:{ type:'ok', msg:'Áudio desbloqueado (UI).', meta:'sound' } });
  } else {
    store.dispatch({ type:'TOAST_PUSH', toast:{ type:'info', msg:'Boot skip. UI pronta.', meta:'boot' } });
  }
  store.dispatch({ type:'BOOT_DONE' });
}

function BootScreen(state){
  const root = $('#bootRoot');
  root.innerHTML = '';
  if(!state.isBooting) return;

  const ascii = [
    '  ___   ____   ____  _____ _   _  ____   ___    ____  ____  ',
    ' / _ \\\\ / ___| / ___|| ____| \\\\ | |/ ___| / _ \\\\  / ___||  _ \\\\ ',
    '| | | |\\___ \\\\| |    |  _| |  \\\\| | |    | | | | \\___ \\\\| |_) |',
    '| |_| | ___) | |___ | |___| |\\\\  | |___ | |_| |  ___) |  __/ ',
    ' \\\\___/ |____/ \\\\____||_____|_| \\\\_|\\\\____| \\\\___/  |____/|_|    '
  ].join('\n');

  const log = el('textarea', { class:'bootLog', readonly:'true', 'aria-label':'Boot log' });
  log.value = (state.bootLog || []).join('\n');

  const bar = el('div', { class:'progress', 'aria-label':'Progresso boot' }, [
    el('div', { style:`width:${state.bootProgress}%` })
  ]);

  const startBtn = el('button', { class:'btn', 'data-variant':'accent', 'data-action':'bootStart', text:'START' });
  const skipBtn = el('button', { class:'btn', 'data-action':'bootSkip', text:'SKIP' });

  root.appendChild(el('div', { class:'boot' }, [
    el('pre', { class:'ascii', text: ascii }),
    el('div', { class:'small', text:'BOOT (UI) — START desbloqueia áudio. SKIP ignora.' }),
    el('div', { class:'hr' }),
    log,
    el('div', { style:'margin-top:12px' }, [bar]),
    el('div', { class:'bootActions' }, [startBtn, skipBtn])
  ]));

  window.addEventListener('keydown', (e)=>{ if(e.key==='Escape') bootDone(false); }, { once:true });
}

////////////////////////
// Mock metrics        //
////////////////////////

function mockDay(){ return { day: 12, total: 90 }; }
function mockGame(){ return { rank:'B', lvl:7, xp:1280, int:64, streak:3 }; }

////////////////////////
// Rendering + Events  //
////////////////////////

function renderAll(){
  const st = store.getState();
  document.documentElement.style.setProperty('--fontScale', String(st.theme.fontScale || 1.0));
  HUDHeader();
  TabBar(st);
  ViewRoot(st);
  ModalRoot(st);
  OverlayRoot(st);
  ToastRoot(st);
  BootScreen(st);
}

store.subscribe(()=> renderAll());

function downloadText(filename, text){
  try{
    const blob = new Blob([text], { type:'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }catch{
    store.dispatch({ type:'TOAST_PUSH', toast:{ type:'warn', msg:'Download indisponível.', meta:'ui' }});
  }
}

function handleAction(e){
  const target = e.target.closest('[data-action]');
  if(!target) return;
  const action = target.getAttribute('data-action');

  switch(action){
    case 'tab': {
      const tab = target.getAttribute('data-tab');
      store.dispatch({ type:'SET_TAB', tab });
      blip(520);
      break;
    }
    case 'openModal': {
      const modalType = target.getAttribute('data-modal');
      const label = target.getAttribute('data-label');
      store.dispatch({ type:'OPEN_MODAL', modalType, payload: { label } });
      blip(700);
      break;
    }
    case 'openOverlay': {
      const overlayType = target.getAttribute('data-overlay');
      store.dispatch({ type:'OPEN_OVERLAY', overlayType, payload:{} });
      blip(700);
      break;
    }
    case 'modalClose':
    case 'modalBackdrop': closeModal(); break;
    case 'overlayClose':
    case 'overlayBackdrop': closeOverlay(); break;

    case 'openSearch': store.dispatch({ type:'OPEN_OVERLAY', overlayType:'SearchOverlay', payload:{} }); blip(720); break;
    case 'openQuick': store.dispatch({ type:'OPEN_OVERLAY', overlayType:'QuickActions', payload:{} }); blip(720); break;

    case 'toast': store.dispatch({ type:'TOAST_PUSH', toast:{ type:'info', msg:'Toast (mock).', meta:'ui' } }); blip(500); break;
    case 'toastClose': store.dispatch({ type:'TOAST_POP' }); blip(360); break;

    case 'mockConfirm':
      store.dispatch({ type:'TOAST_PUSH', toast:{ type:'ok', msg:'Confirmado (mock).', meta:'modal' } });
      closeModal();
      break;
    case 'mockSave':
      store.dispatch({ type:'TOAST_PUSH', toast:{ type:'ok', msg:'Salvo (mock).', meta:'form' } });
      closeModal();
      break;
    case 'mockPick': {
      const v = target.getAttribute('data-value') || '—';
      store.dispatch({ type:'TOAST_PUSH', toast:{ type:'ok', msg:`Selecionado: ${v}`, meta:'picker' } });
      closeModal();
      break;
    }

    case 'copyReport': {
      const ta = document.querySelector('textarea.bootLog');
      if(ta && navigator.clipboard){
        navigator.clipboard.writeText(ta.value).then(()=>{
          store.dispatch({ type:'TOAST_PUSH', toast:{ type:'ok', msg:'Copiado (mock).', meta:'relatório' } });
        }).catch(()=> store.dispatch({ type:'TOAST_PUSH', toast:{ type:'warn', msg:'Falha ao copiar.', meta:'relatório' } }));
      } else {
        store.dispatch({ type:'TOAST_PUSH', toast:{ type:'warn', msg:'Clipboard indisponível.', meta:'relatório' } });
      }
      blip(620);
      break;
    }
    case 'downloadTxt': downloadText('ascensao-relatorio.txt', 'RELATÓRIO (mock)\n...'); blip(620); break;
    case 'downloadJson': downloadText('ascensao-relatorio.json', JSON.stringify({ mock:true }, null, 2)); blip(620); break;

    case 'saveConfig': {
      const st = store.getState();
      const vol = document.querySelector('input[type="range"][aria-label="Volume"]');
      const snd = document.querySelector('input[type="checkbox"][aria-label="Sons"]');
      const amb = document.querySelector('input[type="checkbox"][aria-label="Ambiente"]');
      const strict = document.querySelector('input[type="checkbox"][aria-label="Modo estrito"]');
      const msg = document.querySelector('input[aria-label="Mensagem modo estrito"]');
      const scale = document.querySelector('input[type="range"][aria-label="Escala de fonte"]');

      store.dispatch({ type:'SOUND_SET', patch: { volume: Number(vol?.value ?? st.soundUI.volume), enabled: !!snd?.checked, ambient: !!amb?.checked }});
      store.dispatch({ type:'THEME_SET', patch: { fontScale: Number(scale?.value ?? st.theme.fontScale) }});
      store.dispatch({ type:'LOCK_SET', patch: { enabled: !!strict?.checked, message: msg?.value ?? st.lockUI.message }});
      store.dispatch({ type:'TOAST_PUSH', toast:{ type:'ok', msg:'Config UI salva.', meta:'config' }});
      blip(880, 0.05);
      break;
    }

    case 'testSound': {
      try{
        const ctx = ensureAudio();
        if(ctx.state === 'suspended') ctx.resume();
        blip(880, 0.06); blip(660, 0.05); blip(520, 0.05);
        store.dispatch({ type:'TOAST_PUSH', toast:{ type:'ok', msg:'Som testado.', meta:'sound' }});
      }catch{
        store.dispatch({ type:'TOAST_PUSH', toast:{ type:'warn', msg:'Som indisponível.', meta:'sound' }});
      }
      break;
    }

    case 'lockToggle': {
      const st = store.getState();
      store.dispatch({ type:'LOCK_SET', patch: { enabled: !st.lockUI.enabled }});
      store.dispatch({ type:'TOAST_PUSH', toast:{ type:'info', msg:`Modo estrito: ${!st.lockUI.enabled ? 'ON' : 'OFF'}`, meta:'lockUI' }});
      blip(760);
      break;
    }
    case 'setLockFocus':
      store.dispatch({ type:'LOCK_SET', patch: { focusTab: 'hoje' }});
      store.dispatch({ type:'TOAST_PUSH', toast:{ type:'ok', msg:'Foco fixado em HOJE.', meta:'lockUI' }});
      blip(760);
      break;
    case 'clearLockFocus':
      store.dispatch({ type:'LOCK_SET', patch: { focusTab: null }});
      store.dispatch({ type:'TOAST_PUSH', toast:{ type:'ok', msg:'Foco livre.', meta:'lockUI' }});
      blip(760);
      break;

    case 'resetUI':
      store.dispatch({ type:'OPEN_MODAL', modalType:'ConfirmModal', payload:{ message:'Resetar UI e limpar persistência?' }});
      break;

    case 'bootStart': bootDone(true); break;
    case 'bootSkip': bootDone(false); break;

    default: break;
  }
}

function init(){
  if('serviceWorker' in navigator){
    navigator.serviceWorker.register('./sw.js').catch(()=>{});
  }

  startBootSimulation();
  renderAll();

  $('#view').addEventListener('click', handleAction);
  $('#tabs').addEventListener('click', handleAction);
  $('#modalRoot').addEventListener('click', handleAction);
  $('#overlayRoot').addEventListener('click', handleAction);
  $('#toastRoot').addEventListener('click', handleAction);
  $('#bootRoot').addEventListener('click', handleAction);
}

init();
