(() => {
  'use strict';
  const STORAGE_KEY = 'shiri-ledger-data-v1';
  const INCOME_CATEGORIES = ['薪資','獎金','接案收入','投資收益','利息','租金收入','其他收入'];
  const EXPENSE_CATEGORIES = ['飲食','交通','居家','生活用品','醫療保健','娛樂休閒','教育學習','保險','購物','人情送禮','水電瓦斯','其他支出'];
  const COLORS = ['#6f967c','#d18a72','#c6a66a','#8a9fac','#9b8fae','#b3a47f','#7caaa0','#c18d9d','#91a36e','#b58d69','#8195b3','#b5b8a2'];
  const money = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 });
  const $ = (id) => document.getElementById(id);
  let state = loadState();
  let deferredInstallPrompt = null;
  let toastTimer = null;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { version: 3, goal: 0, records: [], categories: { income: [...INCOME_CATEGORIES], expense: [...EXPENSE_CATEGORIES] }, categoryKeywords: { income: {}, expense: {} } };
      const parsed = JSON.parse(raw);
      return normalizeState(parsed);
    } catch (error) {
      console.error('讀取本機帳本失敗：', error);
      return { version: 3, goal: 0, records: [], categories: { income: [...INCOME_CATEGORIES], expense: [...EXPENSE_CATEGORIES] }, categoryKeywords: { income: {}, expense: {} } };
    }
  }
  function normalizeState(data) {
    const rawRecords = Array.isArray(data?.records) ? data.records : [];
    const records = rawRecords.map(normalizeRecord).filter(Boolean);
    const saved = data?.categories || {};
    const categories = {
      income: [...new Set([...(Array.isArray(saved.income)?saved.income:INCOME_CATEGORIES), ...records.filter(r=>r.type==='income').map(r=>r.category)].map(x=>String(x).trim().slice(0,30)).filter(Boolean))],
      expense: [...new Set([...(Array.isArray(saved.expense)?saved.expense:EXPENSE_CATEGORIES), ...records.filter(r=>r.type==='expense').map(r=>r.category)].map(x=>String(x).trim().slice(0,30)).filter(Boolean))]
    };
    const savedKeywords = data?.categoryKeywords || {};
    return {
      version: 3,
      goal: validAmount(data?.goal) ? Number(data.goal) : 0,
      records,
      categories,
      categoryKeywords: {
        income: normalizeKeywordMap(savedKeywords.income, categories.income),
        expense: normalizeKeywordMap(savedKeywords.expense, categories.expense)
      }
    };
  }
  function normalizeKeywordMap(source, categories) {
    const result = {};
    categories.forEach(name => {
      const raw = source && source[name];
      const words = Array.isArray(raw) ? raw : (typeof raw === 'string' ? raw.split(/[，,、\n]/) : []);
      const cleaned = [...new Set(words.map(value => String(value).trim().slice(0,30)).filter(Boolean))].slice(0,20);
      if (cleaned.length) result[name] = cleaned;
    });
    return result;
  }
  function normalizeRecord(record) {
    if (!record || !['income','expense'].includes(record.type)) return null;
    const date = String(record.date || '');
    const amount = Number(record.amount);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(amount) || amount <= 0) return null;
    const item = String(record.item || '').trim().slice(0,60);
    const category = String(record.category || '').trim().slice(0,30);
    if (!item || !category) return null;
    return { id: String(record.id || makeId()), type: record.type, date, item, category, amount, createdAt: record.createdAt || new Date().toISOString() };
  }
  function validAmount(value) { return Number.isFinite(Number(value)) && Number(value) >= 0; }
  function makeId() { return (crypto?.randomUUID?.() || `r-${Date.now()}-${Math.random().toString(36).slice(2,10)}`); }
  function persist(showError = true) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); return true; }
    catch (error) { console.error(error); if (showError) showToast('儲存失敗，請檢查裝置儲存空間或匯出備份。'); return false; }
  }
  function fmt(value) { return `NT$ ${money.format(Math.round(Number(value) || 0))}`; }
  function fmtAmount(value) { return money.format(Number(value) || 0); }
  function todayISO() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
  }
  function currentMonth() { return todayISO().slice(0,7); }
  function monthLabel(month) { const [y,m] = month.split('-'); return `${y}/${Number(m)}`; }
  function escapeHtml(value) { return String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])); }
  function showToast(message) {
    const el = $('toast'); el.textContent = message; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }
  function recordsForMonth(month) { return state.records.filter(r => r.date.startsWith(month)); }
  function totalsForMonth(month) {
    const rows = recordsForMonth(month);
    const income = rows.filter(r=>r.type==='income').reduce((s,r)=>s+r.amount,0);
    const expense = rows.filter(r=>r.type==='expense').reduce((s,r)=>s+r.amount,0);
    return { income, expense, balance: income-expense, count: rows.length };
  }
  function cumulativeSavings(month) {
    const end = `${month}-31`;
    return state.records.filter(r => r.date <= end).reduce((sum,r)=>sum+(r.type==='income'?r.amount:-r.amount),0);
  }
  function setPage(page) {
    document.querySelectorAll('.page').forEach(el => el.classList.toggle('active', el.id === `page-${page}`));
    document.querySelectorAll('[data-nav]').forEach(el => el.classList.toggle('active', el.dataset.nav === page));
    window.scrollTo({top:0,behavior:'smooth'});
    if (page === 'records') renderRecords();
    if (page === 'analysis') renderAnalysis();
    if (page === 'settings') renderCategoryManager();
  }
  function renderHome() {
    const month = $('dashboardMonth').value || currentMonth();
    const totals = totalsForMonth(month);
    const savings = cumulativeSavings(month);
    $('homeIncome').textContent = fmt(totals.income);
    $('homeExpense').textContent = fmt(totals.expense);
    $('homeBalance').textContent = fmt(totals.balance);
    $('homeBalance').style.color = totals.balance < 0 ? '#b96b55' : '';
    $('homeSavings').textContent = fmt(savings);
    $('goalCurrent').textContent = fmt(savings);
    const goal = Number(state.goal) || 0;
    const pct = goal > 0 ? Math.round((savings / goal) * 100) : 0;
    $('goalProgress').style.width = `${Math.max(0,Math.min(100,pct))}%`;
    $('goalPercent').textContent = goal > 0 ? `目標達成 ${pct}%` : '尚未設定目標';
    $('goalTarget').textContent = goal > 0 ? `目標：${fmt(goal)}` : '目標：尚未設定';
    $('goalHint').textContent = goal > 0 ? (savings >= goal ? '太好了！已達成這個存款目標，繼續保持。' : `距離目標還差 ${fmt(Math.max(0,goal-savings))}，每一筆結餘都在靠近目標。`) : '設定一個想達成的金額，讓每月結餘成為前進的力量。';
    $('todayText').textContent = `${monthLabel(month)}｜好好記錄，就是照顧未來的自己。`;
    renderRecent(month);
  }
  function renderRecent(month) {
    const rows = [...state.records].filter(r=>r.date.startsWith(month)).sort((a,b)=>b.date.localeCompare(a.date)||(b.createdAt||'').localeCompare(a.createdAt||'')).slice(0,5);
    const container = $('recentRecords');
    if (!rows.length) { container.innerHTML = '<div class="empty-state">這個月份還沒有記錄，新增第一筆收支吧！</div>'; return; }
    container.innerHTML = rows.map(r => `<div class="recent-row"><div class="record-symbol ${r.type}">${r.type==='income'?'↗':'↘'}</div><div class="recent-main"><strong>${escapeHtml(r.item)}</strong><small>${escapeHtml(r.date)}　·　${escapeHtml(r.category)}</small></div><div class="record-amount ${r.type}">${r.type==='income'?'+':'−'}${fmtAmount(r.amount)}</div></div>`).join('');
  }
  function renderCategoryOptions(selectedValue = null) {
    const type = $('recordType').value;
    const managed = state.categories[type] || (type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES);
    const historical = state.records.filter(r=>r.type===type).map(r=>r.category);
    const categories = [...new Set([...managed,...historical])];
    const select = $('recordCategory');
    const wanted = selectedValue === null ? select.value : selectedValue;
    select.innerHTML = '<option value="">請選擇類別</option>' + categories.map(c=>`<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    if (categories.includes(wanted)) select.value = wanted;
    else {
      const preferred = type === 'income' ? '其他收入' : '其他支出';
      select.value = categories.includes(preferred) ? preferred : (categories[0] || '');
    }
  }
  function openModal(type='expense', record=null) {
    $('recordForm').reset();
    $('recordId').value = record?.id || '';
    $('recordDate').value = record?.date || todayISO();
    $('recordAmount').value = record?.amount ?? '';
    $('recordItem').value = record?.item || '';
    $('recordType').value = record?.type || type;
    document.querySelectorAll('.type-option').forEach(btn=>btn.classList.toggle('selected',btn.dataset.type === $('recordType').value));
    $('modalTitle').textContent = record ? '修改這筆記錄' : '新增一筆記錄';
    renderCategoryOptions(record?.category || '');
    $('voiceStatus').textContent = '例如：「今天午餐一百二十元」或「昨天薪水收入四萬五千元」。語音由瀏覽器服務辨識；辨識後只填入草稿，請確認再儲存。';
    $('voiceRecord').disabled = false;
    $('voiceRecord').textContent = '🎙 開始語音記帳';
    $('voiceStop').hidden = true;
    $('recordModal').classList.add('show'); $('recordModal').setAttribute('aria-hidden','false');
    setTimeout(()=>$(record ? 'recordItem' : 'recordAmount').focus(),50);
  }
  function closeModal() { if(activeRecognition)activeRecognition.stop(); $('recordModal').classList.remove('show'); $('recordModal').setAttribute('aria-hidden','true'); }
  function saveRecord(event) {
    event.preventDefault();
    const id = $('recordId').value;
    const record = normalizeRecord({id:id||makeId(),type:$('recordType').value,date:$('recordDate').value,item:$('recordItem').value,category:$('recordCategory').value,amount:$('recordAmount').value,createdAt:new Date().toISOString()});
    if (!record) { showToast('請確認日期、項目、類別與金額皆已正確填寫。'); return; }
    if (id) { const index=state.records.findIndex(r=>r.id===id); if(index>=0) state.records[index]=record; else state.records.push(record); showToast('記錄已更新'); }
    else { state.records.push(record); showToast('已新增記錄'); }
    if (!persist()) return;
    closeModal(); renderAll();
  }
  function deleteRecord(id) {
    const record = state.records.find(r=>r.id===id); if (!record) return;
    if (!confirm(`確定刪除「${record.item}」這筆記錄嗎？`)) return;
    state.records = state.records.filter(r=>r.id!==id); persist(); renderAll(); showToast('記錄已刪除');
  }
  function updateFilterCategories() {
    const type = $('filterType').value;
    const current = $('filterCategory').value;
    const categories = [...new Set(state.records.filter(r=>type==='all'||r.type===type).map(r=>r.category))].sort((a,b)=>a.localeCompare(b,'zh-Hant'));
    $('filterCategory').innerHTML = '<option value="all">全部類別</option>' + categories.map(c=>`<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    if (categories.includes(current)) $('filterCategory').value = current;
  }
  function filteredRecords() {
    const keyword = $('searchKeyword').value.trim().toLowerCase();
    const type = $('filterType').value, category = $('filterCategory').value, start = $('filterStart').value, end = $('filterEnd').value;
    return [...state.records].filter(r=>{
      if (type!=='all'&&r.type!==type) return false;
      if (category!=='all'&&r.category!==category) return false;
      if (start&&r.date<start) return false;
      if (end&&r.date>end) return false;
      if (keyword&&!`${r.item} ${r.category}`.toLowerCase().includes(keyword)) return false;
      return true;
    }).sort((a,b)=>b.date.localeCompare(a.date)||(b.createdAt||'').localeCompare(a.createdAt||''));
  }
  function rowActions(id) { return `<div class="action-group"><button class="mini-action" data-edit="${escapeHtml(id)}" type="button">修改</button><button class="mini-action delete" data-delete="${escapeHtml(id)}" type="button">刪除</button></div>`; }
  function renderRecords() {
    updateFilterCategories();
    const rows = filteredRecords(); $('filterCount').textContent = `共 ${rows.length} 筆記錄`;
    $('recordsBody').innerHTML = rows.length ? rows.map(r=>`<tr><td>${escapeHtml(r.date)}</td><td class="item-cell">${escapeHtml(r.item)}</td><td>${escapeHtml(r.category)}</td><td><span class="type-pill ${r.type}">${r.type==='income'?'收入':'支出'}</span></td><td class="align-right"><strong class="record-amount ${r.type}">${r.type==='income'?'+':'−'}${fmtAmount(r.amount)}</strong></td><td class="align-right">${rowActions(r.id)}</td></tr>`).join('') : '<tr><td colspan="6" class="empty-cell">找不到符合條件的記錄。</td></tr>';
    $('mobileRecords').innerHTML = rows.length ? rows.map(r=>`<div class="mobile-record"><div class="record-symbol ${r.type}">${r.type==='income'?'↗':'↘'}</div><div class="record-main"><strong>${escapeHtml(r.item)}</strong><small>${escapeHtml(r.date)} · ${escapeHtml(r.category)} · ${r.type==='income'?'收入':'支出'}</small></div><div class="mobile-record-right"><span class="record-amount ${r.type}">${r.type==='income'?'+':'−'}${fmtAmount(r.amount)}</span><div class="mobile-record-actions">${rowActions(r.id)}</div></div></div>`).join('') : '<div class="empty-cell">找不到符合條件的記錄。</div>';
  }
  function lastSixMonths(anchor) {
    const [year, month] = anchor.split('-').map(Number); const result=[];
    for (let i=5;i>=0;i--) { const d=new Date(year,month-1-i,1); result.push(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`); }
    return result;
  }
  function renderBarChart(anchor) {
    const months=lastSixMonths(anchor), totals=months.map(m=>({month:m,...totalsForMonth(m)}));
    const max=Math.max(1,...totals.flatMap(t=>[t.income,t.expense]));
    const width=760, height=260, left=54, right=16, top=16, bottom=38, plotH=height-top-bottom, plotW=width-left-right;
    const tickMax=Math.ceil(max/1000)*1000 || 1000; const niceMax=Math.max(tickMax,Math.ceil(max/5/1000)*5000);
    const grid=[]; for(let i=0;i<=4;i++){const y=top+plotH*i/4;const val=niceMax*(4-i)/4;grid.push(`<line x1="${left}" y1="${y}" x2="${width-right}" y2="${y}" stroke="#eeeee7" stroke-dasharray="3 5"/><text x="${left-9}" y="${y+4}" text-anchor="end" fill="#a0a69d" font-size="10">${val===0?'0':(val>=10000?`${Math.round(val/1000)}k`:Math.round(val))}</text>`);}
    const groupW=plotW/6, barW=17;
    const bars=totals.map((t,i)=>{const cx=left+groupW*(i+.5);const hi=t.income/niceMax*plotH, he=t.expense/niceMax*plotH;const y1=top+plotH-hi,y2=top+plotH-he;return `<rect x="${cx-barW-2}" y="${y1}" width="${barW}" height="${Math.max(0,hi)}" rx="4" fill="#73977f"><title>${monthLabel(t.month)} 收入 ${fmt(t.income)}</title></rect><rect x="${cx+2}" y="${y2}" width="${barW}" height="${Math.max(0,he)}" rx="4" fill="#cf8a72"><title>${monthLabel(t.month)} 支出 ${fmt(t.expense)}</title></rect><text x="${cx}" y="${height-12}" text-anchor="middle" fill="#8d978e" font-size="10">${Number(t.month.slice(5))}月</text>`;}).join('');
    $('sixMonthChart').innerHTML=`<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="近六個月收入支出比較圖">${grid.join('')}${bars}</svg>`;
  }
  function categoryTotals(month,type) {
    const sums={}; recordsForMonth(month).filter(r=>r.type===type).forEach(r=>{sums[r.category]=(sums[r.category]||0)+r.amount;});
    return Object.entries(sums).map(([name,value])=>({name,value})).sort((a,b)=>b.value-a.value);
  }
  function renderPie(targetId, month, type) {
    const rows=categoryTotals(month,type), total=rows.reduce((s,r)=>s+r.value,0), target=$(targetId);
    if (!total) {target.innerHTML='<div class="pie-empty">這個月份尚無相關記錄。</div>';return;}
    let cursor=0; const segments=rows.map((r,i)=>{const start=cursor/total*100;cursor+=r.value;const end=cursor/total*100;return `${COLORS[i%COLORS.length]} ${start}% ${end}%`;}).join(',');
    const maxRows=rows.slice(0,8); const rest=rows.slice(8).reduce((s,r)=>s+r.value,0); if(rest)maxRows.push({name:'其他類別',value:rest});
    const legend=maxRows.map((r,i)=>`<li><i style="background:${COLORS[i%COLORS.length]}"></i><span>${escapeHtml(r.name)}</span><strong>${fmtAmount(r.value)}<span class="pie-percent">${Math.round(r.value/total*100)}%</span></strong></li>`).join('');
    target.innerHTML=`<div class="pie-chart" style="background:conic-gradient(${segments})"><div class="pie-center">合計<strong>${fmt(total)}</strong></div></div><ul class="pie-legend">${legend}</ul>`;
  }
  function renderInsight(month) {
    const {income,expense,balance,count}=totalsForMonth(month); const rows=recordsForMonth(month); const saving=cumulativeSavings(month);
    if(!count){$('monthlyInsight').textContent='這個月份尚無收支記錄。新增幾筆資料後，就能看到本月的財務小結。';return;}
    const expenseRows=rows.filter(r=>r.type==='expense'); const top=expenseRows.reduce((best,r)=>!best||r.amount>best.amount?r:best,null);
    const rate=income>0?Math.round(balance/income*100):null;
    let message=`${monthLabel(month)}共記錄 <strong>${count}</strong> 筆，收入 <strong>${fmt(income)}</strong>、支出 <strong>${fmt(expense)}</strong>，本月`;
    message+=balance>=0?`結餘 <strong>${fmt(balance)}</strong>`:`收支差額為 <strong style="color:#b96b55">${fmt(balance)}</strong>`;
    if(rate!==null) message+=`，結餘率約 <strong>${rate}%</strong>`;
    if(top) message+=`。本月單筆最高支出為「<strong>${escapeHtml(top.item)}</strong>」（${fmt(top.amount)}）`;
    message+=`。截至 ${monthLabel(month)}，累計存款為 <strong>${fmt(saving)}</strong>。`;
    $('monthlyInsight').innerHTML=message;
  }
  function renderAnalysis() {
    const month=$('analysisMonth').value||currentMonth(); $('analysisMonth').value=month;
    renderBarChart(month); renderPie('incomePie',month,'income'); renderPie('expensePie',month,'expense'); renderInsight(month);
  }
  function renderAll() { renderHome(); renderRecords(); if ($('page-analysis').classList.contains('active')) renderAnalysis(); }
  function downloadBlob(blob, filename) {
    const url=URL.createObjectURL(blob), a=document.createElement('a'); a.href=url; a.download=filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function exportJson() {
    const payload={app:'拾日帳本',version:3,exportedAt:new Date().toISOString(),goal:state.goal,categories:state.categories,categoryKeywords:state.categoryKeywords,records:state.records};
    downloadBlob(new Blob([JSON.stringify(payload,null,2)],{type:'application/json;charset=utf-8'}),`拾日帳本備份_${todayISO()}.json`); showToast('完整備份已下載');
  }
  function csvEscape(value) { const s=String(value??''); return /[",\r\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s; }
  function exportCsv() {
    const rows=[['日期','類型','項目','類別','金額'],...state.records.slice().sort((a,b)=>a.date.localeCompare(b.date)).map(r=>[r.date,r.type==='income'?'收入':'支出',r.item,r.category,r.amount])];
    const csv='\uFEFF'+rows.map(row=>row.map(csvEscape).join(',')).join('\r\n');
    downloadBlob(new Blob([csv],{type:'text/csv;charset=utf-8'}),`拾日帳本記錄_${todayISO()}.csv`); showToast('CSV 記錄已匯出');
  }
  function parseCsv(text) {
    const rows=[]; let row=[],field='',quoted=false;
    for(let i=0;i<text.length;i++){const ch=text[i],next=text[i+1];if(quoted){if(ch==='"'&&next==='"'){field+='"';i++;}else if(ch==='"'){quoted=false;}else field+=ch;}else if(ch==='"'){quoted=true;}else if(ch===','){row.push(field);field='';}else if(ch==='\n'){row.push(field.replace(/\r$/,''));rows.push(row);row=[];field='';}else field+=ch;}
    if(field.length||row.length){row.push(field.replace(/\r$/,''));rows.push(row);}return rows.filter(r=>r.some(v=>String(v).trim()!==''));
  }
  function importCsv(text) {
    const rows=parseCsv(text); if(rows.length<2)throw new Error('CSV 沒有可匯入的資料列。');
    const headers=rows[0].map(h=>h.trim().toLowerCase());
    const find=(names)=>headers.findIndex(h=>names.includes(h));
    const iDate=find(['日期','date']),iType=find(['類型','收支類型','type']),iItem=find(['項目','品項','item']),iCat=find(['類別','category']),iAmount=find(['金額','amount']);
    if([iDate,iType,iItem,iCat,iAmount].some(i=>i<0))throw new Error('CSV 欄位需包含：日期、類型、項目、類別、金額。');
    const imported=[];
    rows.slice(1).forEach(r=>{let type=String(r[iType]||'').trim().toLowerCase();type=type==='收入'||type==='income'?'income':type==='支出'||type==='expense'?'expense':'';const rec=normalizeRecord({type,date:r[iDate],item:r[iItem],category:r[iCat],amount:String(r[iAmount]||'').replace(/,/g,'')});if(rec)imported.push(rec);});
    if(!imported.length)throw new Error('找不到有效資料，請確認日期、收支類型與金額格式。');
    return imported;
  }
  async function handleImport(file) {
    if(!file)return;
    try{
      const text=await file.text(); let imported=[], importedGoal=null, importedCategories=null, importedCategoryKeywords=null, isJson=/\.json$/i.test(file.name);
      if(isJson){const data=JSON.parse(text);if(!data||!Array.isArray(data.records))throw new Error('這不是有效的拾日帳本 JSON 備份檔。');imported=data.records.map(normalizeRecord).filter(Boolean);if(validAmount(data.goal))importedGoal=Number(data.goal);if(data.categories&&Array.isArray(data.categories.income)&&Array.isArray(data.categories.expense))importedCategories={income:data.categories.income.map(String),expense:data.categories.expense.map(String)};if(data.categoryKeywords&&typeof data.categoryKeywords==='object')importedCategoryKeywords=data.categoryKeywords;}
      else if(/\.csv$/i.test(file.name)||file.type.includes('csv')) imported=importCsv(text); else throw new Error('目前支援 JSON 備份或 CSV 記錄檔。');
      if(!imported.length && !isJson)throw new Error('沒有找到可匯入的有效記錄。');
      const mode=$('importMode').value;
      if(mode==='replace'){
        if(!confirm(`完整取代目前帳本？將匯入 ${imported.length} 筆記錄，並覆蓋目前資料。`))return;
        state.records=imported; if(importedGoal!==null)state.goal=importedGoal; if(importedCategories)state.categories=importedCategories;
        state.categoryKeywords = importedCategoryKeywords ? { income: normalizeKeywordMap(importedCategoryKeywords.income, state.categories.income), expense: normalizeKeywordMap(importedCategoryKeywords.expense, state.categories.expense) } : { income: {}, expense: {} };
      }else{
        const existing=new Set(state.records.map(r=>r.id)); let added=0;
        imported.forEach(r=>{if(!existing.has(r.id)){state.records.push(r);existing.add(r.id);added++;}});
        if(importedGoal!==null && isJson && state.goal===0)state.goal=importedGoal;
        if(importedCategories){for(const type of ['income','expense'])state.categories[type]=[...new Set([...state.categories[type],...importedCategories[type]])];}
        if(importedCategoryKeywords){for(const type of ['income','expense'])state.categoryKeywords[type]={...state.categoryKeywords[type],...normalizeKeywordMap(importedCategoryKeywords[type],state.categories[type])};}
        showToast(`匯入完成，新增 ${added} 筆記錄`);
      }
      for(const type of ['income','expense'])state.categories[type]=[...new Set([...(state.categories[type]||[]),...state.records.filter(r=>r.type===type).map(r=>r.category)])];
      if(!persist())return; renderAll(); renderCategoryManager(); renderCategoryOptions(); $('goalInput').value=state.goal||''; if(mode==='replace')showToast(`已完成取代，匯入 ${imported.length} 筆記錄`);
    }catch(error){console.error(error);showToast(error.message||'匯入失敗，請檢查檔案格式。');}
    finally{$('importFile').value='';}
  }

  function renderCategoryManager(){
    const type=$('manageCategoryType').value, list=state.categories[type]||[];
    const keywordMap=state.categoryKeywords?.[type]||{};
    $('categoryManagerList').innerHTML=list.map((name,i)=>{
      const used=state.records.filter(r=>r.type===type&&r.category===name).length;
      const words=keywordMap[name]||[];
      const keywordText=words.length?`語音辨識詞：${escapeHtml(words.join('、'))}`:'尚未設定語音辨識詞';
      return `<div class="category-manager-row" data-category-name="${escapeHtml(name)}"><button class="category-drag-handle" type="button" aria-label="拖曳排序 ${escapeHtml(name)}" title="按住拖曳排序">⠿</button><div class="category-info"><span class="category-chip">${escapeHtml(name)}</span><small>${used} 筆記錄　·　${keywordText}</small></div><div class="category-actions"><button class="mini-action" type="button" data-category-keywords="${i}">辨識詞</button><button class="mini-action" type="button" data-category-edit="${i}">修改</button><button class="mini-action delete" type="button" data-category-delete="${i}">刪除</button></div></div>`;
    }).join('')||'<p class="empty-state">目前沒有類別，請新增第一個類別。</p>';
  }
  function addCategory(event){
    event.preventDefault();
    const type=$('manageCategoryType').value;
    const value=$('newCategoryName').value.trim();
    if(!value||value.length>30){showToast('類別名稱請輸入 1–30 個字。');return;}
    if(state.categories[type].includes(value)){showToast('這個類別已經存在。');return;}
    state.categories[type].push(value);
    if(persist()){$('newCategoryName').value='';renderCategoryManager();renderCategoryOptions();renderAll();showToast('類別已新增');}
  }
  function editCategory(index){
    const type=$('manageCategoryType').value,old=state.categories[type][index];
    if(old===undefined)return;
    const name=prompt('修改類別名稱：',old);if(name===null)return;
    const value=name.trim();
    if(!value||value.length>30){showToast('類別名稱請輸入 1–30 個字。');return;}
    if(value!==old&&state.categories[type].includes(value)){showToast('這個類別已經存在。');return;}
    state.categories[type][index]=value;
    state.records.forEach(r=>{if(r.type===type&&r.category===old)r.category=value;});
    if(state.categoryKeywords?.[type]?.[old]){state.categoryKeywords[type][value]=state.categoryKeywords[type][old];delete state.categoryKeywords[type][old];}
    if(persist()){renderAll();renderCategoryManager();renderCategoryOptions();showToast('類別名稱、語音辨識詞與相關記錄已更新');}
  }
  function editCategoryKeywords(index){
    const type=$('manageCategoryType').value,name=state.categories[type][index];if(!name)return;
    const existing=(state.categoryKeywords?.[type]?.[name]||[]).join('、');
    const answer=prompt(`為「${name}」設定語音辨識關鍵字。\n請以逗號或頓號分隔，例如：貓砂、狗糧、寵物用品。\n留空可清除關鍵字。`,existing);
    if(answer===null)return;
    const words=[...new Set(answer.split(/[，,、\n]/).map(x=>x.trim().slice(0,30)).filter(Boolean))].slice(0,20);
    if(!state.categoryKeywords[type])state.categoryKeywords[type]={};
    if(words.length)state.categoryKeywords[type][name]=words;else delete state.categoryKeywords[type][name];
    if(persist()){renderCategoryManager();showToast(words.length?'語音辨識關鍵字已儲存':'已清除語音辨識關鍵字');}
  }
  function deleteCategory(index){
    const type=$('manageCategoryType').value,list=state.categories[type],name=list[index];if(!name)return;
    if(list.length<=1){showToast('至少要保留一個類別，請先新增其他類別。');return;}
    const used=state.records.filter(r=>r.type===type&&r.category===name).length;
    if(used){
      const preferred=type==='income'?'其他收入':'其他支出';
      const replacement=list.find(c=>c!==name&&c===preferred)||list.find(c=>c!==name);
      if(!replacement){showToast('請先新增可替代的類別。');return;}
      if(!confirm(`「${name}」目前有 ${used} 筆記錄。刪除後，這些記錄會改歸「${replacement}」。確定刪除嗎？`))return;
      state.records.forEach(r=>{if(r.type===type&&r.category===name)r.category=replacement;});
    }else if(!confirm(`確定刪除「${name}」類別？`))return;
    list.splice(index,1);
    if(state.categoryKeywords?.[type])delete state.categoryKeywords[type][name];
    if(persist()){renderAll();renderCategoryManager();renderCategoryOptions();showToast('類別已刪除');}
  }
  function parseChineseNumber(raw){
    const value=String(raw||'').trim();
    if(!value)return null;
    if(/^[0-9][0-9,]*(?:\.[0-9]+)?$/.test(value))return Number(value.replace(/,/g,''));
    const digits={'零':0,'〇':0,'○':0,'一':1,'二':2,'兩':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9};
    if(!/[十百千萬億]/.test(value)){
      if([...value].every(ch=>ch in digits))return Number([...value].map(ch=>digits[ch]).join(''));
      return null;
    }
    const colloquial=value.match(/^([一二兩三四五六七八九])萬([一二兩三四五六七八九])$/);
    if(colloquial)return (digits[colloquial[1]]*10000)+(digits[colloquial[2]]*1000);
    const smallColloquial=value.match(/^([一二兩三四五六七八九])(千|百)([一二兩三四五六七八九])$/);
    if(smallColloquial)return digits[smallColloquial[1]]*(smallColloquial[2]==='千'?1000:100)+digits[smallColloquial[3]]*(smallColloquial[2]==='千'?100:10);
    let total=0,section=0,number=0;
    const units={'十':10,'百':100,'千':1000,'萬':10000,'億':100000000};
    for(const ch of value){
      if(ch in digits){number=digits[ch];continue;}
      const unit=units[ch];if(!unit)return null;
      if(unit<10000)section+=(number||((unit===10)?1:0))*unit;
      else {section+=number;total+=(section||1)*unit;section=0;}
      number=0;
    }
    return total+section+number;
  }
  function parseSpokenRecord(raw){
    const fullWidth=String(raw||'').replace(/[０-９]/g,ch=>String.fromCharCode(ch.charCodeAt(0)-0xFEE0));
    const text=fullWidth.replace(/[，。！!、；;：:]/g,' ').replace(/\s+/g,' ').trim();
    const incomeWords=/收入|薪水|薪資|收到|入帳|領到|獎金|退款|利息|稿費|租金|收款/.test(text);
    const expenseWords=/支出|花了|花費|支付|付了|付款|刷卡|消費|買了|購買/.test(text);
    const type=incomeWords&&!expenseWords?'income':'expense';
    let date=todayISO();
    const dateMatch=text.match(/(20\d{2})[年\/-](\d{1,2})[月\/-](\d{1,2})日?/)
      ||text.match(/(20\d{2})年(\d{1,2})月(\d{1,2})日?/);
    const monthDayMatch=!dateMatch&&text.match(/(\d{1,2})月(\d{1,2})日/);
    if(dateMatch){date=`${dateMatch[1]}-${String(dateMatch[2]).padStart(2,'0')}-${String(dateMatch[3]).padStart(2,'0')}`;}
    else if(monthDayMatch){date=`${new Date().getFullYear()}-${String(monthDayMatch[1]).padStart(2,'0')}-${String(monthDayMatch[2]).padStart(2,'0')}`;}
    else {
      const relative=new Date();
      if(/前天/.test(text))relative.setDate(relative.getDate()-2);
      else if(/昨天|昨晚/.test(text))relative.setDate(relative.getDate()-1);
      else if(/明天/.test(text))relative.setDate(relative.getDate()+1);
      date=`${relative.getFullYear()}-${String(relative.getMonth()+1).padStart(2,'0')}-${String(relative.getDate()).padStart(2,'0')}`;
    }
    let amount=null,amountToken='';
    const amountText=text.replace(/20\d{2}[年\/-]\d{1,2}[月\/-]\d{1,2}日?/g,' ');
    const numericPattern='(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\\.[0-9]+)?|[零〇○一二兩三四五六七八九十百千萬億]+';
    const markedMatches=[...amountText.matchAll(new RegExp(`(${numericPattern})\\s*(?:元整|元|塊錢|塊)`,'g'))];
    const bareMatches=markedMatches.length?[]:[...amountText.matchAll(new RegExp(numericPattern,'g'))];
    const chosen=markedMatches.length?markedMatches[markedMatches.length-1]:bareMatches[bareMatches.length-1];
    if(chosen){
      const token=chosen[1]||chosen[0];amountToken=chosen[0];
      amount=parseChineseNumber(token);
      if(!Number.isFinite(amount)||amount<=0)amount=null;
    }
    const cats=state.categories[type]||[];
    const explicitCategory=[...cats].sort((a,b)=>b.length-a.length).find(c=>c&&text.includes(c));
    const aliases=state.categoryKeywords?.[type]||{};
    let category=explicitCategory||'';
    if(!category){
      for(const name of cats){
        const words=aliases[name]||[];
        if(words.some(word=>word&&text.includes(word))){category=name;break;}
      }
    }
    const rules=type==='income'?
      [
        [/薪水|薪資|薪酬|月薪|薪俸/,'薪資'],[/獎金|年終|績效獎/,'獎金'],[/接案|稿費|接稿|設計費/,'接案收入'],[/利息|定存利息/,'利息'],[/租金|房租收入/,'租金收入'],[/股息|配息|股票獲利|基金收益/,'投資收益'],[/退款|退貨退款/,'其他收入']
      ]:
      [
        [/早餐|午餐|晚餐|宵夜|飲料|咖啡|便當|吃飯|餐廳|餐費|食物|外送|買菜/,'飲食'],
        [/捷運|公車|計程車|交通|加油|停車|高鐵|火車|客運|悠遊卡/,'交通'],
        [/房租|居家|管理費|修繕/,'居家'],
        [/水電|瓦斯|電費|水費|天然氣/,'水電瓦斯'],
        [/日用品|衛生紙|洗衣精|清潔用品|生活用品/,'生活用品'],
        [/藥|看診|醫院|醫療|診所|掛號|牙醫/,'醫療保健'],
        [/電影|遊戲|娛樂|旅遊|住宿|門票|唱歌|KTV/,'娛樂休閒'],
        [/衣服|購物|網購|百貨|鞋子|包包/,'購物'],
        [/保險|保費/,'保險'],
        [/學費|課程|書籍|教材|補習|學習/,'教育學習'],
        [/禮物|紅包|人情|婚禮|喜宴|喪禮/,'人情送禮']
      ];
    if(!category){
      for(const [pattern,target] of rules){
        if(pattern.test(text)&&cats.includes(target)){category=target;break;}
      }
    }
    const fallback=type==='income'?'其他收入':'其他支出';
    if(!category)category=cats.includes(fallback)?fallback:(cats[0]||'');
    let itemText=text;
    if(dateMatch)itemText=itemText.replace(dateMatch[0],' ');
    if(monthDayMatch)itemText=itemText.replace(monthDayMatch[0],' ');
    if(amountToken)itemText=itemText.replace(amountToken,' ');
    if(explicitCategory)itemText=itemText.replace(explicitCategory,' ');
    itemText=itemText
      .replace(/(?:新臺幣|新台幣|台幣|NT\$|TWD)/gi,' ')
      .replace(/(?:請幫我|幫我|記錄一下|記一筆|記帳|紀錄|記錄|今天|今日|明天|昨天|昨晚|前天|早上|上午|中午|下午|晚上|剛剛|支出|收入|總共|一共|共|花費了|花了|花費|支付了|支付|付了|付款|刷卡|消費了|消費|買了|購買了|入帳|收到|領到)/g,' ')
      .replace(/(?:我|在|到|的|幫忙)/g,' ')
      .replace(/[\s，。！!、；;：:「」『』「」]/g,' ')
      .replace(/\s+/g,' ')
      .trim();
    const item=itemText.slice(0,60)||'未命名項目';
    return {type,date,item,amount,category,categoryMatched:Boolean(explicitCategory)||Boolean(category&&category!==fallback)};
  }
  let activeRecognition=null;
  function startVoiceEntry(){
    if(activeRecognition){activeRecognition.stop();return;}
    const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!SR){showToast('此瀏覽器不支援語音辨識，請改用最新版 Chrome 或 Edge，並透過 HTTPS 網址開啟。');return;}
    const button=$('voiceRecord'),stopButton=$('voiceStop'),status=$('voiceStatus');
    const recognition=new SR();activeRecognition=recognition;
    recognition.lang='zh-TW';recognition.interimResults=false;recognition.maxAlternatives=3;recognition.continuous=false;
    button.disabled=true;button.textContent='🎙 正在聆聽…';stopButton.hidden=false;
    status.textContent='正在聆聽，請說出項目與金額，例如「今天午餐一百二十元」。';
    recognition.onresult=event=>{
      const result=event.results?.[0];if(!result?.length)return;
      const spoken=result[0].transcript.trim();
      if(!spoken){status.textContent='沒有辨識到內容，請再試一次。';return;}
      const parsed=parseSpokenRecord(spoken);
      $('recordType').value=parsed.type;
      document.querySelectorAll('.type-option').forEach(b=>b.classList.toggle('selected',b.dataset.type===parsed.type));
      $('recordDate').value=parsed.date;
      $('recordItem').value=parsed.item;
      $('recordAmount').value=parsed.amount??'';
      renderCategoryOptions(parsed.category);
      const amountMessage=parsed.amount===null?'未辨識到金額，請手動補填。':`金額 NT$ ${new Intl.NumberFormat('zh-TW').format(parsed.amount)}。`;
      const categoryMessage=parsed.categoryMatched?`已推測分類「${parsed.category}」。`:`暫時歸入「${parsed.category}」，請確認分類是否正確。`;
      status.textContent=`辨識內容：「${spoken}」\n${amountMessage}${categoryMessage}所有欄位都可修改，確認後請按「儲存記錄」。`;
      showToast(parsed.amount===null?'語音已轉成草稿，請補上金額並確認。':'語音已轉成草稿，請確認後自行儲存。');
    };
    recognition.onerror=event=>{
      const messages={'not-allowed':'麥克風權限遭拒，請在瀏覽器網址列允許麥克風。','service-not-allowed':'瀏覽器語音辨識服務目前不可用。','audio-capture':'找不到可用的麥克風。','network':'語音辨識服務連線失敗，請檢查網路後重試。','no-speech':'沒有聽到語音，請靠近麥克風再試一次。'};
      status.textContent=messages[event.error]||'語音辨識未成功，請再試一次或手動輸入。';
      showToast(messages[event.error]||`語音辨識失敗：${event.error}`);
    };
    recognition.onend=()=>{
      if(activeRecognition===recognition)activeRecognition=null;
      button.disabled=false;button.textContent='🎙 再次語音記帳';stopButton.hidden=true;
    };
    try{recognition.start();}
    catch(error){activeRecognition=null;button.disabled=false;button.textContent='🎙 開始語音記帳';stopButton.hidden=true;status.textContent='無法啟動麥克風，請確認網站權限與 HTTPS。';}
  }
  function stopVoiceEntry(){if(activeRecognition){activeRecognition.stop();$('voiceStatus').textContent='已停止語音辨識。可以檢查已辨識欄位，或重新開始。';}}


  // Navigation and record controls
  // Use event delegation so every navigation control, including the fixed mobile bar,
  // responds reliably even when the user taps the icon/text inside the button.
  document.addEventListener('click', event => {
    const nav = event.target.closest('[data-nav]');
    if (!nav) return;
    const page = nav.dataset.nav;
    if (!['home', 'records', 'analysis', 'settings'].includes(page)) return;
    event.preventDefault();
    setPage(page);
  });
  $('openAddTop').addEventListener('click',()=>openModal()); $('openAddRecords').addEventListener('click',()=>openModal());
  $('quickIncome').addEventListener('click',()=>openModal('income')); $('quickExpense').addEventListener('click',()=>openModal('expense'));
  $('closeModal').addEventListener('click',closeModal); $('cancelModal').addEventListener('click',closeModal);
  $('recordModal').addEventListener('click',e=>{if(e.target===$('recordModal'))closeModal();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal();});
  document.querySelectorAll('.type-option').forEach(btn=>btn.addEventListener('click',()=>{$('recordType').value=btn.dataset.type;document.querySelectorAll('.type-option').forEach(b=>b.classList.toggle('selected',b===btn));renderCategoryOptions('');}));
  $('recordForm').addEventListener('submit',saveRecord);
  $('voiceRecord').addEventListener('click',startVoiceEntry);
  $('voiceStop').addEventListener('click',stopVoiceEntry);
  $('manageCategoryType').addEventListener('change',renderCategoryManager);
  $('categoryForm').addEventListener('submit',addCategory);
  $('categoryManagerList').addEventListener('click',e=>{
    const edit=e.target.closest('[data-category-edit]'),del=e.target.closest('[data-category-delete]'),keywords=e.target.closest('[data-category-keywords]');
    if(edit)editCategory(Number(edit.dataset.categoryEdit));
    if(del)deleteCategory(Number(del.dataset.categoryDelete));
    if(keywords)editCategoryKeywords(Number(keywords.dataset.categoryKeywords));
  });
  let categoryDragState = null;
  const categoryList = $('categoryManagerList');
  categoryList.addEventListener('pointerdown', e => {
    const handle = e.target.closest('.category-drag-handle');
    if (!handle || (e.button !== 0 && e.pointerType === 'mouse')) return;
    const row = handle.closest('.category-manager-row');
    if (!row) return;
    e.preventDefault();
    categoryDragState = { row, type: $('manageCategoryType').value, pointerId: e.pointerId, x: e.clientX, y: e.clientY, moved: false, target: null };
    row.classList.add('is-dragging');
  });
  document.addEventListener('pointermove', e => {
    const drag = categoryDragState;
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    drag.moved = true;
    e.preventDefault();
    const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('.category-manager-row');
    if (!target || target === drag.row || !categoryList.contains(target)) return;
    if (drag.target && drag.target !== target) drag.target.classList.remove('is-drop-target');
    drag.target = target;
    target.classList.add('is-drop-target');
    const rect = target.getBoundingClientRect();
    const insertAfter = e.clientY > rect.top + rect.height / 2;
    if (insertAfter) {
      if (target.nextElementSibling !== drag.row) categoryList.insertBefore(drag.row, target.nextElementSibling);
    } else if (target !== drag.row.nextElementSibling) {
      categoryList.insertBefore(drag.row, target);
    }
  }, { passive: false });
  function finishCategoryDrag(e) {
    const drag = categoryDragState;
    if (!drag || (e && e.pointerId !== undefined && e.pointerId !== drag.pointerId)) return;
    categoryDragState = null;
    categoryList.querySelectorAll('.is-dragging,.is-drop-target').forEach(el => el.classList.remove('is-dragging','is-drop-target'));
    if (!drag.moved) return;
    const order = [...categoryList.querySelectorAll('.category-manager-row')].map(row => row.dataset.categoryName);
    const previous = state.categories[drag.type] || [];
    if (order.length !== previous.length || order.some(name => !previous.includes(name))) {
      renderCategoryManager();
      return;
    }
    state.categories[drag.type] = order;
    if (persist()) {
      renderCategoryManager();
      renderCategoryOptions();
      renderAll();
      showToast('類別排序已儲存，新增記帳時會依此順序顯示。');
    } else {
      renderCategoryManager();
    }
  }
  document.addEventListener('pointerup', finishCategoryDrag);
  document.addEventListener('pointercancel', () => {
    if (!categoryDragState) return;
    categoryDragState = null;
    renderCategoryManager();
  });
  document.addEventListener('click',e=>{const edit=e.target.closest('[data-edit]'),del=e.target.closest('[data-delete]');if(edit){const r=state.records.find(x=>x.id===edit.dataset.edit);if(r)openModal(r.type,r);}if(del)deleteRecord(del.dataset.delete);});
  ['searchKeyword','filterType','filterCategory','filterStart','filterEnd'].forEach(id=>$(id).addEventListener(id==='searchKeyword'?'input':'change',renderRecords));
  $('clearFilters').addEventListener('click',()=>{$('searchKeyword').value='';$('filterType').value='all';$('filterStart').value='';$('filterEnd').value='';$('filterCategory').value='all';renderRecords();});
  $('dashboardMonth').addEventListener('change',renderHome); $('analysisMonth').addEventListener('change',renderAnalysis);
  $('goalForm').addEventListener('submit',e=>{e.preventDefault();const value=Number($('goalInput').value);if(!Number.isFinite(value)||value<0){showToast('請輸入 0 或以上的目標金額。');return;}state.goal=value;if(persist()){renderHome();showToast(value>0?'存款目標已更新':'已取消存款目標');}});
  $('exportJson').addEventListener('click',exportJson); $('exportCsv').addEventListener('click',exportCsv); $('importFile').addEventListener('change',e=>handleImport(e.target.files[0]));
  $('clearAll').addEventListener('click',()=>{if(!confirm('確定清空這個瀏覽器中的全部帳本資料與存款目標？此操作無法復原，建議先下載備份。'))return;state={version:3,goal:0,records:[],categories:{income:[...INCOME_CATEGORIES],expense:[...EXPENSE_CATEGORIES]},categoryKeywords:{income:{},expense:{}}};if(persist()){renderAll();renderCategoryManager();renderCategoryOptions();$('goalInput').value='';showToast('本機帳本已清空');}});

  // PWA install support
  window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();deferredInstallPrompt=event;$('installButton').hidden=false;});
  $('installButton').addEventListener('click',async()=>{if(!deferredInstallPrompt){showToast('請使用瀏覽器選單中的「安裝應用程式」或「加入主畫面」。');return;}deferredInstallPrompt.prompt();await deferredInstallPrompt.userChoice;deferredInstallPrompt=null;$('installButton').hidden=true;});
  window.addEventListener('appinstalled',()=>{showToast('拾日帳本已安裝完成');$('installButton').hidden=true;});
  if('serviceWorker' in navigator && (location.protocol==='https:'||location.hostname==='localhost'||location.hostname==='127.0.0.1')){
    window.addEventListener('load',()=>navigator.serviceWorker.register('./service-worker.js').catch(err=>console.warn('Service worker registration failed',err)));
  }

  // Initial view
  $('dashboardMonth').value=currentMonth(); $('analysisMonth').value=currentMonth(); $('goalInput').value=state.goal||'';
  const date=new Date(); $('todayText').textContent=`${date.getFullYear()} 年 ${date.getMonth()+1} 月｜好好記錄，就是照顧未來的自己。`;
  renderAll();
  renderCategoryManager();
})();
