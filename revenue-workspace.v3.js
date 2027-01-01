
/* RM22 Revenue Recap Workspace
   Existing dailyValues remain as unallocated regional history.
   Per-location totals replace a legacy day's total only after every active
   location explicitly confirms that date, including an explicit zero.
*/
/* Ensure the external recap stylesheet is present before rendering. */
function rmInstallRevenueWorkspaceCss(){
  const existing=document.querySelector('link[href*="revenue-workspace.v2.css"]');
  if(existing)return;
  const link=document.createElement('link');
  link.rel='stylesheet';
  link.href='./revenue-workspace.v2.css?v=2';
  document.head.appendChild(link);
}

function rmRevenueLocationNames(){
  const rows=Array.isArray(state.bab4&&state.bab4.rows)?state.bab4.rows:[];
  const names=[];
  rows.forEach(r=>{
    const n=String(r&&r.lokasi||'').trim();
    if(n&&!names.some(x=>x.toLowerCase()===n.toLowerCase()))names.push(n);
  });
  return names.length?names:['Mall BTM','Bogor Junction'];
}

function rmParseRevenueAmount(rawValue){
  const raw=String(rawValue===undefined||rawValue===null?'':rawValue).trim();
  if(!raw)return 0;
  const digits=raw.replace(/rp\.?/gi,'').replace(/[^\d]/g,'');
  if(!digits)return 0;
  const amount=Number(digits);
  return Number.isFinite(amount)?Math.max(0,Math.round(amount)):0;
}

function rmFormatRevenueInput(value){
  return (Number(value)||0).toLocaleString('id-ID');
}

function rmEnsureDailyLocationData(){
  const b4=state.bab4;
  ensureDailyLength(b4);
  const days=Number(b4.daysInMonth)||31;
  if(!b4.dailyByLocation||typeof b4.dailyByLocation!=='object'||Array.isArray(b4.dailyByLocation))b4.dailyByLocation={};
  if(!b4.dailyLocationEntered||typeof b4.dailyLocationEntered!=='object'||Array.isArray(b4.dailyLocationEntered))b4.dailyLocationEntered={};
  if(!b4.dailyLocationSource||typeof b4.dailyLocationSource!=='object'||Array.isArray(b4.dailyLocationSource))b4.dailyLocationSource={};
  let migrated=false;

  const findMatchingKey=(object,loc)=>{
    const target=String(loc).trim().toLowerCase();
    return Object.keys(object).find(key=>String(key).trim().toLowerCase()===target);
  };

  rmRevenueLocationNames().forEach(loc=>{
    // Reuse previously saved arrays even when their location key had extra spaces/case differences.
    const dataKey=findMatchingKey(b4.dailyByLocation,loc);
    const enteredKey=findMatchingKey(b4.dailyLocationEntered,loc);
    const sourceKey=findMatchingKey(b4.dailyLocationSource,loc);
    if(!Array.isArray(b4.dailyByLocation[loc])){
      b4.dailyByLocation[loc]=dataKey?b4.dailyByLocation[dataKey].slice():[];
      if(dataKey)migrated=true;
    }
    if(!Array.isArray(b4.dailyLocationEntered[loc])){
      b4.dailyLocationEntered[loc]=enteredKey?b4.dailyLocationEntered[enteredKey].slice():[];
      if(enteredKey)migrated=true;
    }
    if(!Array.isArray(b4.dailyLocationSource[loc])){
      b4.dailyLocationSource[loc]=sourceKey?b4.dailyLocationSource[sourceKey].slice():[];
      if(sourceKey)migrated=true;
    }

    while(b4.dailyByLocation[loc].length<days)b4.dailyByLocation[loc].push(0);
    while(b4.dailyLocationEntered[loc].length<days)b4.dailyLocationEntered[loc].push(false);
    while(b4.dailyLocationSource[loc].length<days)b4.dailyLocationSource[loc].push('');
    if(b4.dailyByLocation[loc].length>days)b4.dailyByLocation[loc]=b4.dailyByLocation[loc].slice(0,days);
    if(b4.dailyLocationEntered[loc].length>days)b4.dailyLocationEntered[loc]=b4.dailyLocationEntered[loc].slice(0,days);
    if(b4.dailyLocationSource[loc].length>days)b4.dailyLocationSource[loc]=b4.dailyLocationSource[loc].slice(0,days);

    // Legacy location inputs may already have a saved amount but predate the
    // entered-flag/source fields. Infer a manual input from its non-zero value.
    for(let day=0;day<days;day++){
      const value=Number(b4.dailyByLocation[loc][day])||0;
      if(value>0 && b4.dailyLocationEntered[loc][day]!==true &&
         b4.dailyLocationSource[loc][day]!=='legacy-residual'){
        b4.dailyLocationEntered[loc][day]=true;
        if(!b4.dailyLocationSource[loc][day])b4.dailyLocationSource[loc][day]='manual';
        migrated=true;
      }
    }
  });

  // Persist the migration once; no report totals are erased or reset here.
  if(migrated)saveState();
}

function rmGetDailyLocationModel(){
  const b4=state.bab4||{};
  rmEnsureDailyLocationData();
  const locations=rmRevenueLocationNames();
  const days=Number(b4.daysInMonth)||31;
  // Grafik hanya memakai penjualan harian yang dicatat per lokasi. Data grafik manual lama tetap tersimpan, tetapi tidak lagi menjadi sumber grafik.
  const legacy=Array.from({length:days},()=>0);
  const totalsByDay=[],completeByDay=[],enteredByDay=[],branchTotals={};
  const derivedByDay=[],overLegacyByDay=[];
  locations.forEach(loc=>branchTotals[loc]=0);
  let legacyUnallocatedTotal=0,completeDays=0,pendingDays=0,changed=false;

  for(let day=0;day<days;day++){
    // Values tagged legacy-residual are calculated from the old regional daily total.
    // Recalculate them whenever the manually entered other location changes.
    const manualLocations=locations.filter(loc=>
      b4.dailyLocationEntered[loc][day]===true &&
      b4.dailyLocationSource[loc][day]!=='legacy-residual'
    );
    const autoLocations=locations.filter(loc=>
      b4.dailyLocationEntered[loc][day]===true &&
      b4.dailyLocationSource[loc][day]==='legacy-residual'
    );
    const missingLocations=locations.filter(loc=>
      b4.dailyLocationEntered[loc][day]!==true ||
      b4.dailyLocationSource[loc][day]==='legacy-residual'
    );

    let derived=false,overLegacy=false;
    if(locations.length===2 && manualLocations.length===1 && missingLocations.length===1 && legacy[day]>0){
      const missing=missingLocations[0];
      const manualTotal=Number(b4.dailyByLocation[manualLocations[0]][day])||0;
      const residual=legacy[day]-manualTotal;
      if(residual>=0){
        if(b4.dailyByLocation[missing][day]!==residual ||
           b4.dailyLocationEntered[missing][day]!==true ||
           b4.dailyLocationSource[missing][day]!=='legacy-residual'){
          b4.dailyByLocation[missing][day]=residual;
          b4.dailyLocationEntered[missing][day]=true;
          b4.dailyLocationSource[missing][day]='legacy-residual';
          changed=true;
        }
        derived=true;
      }else{
        // Never create a negative branch value. Leave the missing location for manual review.
        if(b4.dailyLocationSource[missing][day]==='legacy-residual'){
          b4.dailyByLocation[missing][day]=0;
          b4.dailyLocationEntered[missing][day]=false;
          b4.dailyLocationSource[missing][day]='';
          changed=true;
        }
        overLegacy=true;
      }
    }else if(autoLocations.length){
      // If the original regional daily amount or branch input was cleared,
      // remove the old computed residual so it cannot become stale.
      autoLocations.forEach(loc=>{
        b4.dailyByLocation[loc][day]=0;
        b4.dailyLocationEntered[loc][day]=false;
        b4.dailyLocationSource[loc][day]='';
        changed=true;
      });
    }

    const entered=locations.filter(loc=>b4.dailyLocationEntered[loc][day]===true);
    const complete=entered.length===locations.length;
    let branchSum=0;
    locations.forEach(loc=>{
      const v=Number(b4.dailyByLocation[loc][day])||0;
      branchSum+=v;
      if(b4.dailyLocationEntered[loc][day]===true)branchTotals[loc]+=v;
    });
    completeByDay[day]=complete;
    enteredByDay[day]=entered.length;
    derivedByDay[day]=derived;
    overLegacyByDay[day]=overLegacy;

    totalsByDay[day]=branchSum;
    if(complete){
      completeDays++;
    }else if(entered.length>0||overLegacy){
      pendingDays++;
    }
  }

  if(changed)saveState();
  const grandTotal=totalsByDay.reduce((a,b)=>a+(Number(b)||0),0);
  const lastInputDay=totalsByDay.reduce((last,v,i)=>(Number(v)||0)>0?i+1:last,0);
  return {
    locations,days,legacy,totalsByDay,completeByDay,enteredByDay,derivedByDay,overLegacyByDay,
    branchTotals,legacyUnallocatedTotal,completeDays,pendingDays,grandTotal,lastInputDay
  };
}

const rm22GetRevenueTotalsBeforeLocationRollup=getRevenueTotals;
getRevenueTotals=function(){
  const base=rm22GetRevenueTotalsBeforeLocationRollup();
  const model=rmGetDailyLocationModel();
  const cutoff=Math.max(1,Math.min(model.days,Math.max(Number(base.cutoffDay)||1,model.lastInputDay)));
  let dailyCutoffSum=0;
  for(let i=0;i<cutoff;i++)dailyCutoffSum+=Number(model.totalsByDay[i])||0;
  return Object.assign({},base,{
    dailyValues:model.totalsByDay.slice(),
    effectiveDailyValues:model.totalsByDay.slice(),
    dailySum:model.grandTotal,
    dailyCutoffSum:dailyCutoffSum,
    heroTotal:dailyCutoffSum>0?dailyCutoffSum:(Number(base.catGrand)||0),
    todayVal:Number(model.totalsByDay[cutoff-1])||0,
    cutoffDay:cutoff,
    locationDailyModel:model
  });
};

/* Feed the same effective daily totals into both Home and PDF cumulative charts. */
const rm22HomeChartBeforeLocationRollup=rmBuildHomeRevenueGraphSvg;
rmBuildHomeRevenueGraphSvg=function(){
  const b4=state.bab4;
  const original=Array.isArray(b4.dailyValues)?b4.dailyValues:null;
  const oldCompare=Array.isArray(b4.compareDailyValues)?b4.compareDailyValues:null;
  const oldShow=b4.showCompareLine;
  b4.dailyValues=getRevenueTotals().effectiveDailyValues.slice();
  b4.compareDailyValues=new Array(Number(b4.daysInMonth)||31).fill(0);
  b4.showCompareLine=false;
  try{return rm22HomeChartBeforeLocationRollup();}
  finally{
    if(original)b4.dailyValues=original;else delete b4.dailyValues;
    if(oldCompare)b4.compareDailyValues=oldCompare;else delete b4.compareDailyValues;
    b4.showCompareLine=oldShow;
  }
};
const rm22PdfChartBeforeLocationRollup=renderGrafikPendapatanToPNG;
renderGrafikPendapatanToPNG=function(){
  const b4=state.bab4;
  const original=Array.isArray(b4.dailyValues)?b4.dailyValues:null;
  const oldCompare=Array.isArray(b4.compareDailyValues)?b4.compareDailyValues:null;
  const oldShow=b4.showCompareLine;
  b4.dailyValues=getRevenueTotals().effectiveDailyValues.slice();
  b4.compareDailyValues=new Array(Number(b4.daysInMonth)||31).fill(0);
  b4.showCompareLine=false;
  try{return rm22PdfChartBeforeLocationRollup();}
  finally{
    if(original)b4.dailyValues=original;else delete b4.dailyValues;
    if(oldCompare)b4.compareDailyValues=oldCompare;else delete b4.compareDailyValues;
    b4.showCompareLine=oldShow;
  }
};

function rmSetLocationDaily(loc,idx,rawValue){
  rmEnsureDailyLocationData();
  const b4=state.bab4,day=Number(idx),name=String(loc||'');
  if(!b4.dailyByLocation[name]||day<0||day>=b4.daysInMonth)return;
  const raw=String(rawValue===undefined?'':rawValue).trim();
  if(raw===''){
    b4.dailyByLocation[name][day]=0;
    b4.dailyLocationEntered[name][day]=false;
    b4.dailyLocationSource[name][day]='';
  }else{
    b4.dailyByLocation[name][day]=rmParseRevenueAmount(raw);
    b4.dailyLocationEntered[name][day]=true;
    b4.dailyLocationSource[name][day]='manual';
  }
  saveState();
  renderPreview();
  if((activeTab==='revenue'||activeTab==='bab4')&&viewMode==='editor')renderEditor();
}

function rmPeriodOptionsHtml(){
  const items=Array.isArray(periodList)?periodList.slice():[];
  if(!items.some(p=>(p.periodKey||p.key)===currentPeriodKey)){
    items.unshift({periodKey:currentPeriodKey,monthLabel:(state.bab4&&state.bab4.monthLabel)||currentPeriodKey});
  }
  items.sort((a,b)=>String(b.periodKey||b.key||'').localeCompare(String(a.periodKey||a.key||'')));
  return items.map(p=>{
    const key=p.periodKey||p.key||'';
    const label=p.monthLabel||p.periodeText||key;
    return '<option value="'+esc(key)+'"'+(key===currentPeriodKey?' selected':'')+'>'+esc(label)+'</option>';
  }).join('');
}

async function rmSelectRevenuePeriod(key){
  if(!key||key===currentPeriodKey)return;
  if(!IS_GAS){
    showToast('Pemilihan bulan memerlukan koneksi Google Sheets.','info');
    return;
  }
  await onCloudPeriodSelected(key);
  switchTab('revenue');
}

function rmRevenueMonthName(){
  return String(state.bab4&&state.bab4.monthLabel||'Periode aktif');
}

function rmRevenueDailyStatusHtml(model,day){
  if(model.overLegacyByDay&&model.overLegacyByDay[day])return '<span class="rm-rev-status pending">Input lokasi melebihi total lama · cek angka</span>';
  if(model.completeByDay[day]&&model.derivedByDay&&model.derivedByDay[day])return '<span class="rm-rev-status complete">Mall BTM disinkronkan dari total lama</span>';
  if(model.completeByDay[day])return '<span class="rm-rev-status complete">Lengkap '+model.locations.length+'/'+model.locations.length+'</span>';
  const entered=model.enteredByDay[day]||0;
  if(entered>0){
    const missing=model.locations.filter(loc=>!state.bab4.dailyLocationEntered[loc]||state.bab4.dailyLocationEntered[loc][day]!==true);
    return '<span class="rm-rev-status pending">Menunggu '+missing.map(esc).join(', ')+'</span>';
  }
  if(model.legacy[day]>0)return '<span class="rm-rev-status legacy">Total regional lama</span>';
  return '<span class="rm-rev-status empty">Belum diinput</span>';
}

function rmRevenueDailyRowsHtml(model){
  const b4=state.bab4||{};
  const month=parseMonthYearFromLabel(b4.monthLabel||'');
  let html='';
  for(let day=0;day<model.days;day++){
    const cells=model.locations.map(loc=>{
      const arg=JSON.stringify(loc).replace(/"/g,'&quot;');
      const entered=!!(b4.dailyLocationEntered[loc]&&b4.dailyLocationEntered[loc][day]===true);
      const value=entered?rmFormatRevenueInput((b4.dailyByLocation[loc]||[])[day]):'';
      return '<td><input class="rm-revenue-day-input" type="text" inputmode="decimal" autocomplete="off" placeholder="—" value="'+esc(value)+'" onchange="rmSetLocationDaily('+arg+','+day+',this.value)" aria-label="'+esc(loc)+' tanggal '+(day+1)+'" /></td>';
    }).join('');
    const weekday=new Date(month.year,month.monthIdx,day+1).toLocaleDateString('id-ID',{weekday:'short'});
    const legacyNote=(model.overLegacyByDay&&model.overLegacyByDay[day])
      ? '<div class="rm-revenue-legacy-note warning">Input lokasi melebihi total regional lama '+formatRp(model.legacy[day])+'. Periksa kedua nominal sebelum menyimpan.</div>'
      : ((model.completeByDay[day]&&model.derivedByDay&&model.derivedByDay[day])
        ? '<div class="rm-revenue-legacy-note">Nilai Mall BTM dihitung otomatis dari total regional lama dikurangi Bogor Junction.</div>'
        : ((!model.completeByDay[day]&&model.legacy[day]>0)
          ? '<div class="rm-revenue-legacy-note">Total regional lama '+formatRp(model.legacy[day])+' masih dipakai sampai data lokasi lengkap.</div>'
          : ''));
    html+='<tr><td class="rm-revenue-day-cell"><strong>'+(day+1)+'</strong><span>'+esc(weekday)+'</span></td>'+cells+
      '<td class="rm-revenue-total-cell"><strong>'+formatRp(model.totalsByDay[day]||0)+'</strong>'+rmRevenueDailyStatusHtml(model,day)+legacyNote+'</td></tr>';
  }
  return html;
}

function rmRevenueAnalysis(model,rev){
  const b4=state.bab4||{};
  const values=model.totalsByDay.map(v=>Number(v)||0);
  const cutoff=Math.max(1,Math.min(model.days,Number(rev.cutoffDay)||model.days));
  const active=values.slice(0,cutoff).map((v,i)=>({day:i+1,value:v})).filter(x=>x.value>0);
  const top=active.slice().sort((a,b)=>b.value-a.value)[0];
  const current7=values.slice(Math.max(0,cutoff-7),cutoff).reduce((a,b)=>a+b,0);
  const previous7=values.slice(Math.max(0,cutoff-14),Math.max(0,cutoff-7)).reduce((a,b)=>a+b,0);
  const has7=previous7>0&&current7>0;
  const trend=has7?((current7-previous7)/previous7)*100:0;
  const month=parseMonthYearFromLabel(b4.monthLabel||'');
  let wdSum=0,wdCount=0,weSum=0,weCount=0;
  active.forEach(x=>{
    const dayType=new Date(month.year,month.monthIdx,x.day).getDay();
    if(dayType===0||dayType===6){weSum+=x.value;weCount++;}
    else{wdSum+=x.value;wdCount++;}
  });
  const wdAvg=wdCount?wdSum/wdCount:0;
  const weAvg=weCount?weSum/weCount:0;
  let recommendation='Data belum cukup untuk rekomendasi yang kuat. Lengkapi input harian kedua lokasi terlebih dahulu.';
  if(active.length>=5){
    if(has7&&trend<=-10)recommendation='Pendapatan 7 hari terakhir melemah '+Math.abs(trend).toFixed(1).replace('.',',')+'%. Uji promo terbatas pada hari dengan omzet rendah, misalnya bundling permainan atau bonus tiket, lalu evaluasi hasilnya.';
    else if(wdCount>=2&&weCount>=2&&weAvg>wdAvg*1.2)recommendation='Rata-rata akhir pekan lebih tinggi. Uji promo weekday (Selasa–Kamis) berupa bundling permainan atau bonus tiket dengan batas waktu selama 2 minggu.';
    else if(wdCount>=2&&weCount>=2&&wdAvg>weAvg*1.2)recommendation='Rata-rata hari kerja lebih kuat. Uji paket keluarga atau add-on akhir pekan untuk mengangkat hari yang relatif lebih sepi.';
    else if(has7&&trend>=10)recommendation='Pendapatan 7 hari terakhir naik '+trend.toFixed(1).replace('.',',')+'%. Pertahankan mekanisme promo yang berjalan dan uji add-on kecil pada hari dengan omzet tertinggi.';
    else recommendation='Belum terlihat perbedaan kuat antarhari. Uji satu promo kecil pada 1–2 hari beromzet terendah dan bandingkan hasilnya dengan minggu sebelumnya.';
  }
  return {activeDays:active.length,top,current7,previous7,has7,trend,wdAvg,weAvg,wdCount,weCount,recommendation};
}

function rmRevenueComparisonHtml(rev){
  const b4=state.bab4||{};
  const cutoff=Math.max(1,Number(rev.cutoffDay)||1);
  const current=Number(rev.dailyCutoffSum)||0;
  let previous=Number(rev.compareCutoff)||0;
  if(previous<=0){
    const arr=Array.isArray(b4.compareDailyValues)?b4.compareDailyValues:[];
    for(let i=0;i<Math.min(cutoff,arr.length);i++)previous+=Number(arr[i])||0;
  }
  if(previous<=0&&cutoff>=(Number(rev.daysInMonth)||31))previous=Number(b4.compareMonthTotal)||Number(rev.compareMonth)||0;
  if(previous<=0||current<=0)return '<div class="rm-revenue-period-compare muted">Data pembanding pada tanggal yang sama belum tersedia.</div>';
  const pct=((current-previous)/previous)*100;
  const up=pct>=0;
  return '<div class="rm-revenue-period-compare '+(up?'up':'down')+'"><span class="rm-revenue-period-change">'+(up?'↑ +':'↓ −')+Math.abs(pct).toFixed(1).replace('.',',')+'%</span><span>vs '+esc(b4.compareLabel||'bulan sebelumnya')+' · s/d tgl '+cutoff+'</span><small>'+formatRp(previous)+' pada tanggal yang sama</small></div>';
}

function rmCopyRevenueWhatsApp(){
  const rev=getRevenueTotals();
  const model=rmGetDailyLocationModel();
  const analysis=rmRevenueAnalysis(model,rev);
  const lines=['*REKAP PENDAPATAN REGIONAL*','Periode: '+rmRevenueMonthName(),'Grand Total: *'+formatRp(model.grandTotal)+'*',''];
  model.locations.forEach(loc=>lines.push('*'+loc+':* '+formatRp(model.branchTotals[loc]||0)));
  lines.push('');
  lines.push('*Rincian kategori Bab 4:*');
  lines.push('- GM: '+formatRp(rev.gm));
  lines.push('- JnF: '+formatRp(rev.jnf));
  lines.push('- Aqua Park: '+formatRp(rev.aqua));
  lines.push('- Coin: '+formatRp(rev.coin));
  if(model.legacyUnallocatedTotal>0)lines.push('*Data regional lama belum dialokasikan per lokasi:* '+formatRp(model.legacyUnallocatedTotal));
  lines.push('','*Rekap harian:*');
  for(let day=0;day<model.days;day++){
    const legacyUsed=!model.completeByDay[day]&&(model.legacy[day]||0)>0;
    const has=model.completeByDay[day]||model.enteredByDay[day]>0||legacyUsed;
    if(!has)continue;
    const parts=model.locations.map(loc=>{
      const entered=state.bab4.dailyLocationEntered[loc]&&state.bab4.dailyLocationEntered[loc][day];
      return loc+': '+(entered?formatRp(state.bab4.dailyByLocation[loc][day]):'belum konfirmasi');
    });
    if(legacyUsed)parts.push('Regional lama: '+formatRp(model.legacy[day]));
    lines.push((day+1)+' '+parts.join(' | ')+' | Total: '+formatRp(model.totalsByDay[day]));
  }
  lines.push('','Tren mingguan: '+(analysis.has7?(analysis.trend>=0?'naik ':'turun ')+Math.abs(analysis.trend).toFixed(1)+'%':'data belum cukup'));
  const text=lines.join('\n');
  const fallback=()=>{
    const ta=document.createElement('textarea');ta.value=text;ta.style.position='fixed';ta.style.opacity='0';
    document.body.appendChild(ta);ta.select();
    try{document.execCommand('copy');showToast('Rekap pendapatan disalin untuk WhatsApp.');}
    catch(e){showToast('Gagal menyalin rekap: '+e.message,'error');}
    ta.remove();
  };
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(text).then(()=>showToast('Rekap pendapatan disalin untuk WhatsApp.')).catch(fallback);
  else fallback();
}

function rmCsvCell(value){
  return '"'+String(value===null||value===undefined?'':value).replace(/"/g,'""')+'"';
}
function rmDownloadCsv(filename,rows){
  const csv='\uFEFF'+rows.map(row=>row.map(rmCsvCell).join(';')).join('\r\n');
  const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'});
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;link.download=filename;document.body.appendChild(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  showToast('File '+filename+' berhasil disiapkan.');
}
function rmExportRevenueCSV(mode){
  const rev=getRevenueTotals();
  const model=rmGetDailyLocationModel();
  const month=rmRevenueMonthName().replace(/[^A-Za-z0-9_-]+/g,'_');
  if(mode==='daily'){
    const rows=[['Tanggal'].concat(model.locations).concat(['Regional lama belum dialokasikan','Grand Total Harian','Status'])];
    for(let day=0;day<model.days;day++){
      const locationValues=model.locations.map(loc=>{
        const entered=state.bab4.dailyLocationEntered[loc]&&state.bab4.dailyLocationEntered[loc][day];
        return entered?(Number(state.bab4.dailyByLocation[loc][day])||0):'';
      });
      const status=model.completeByDay[day]?'Lengkap per lokasi':(model.enteredByDay[day]?'Menunggu konfirmasi':'Total regional lama / belum diinput');
      rows.push(['Tgl '+(day+1)].concat(locationValues).concat([
        !model.completeByDay[day]?(model.legacy[day]||0):0,
        model.totalsByDay[day]||0,status
      ]));
    }
    rmDownloadCsv('Pendapatan_Harian_'+month+'.csv',rows);
  }else{
    const rows=[['Jenis','Lokasi / Keterangan','Nominal']];
    model.locations.forEach(loc=>rows.push(['Pendapatan lokasi',loc,model.branchTotals[loc]||0]));
    rows.push(['Data lama','Belum dialokasikan',model.legacyUnallocatedTotal]);
    rows.push(['Grand Total','Regional',model.grandTotal]);
    rows.push(['Kategori','GM',rev.gm],['Kategori','JnF',rev.jnf],['Kategori','Aqua Park',rev.aqua],['Kategori','Coin',rev.coin]);
    rows.push(['Pembanding',String(state.bab4.compareLabel||'Bulan lalu'),rev.compareMonth]);
    rmDownloadCsv('Pendapatan_Bulanan_'+month+'.csv',rows);
  }
}

function rmRenderLocationDailyInputPanel(){
  const model=rmGetDailyLocationModel();
  const headers=model.locations.map(loc=>'<th>'+esc(loc)+'</th>').join('');
  const rows=rmRevenueDailyRowsHtml(model);
  const pending=model.pendingDays?'<div class="rm-revenue-notice pending">'+model.pendingDays+' tanggal belum dikonfirmasi semua lokasi. Isi nominal 0 jika cabang tidak ada penjualan.</div>':'';
  const legacy=model.legacyUnallocatedTotal>0?'<div class="rm-revenue-notice legacy">Data harian regional lama yang belum dibagi per lokasi: '+formatRp(model.legacyUnallocatedTotal)+'. Nilai ini tetap aman sebagai Grand Total sampai semua lokasi per tanggal dikonfirmasi.</div>':'';
  return '<section id="rm-location-daily-work-panel" class="rm-revenue-panel rm-work-daily-panel">'+
    '<div class="rm-revenue-section-head"><div><span class="rm-revenue-kicker">INPUT HARIAN PER LOKASI</span><h2>Penjualan harian Mall BTM & Bogor Junction</h2><p>Isi nominal masing-masing lokasi pada tanggal yang sama. Bila tidak ada penjualan, masukkan 0. Grand Total harian dihitung setelah semua lokasi dikonfirmasi.</p></div><span class="rm-revenue-section-meta">'+model.locations.length+' lokasi</span></div>'+
    pending+legacy+
    '<div class="rm-revenue-table-wrap"><table class="rm-revenue-table"><thead><tr><th>Tgl</th>'+headers+'<th>Grand Total Harian</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+
    '<div class="rm-revenue-input-foot">Data regional lama tidak dihapus atau dipindahkan sepihak. Saat seluruh lokasi untuk satu tanggal sudah diisi, jumlah lokasi menggantikan total lama pada tanggal itu sehingga tidak terjadi hitung ganda.</div>'+
    '</section>';
}

function rmRenderRevenuePage(){
  rmInstallRevenueWorkspaceCss();
  const rev=getRevenueTotals();
  const model=rmGetDailyLocationModel();
  const total=Number(rev.dailySum)||0;
  const analysis=rmRevenueAnalysis(model,rev);
  const categories=[['GM',rev.gm],['JnF',rev.jnf],['Aqua Park',rev.aqua],['Coin',rev.coin]].filter(x=>Number(x[1])>0);
  const branchCards=model.locations.map(loc=>
    '<div class="rm-revenue-branch"><div class="rm-revenue-branch-name">'+esc(loc)+'</div><div class="rm-revenue-branch-value">'+formatRp(model.branchTotals[loc]||0)+'</div><div class="rm-revenue-branch-note">Total dari tanggal yang sudah dikonfirmasi semua lokasi</div></div>'
  ).join('');
  const pending=model.pendingDays?'<div class="rm-revenue-notice pending">'+model.pendingDays+' tanggal masih menunggu konfirmasi semua lokasi. Input lokasi dapat dilengkapi di Bab 4.</div>':'';
  const legacy=model.legacyUnallocatedTotal>0?'<div class="rm-revenue-notice legacy">'+formatRp(model.legacyUnallocatedTotal)+' masih berupa total regional lama yang belum dibagi per lokasi. Angka ini tetap masuk Grand Total dan tidak hilang.</div>':'';
  const catText=categories.length?categories.map(x=>x[0]+' '+formatCompactRp(x[1])).join(' · '):'Belum ada rincian kategori cabang';
  const trend=analysis.has7
    ? '<span class="rm-revenue-trend-badge '+(analysis.trend>=0?'up':'down')+'">'+(analysis.trend>=0?'↑ ':'↓ ')+Math.abs(analysis.trend).toFixed(1).replace('.',',')+'% · 7 hari vs 7 hari sebelumnya</span>'
    : '<span class="rm-revenue-trend-badge muted">Perlu data 14 hari untuk tren mingguan</span>';
  return '<div class="rm-revenue-page">'+
    '<div class="rm-revenue-page-head"><div><button type="button" class="rm-back-button" onclick="switchTab(\'home\')">← Kembali ke Home</button><div class="rm-revenue-kicker" style="margin-top:14px">REGIONAL MANAGER · REKAP OPERASIONAL</div><h1>Rekap Pendapatan</h1><p>Ringkasan penjualan semua lokasi pada periode terpilih.</p></div>'+
    '<label class="rm-revenue-period-select"><span>Periode tersedia</span><select onchange="rmSelectRevenuePeriod(this.value)">'+rmPeriodOptionsHtml()+'</select></label></div>'+
    '<section class="rm-revenue-hero"><div class="rm-revenue-kicker">GRAND TOTAL REGIONAL · '+esc(rmRevenueMonthName()).toUpperCase()+'</div><div class="rm-revenue-grand">'+formatRp(total>0?total:(Number(rev.catGrand)||0))+'</div><div class="rm-revenue-hero-sub">'+(total>0?'Total input harian gabungan seluruh lokasi':'Belum ada input harian; total kategori Bab 4 ditampilkan sebagai referensi')+'</div>'+rmRevenueComparisonHtml(rev)+
      '<div class="rm-revenue-hero-actions"><button type="button" onclick="rmCopyRevenueWhatsApp()">Salin rekap WhatsApp</button><button type="button" onclick="rmExportRevenueCSV(\'daily\')">Export harian CSV</button><button type="button" onclick="rmExportRevenueCSV(\'monthly\')">Export bulanan CSV</button><button type="button" onclick="switchTab(\'bab4\')">Kelola input harian</button></div></section>'+
    '<section class="rm-revenue-branch-grid">'+branchCards+'</section>'+
    '<section class="rm-revenue-panel"><div class="rm-revenue-section-head"><div><span class="rm-revenue-kicker">GRAFIK KUMULATIF</span><h2>Pergerakan pendapatan</h2></div><span class="rm-revenue-section-meta">'+esc(rmRevenueMonthName())+'</span></div><div class="rm-revenue-chart-wrap">'+rmBuildHomeRevenueGraphSvg()+'</div><div class="rm-revenue-chart-legend"><span><i class="current"></i> Bulan berjalan</span><span><i class="compare"></i> Bulan pembanding</span></div>'+legacy+'</section>'+
    '<section class="rm-revenue-panel"><div class="rm-revenue-section-head"><div><span class="rm-revenue-kicker">STATUS INPUT LOKASI</span><h2>Kelengkapan penjualan harian</h2><p>'+model.completeDays+' tanggal sudah dikonfirmasi oleh semua lokasi. '+model.pendingDays+' tanggal masih menunggu input lokasi.</p></div></div>'+pending+
      '<div class="rm-revenue-input-foot">Input dan koreksi penjualan harian dilakukan di halaman kerja Bab 4. Halaman ini khusus untuk rekap, analisis, dan ekspor.</div></section>'+
    '<section class="rm-revenue-analysis-grid"><div class="rm-revenue-panel"><div class="rm-revenue-kicker">ANALISIS TREN</div><h2>Performa bulan berjalan</h2>'+trend+
      '<div class="rm-revenue-analysis-stats"><div><small>Hari berpendapatan</small><strong>'+analysis.activeDays+'</strong></div><div><small>Hari tertinggi</small><strong>'+(analysis.top?'Tgl '+analysis.top.day:'—')+'</strong></div><div><small>Nilai tertinggi</small><strong>'+(analysis.top?formatCompactRp(analysis.top.value):'—')+'</strong></div></div>'+
      '<div class="rm-revenue-analysis-note">Rincian kategori Bab 4: '+esc(catText)+'. '+(model.pendingDays?'Sebagian input lokasi belum final.':'Input lokasi yang terkonfirmasi sudah dapat dijumlahkan.')+'</div></div>'+
      '<div class="rm-revenue-panel rm-revenue-recommendation"><div class="rm-revenue-kicker">SARAN PROMO BERDASARKAN DATA</div><h2>Rekomendasi tren</h2><p>'+esc(analysis.recommendation)+'</p><small>Analisis berdasarkan data yang sudah diinput, bukan prediksi penjualan.</small></div></section>'+
    '<div class="rm-revenue-footer">Regional Manager 22 · '+esc(rmRevenueMonthName())+'</div></div>';
}


function rmInstallRevenueWorkspace(){
  rmInstallRevenueWorkspaceCss();
  // The old standalone chart-input and comparison tabs are retired. Keep only branch metadata/settings.
  const oldOpenRevenueInputModal=openRevInputModal;
  openRevInputModal=function(){revModalTab='tampilan';oldOpenRevenueInputModal('tampilan');};
  const tabs=document.getElementById('rev-modal-tabs');
  if(tabs)tabs.style.display='none';
  const oldRenderEditor=renderEditor;
  renderEditor=function(){
    if(activeTab==='revenue'){
      const el=document.getElementById('editor-content');
      if(el)el.innerHTML=rmRenderRevenuePage();
      rmUpdateDock();
      return;
    }
    oldRenderEditor();
    if(activeTab==='bab4'){
      const el=document.getElementById('editor-content');
      if(el&&!el.querySelector('#rm-location-daily-work-panel')){
        el.insertAdjacentHTML('beforeend',rmRenderLocationDailyInputPanel());
      }
    }
  };
  const oldNav=rmNav;
  rmNav=function(target){
    if(target==='revenue'){rmOpenRevenue();return;}
    return oldNav(target);
  };
  rmOpenRevenue=function(){rmRevenueReturnTarget='home';switchTab('revenue');};
  const oldBack=rmGoBack;
  rmGoBack=function(){
    if(viewMode==='preview'){setViewMode('editor');return;}
    if(activeTab==='revenue'){switchTab('home');return;}
    return oldBack();
  };
}
rmInstallRevenueWorkspace();
