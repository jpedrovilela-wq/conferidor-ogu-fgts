if(typeof importScripts==='function')importScripts('ibge-municipios.js');
const HEADERS=['rcb_01_dt_referencia','rcb_02_dt_geracao','rcb_04_cod_ibge','rcb_05_região','rcb_06_uf_imovel','rcb_07_sg_uf_imovel','rcb_08_no_municipio_imovel','rcb_09_sg_sexo','rcb_10_vr_renda_familiar_comprovada','rcb_11_pc_renda_informal','rcb_12_vr_avaliacao_terreno','rcb_13_faixa_renda','rcb_14_pc_taxa_juros_nominal_inicial','rcb_15_vr_financiamento','rcb_16_vr_recurso_proprio','rcb_18_vr_investimento','rcb_19_dt_assinatura','rcb_20_pz_financiamento'];
const STATES={ACRE:['AC','N','Norte'],ALAGOAS:['AL','NE','Nordeste'],AMAPA:['AP','N','Norte'],AMAZONAS:['AM','N','Norte'],BAHIA:['BA','NE','Nordeste'],CEARA:['CE','NE','Nordeste'],'DISTRITO FEDERAL':['DF','CO','Centro-Oeste'],'ESPIRITO SANTO':['ES','SE','Sudeste'],GOIAS:['GO','CO','Centro-Oeste'],MARANHAO:['MA','NE','Nordeste'],'MATO GROSSO':['MT','CO','Centro-Oeste'],'MATO GROSSO DO SUL':['MS','CO','Centro-Oeste'],'MINAS GERAIS':['MG','SE','Sudeste'],PARA:['PA','N','Norte'],PARAIBA:['PB','NE','Nordeste'],PARANA:['PR','S','Sul'],PERNAMBUCO:['PE','NE','Nordeste'],PIAUI:['PI','NE','Nordeste'],'RIO DE JANEIRO':['RJ','SE','Sudeste'],'RIO GRANDE DO NORTE':['RN','NE','Nordeste'],'RIO GRANDE DO SUL':['RS','S','Sul'],RONDONIA:['RO','N','Norte'],RORAIMA:['RR','N','Norte'],'SANTA CATARINA':['SC','S','Sul'],'SAO PAULO':['SP','SE','Sudeste'],SERGIPE:['SE','NE','Nordeste'],TOCANTINS:['TO','N','Norte']};
const FTP_COLUMNS = [
  'DT_REFERENCIA', 'DT_REMESSA', 'CO_MUNICIPIO_IBGE', null, null, 'SG_UF_IMOVEL',
  'NO_MUNICIPIO_IMOVEL', 'SG_SEXO', 'VR_RENDA_FAMILIAR_COMPROVADA',
  'PC_RENDA_INFORMAL', 'VR_AVALIACAO_TERRENO', 'FAIXA_RENDA',
  'PC_TAXA_JUROS_NOMINAL_INICIAL', 'VR_EVENTO', 'VR_RECURSO_PROPRIO',
  'VR_INVESTIMENTO', 'DT_EVENTO', 'PZ_FINANCIAMENTO'
];
const FTP_CPF = 'NU_CPF_CNPJ_MUTUARIO';
const STATES_BY_SIGLA = new Map(Object.entries(STATES).map(([name, [sigla, , region]]) =>
  [sigla, {name, region}]
));

function ftpColumns(headers) {
  const missing = FTP_COLUMNS.filter(name => name && !headers.includes(name));
  if (missing.length) throw new Error('Cabeçalhos obrigatórios ausentes: ' + missing.join(', '));
  return [...FTP_COLUMNS, FTP_CPF].map(name => headers.indexOf(name));
}

function ftpRow(cells, indexes) {
  const row = indexes.map(index => cells[index] ?? '');
  const state = STATES_BY_SIGLA.get(norm(row[5]));
  row[3] = state?.region ?? '';
  row[4] = state?.name ?? '';
  return row;
}

async function fileDecoder(file, checkCpf) {
  if (checkCpf && typeof file.slice === 'function') {
    const sample = await file.slice(0, 256 * 1024).arrayBuffer();
    try {
      new TextDecoder('utf-8', {fatal: true}).decode(sample, {stream: true});
    } catch {
      return new TextDecoder('windows-1252');
    }
  }
  return new TextDecoder('utf-8');
}

const clean=v=>String(v??'').trim();
const norm=v=>clean(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
const municipality=v=>norm(v).replace(/[^A-Z0-9]+/g,' ').trim();
function number(value){const text=clean(value).replace(/\s/g,'');if(!text)return null;const comma=text.lastIndexOf(','),dot=text.lastIndexOf('.');let n=text;if(comma>=0&&dot>=0)n=comma>dot?text.replace(/\./g,'').replace(',','.'):text.replace(/,/g,'');else if(comma>=0)n=text.replace(',','.');else if(/^-?\d{1,3}(?:\.\d{3})+$/.test(text))n=text.replace(/\./g,'');const result=Number(n);return Number.isFinite(result)?result:NaN;}
function date(value){const m=clean(value).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);if(!m)return null;const d=new Date(+m[3],+m[2]-1,+m[1]);return d.getFullYear()===+m[3]&&d.getMonth()===+m[2]-1&&d.getDate()===+m[1]?d:null;}
function parser(onRow, delimiter) {
  let field = '', row = [], quoted = false, afterQuote = false, skipLf = false;
  return {
    push(chunk) {
      for (const c of chunk) {
        if (skipLf) {
          skipLf = false;
          if (c === '\n') continue;
        }
        if (afterQuote) {
          afterQuote = false;
          if (c === '"') {
            field += '"';
            continue;
          }
          quoted = false;
        }
        if (c === '"') {
          if (quoted) afterQuote = true;
          else quoted = true;
        } else if (!quoted && c === delimiter) {
          row.push(field);
          field = '';
        } else if (!quoted && (c === '\r' || c === '\n')) {
          row.push(field);
          onRow(row);
          row = [];
          field = '';
          skipLf = c === '\r';
        } else {
          field += c;
        }
      }
    },
    end() {
      if (field.length || row.length) onRow([...row, field]);
    }
  };
}

function ftpDelimiter(header) {
  return [';', '\t', ','].map(delimiter => {
    let matches = 0;
    const candidate = parser(cells => {
      const names = cells.map(norm);
      matches = [...HEADERS, ...FTP_COLUMNS.filter(Boolean), FTP_CPF].filter(name => names.includes(norm(name))).length;
    }, delimiter);
    candidate.push(header);
    candidate.end();
    return { delimiter, matches };
  }).sort((a, b) => b.matches - a.matches)[0].delimiter;
}

function cpfColumn(headers) {
  const candidates = headers.flatMap((header, index) =>
    /(?:^|[^A-Z0-9])CPF(?:$|[^A-Z0-9])|^(?:NU|NR|NUMERO)CPF$/.test(header) ? [index] : []
  );
  if (!candidates.length) throw new Error('Cabeçalho obrigatório ausente: CPF.');
  if (candidates.length > 1) throw new Error('Foi encontrada mais de uma coluna de CPF. Mantenha apenas a coluna de CPF da contratação.');
  return candidates[0];
}
self.onmessage=async event=>{if(event.data.type!=='process')return;try{const {file,checkCpf}=event.data,rows=[],summary={};
const seenCpf = checkCpf ? new Map() : null;
let cpfIndex, ftpIndexes;let headerMap,records=0,impeditivos=0,atencoes=0,firstReference='',currentLine=0;
const add=(cells,rule,level,actual,expected)=>{const get=h=>cells[headerMap[h]]??'';rows.push([currentLine,rule,level,actual??'',expected??'',clean(get(HEADERS[6])),clean(get(HEADERS[5])),clean(get(HEADERS[0]))]);summary[`${rule}|${level}`]=(summary[`${rule}|${level}`]||0)+1;if(level==='IMPEDITIVO')impeditivos++;else atencoes++;};
function checkDuplicateCpf(cells, line) {
  const raw = clean(cells[cpfIndex]);
  const digits = raw.replace(/[.\s-]/g, '');
  const cpf = ftpIndexes && /^\d{1,11}$/.test(raw) ? digits.padStart(11, '0') : digits;
  if (!/^\d{11}$/.test(cpf) || /^0{11}$/.test(cpf)) return;
  const metadata = [6, 5, 0].map(i => clean(cells[headerMap[HEADERS[i]]]));
  const first = seenCpf.get(cpf);
  if (!first) {
    seenCpf.set(cpf, {line, metadata});
    return;
  }

  const rule = 'CPF duplicado no arquivo.';
  const level = 'IMPEDITIVO';
  const log = (rowLine, values, otherLine) => {
    rows.push([rowLine, rule, level, `Também consta na linha ${otherLine}`, 'CPF único no arquivo.', ...values]);
    const key = `${rule}|${level}`;
    summary[key] = (summary[key] || 0) + 1;
    impeditivos++;
  };
  if (first.metadata) {
    log(first.line, first.metadata, line);
    delete first.metadata;
  }
  log(line, metadata, first.line);
}

const check=(cells,line)=>{records++;currentLine=line;if (seenCpf) checkDuplicateCpf(cells, line);const get=h=>cells[headerMap[h]]??'';const ref=date(get(HEADERS[0])),generation=date(get(HEADERS[1])),ibge=clean(get(HEADERS[2])).replace(/\D/g,'');
if(!ref)add(cells,'Data de Referência deve estar no formato DD/MM/AAAA e representar data válida.','IMPEDITIVO',get(HEADERS[0]),'DD/MM/AAAA.');else if(!firstReference)firstReference=clean(get(HEADERS[0]));
if(!generation)add(cells,'Data de Geração deve estar no formato DD/MM/AAAA e representar data válida.','IMPEDITIVO',get(HEADERS[1]),'DD/MM/AAAA.');else if(ref&&generation>new Date())add(cells,'Data de Geração não pode estar no futuro.','ATENÇÃO',get(HEADERS[1]),'Data até hoje.');
if(!/^\d{6}$/.test(ibge))add(cells,'Código IBGE deve possuir 6 dígitos numéricos.','IMPEDITIVO',get(HEADERS[2]),'Código IBGE municipal de 6 dígitos.');else{const official=typeof IBGE_MUNICIPIOS!=='undefined'?IBGE_MUNICIPIOS[ibge]:null;if(!official)add(cells,'Código IBGE não foi localizado na base territorial DTB 2024.','IMPEDITIVO',ibge,'Código municipal existente na DTB 2024.');else{if(municipality(get(HEADERS[6]))!==municipality(official[0]))add(cells,'Município não corresponde ao Código IBGE.','IMPEDITIVO',get(HEADERS[6]),official[0]);if(norm(get(HEADERS[5]))!==official[1])add(cells,'Sigla da UF não corresponde ao Código IBGE.','IMPEDITIVO',get(HEADERS[5]),official[1]);}}
const state=STATES[norm(get(HEADERS[4]))];if(!state)add(cells,'UF do imóvel fora da lista de estados permitidos.','IMPEDITIVO',get(HEADERS[4]),'Nome de uma UF brasileira.');else{if(norm(get(HEADERS[5]))!==state[0])add(cells,'Sigla da UF não corresponde à UF do imóvel.','IMPEDITIVO',get(HEADERS[5]),state[0]);if(norm(get(HEADERS[3]))!==norm(state[2]))add(cells,'Região não corresponde à UF do imóvel.','IMPEDITIVO',get(HEADERS[3]),state[2]);}
if(!['M','F'].includes(norm(get(HEADERS[7]))))add(cells,'Sigla do Sexo deve ser M ou F.','IMPEDITIVO',get(HEADERS[7]),'M ou F.');
const monetary=[[HEADERS[8],'Valor da Renda Familiar Comprovada'],[HEADERS[10],'Valor de Avaliação do Terreno'],[HEADERS[13],'Valor do Financiamento'],[HEADERS[14],'Valor de Recursos Próprios'],[HEADERS[15],'Valor do Investimento']];const values={};monetary.forEach(([h,label])=>{const v=values[h]=number(get(h));if(!Number.isFinite(v)||v<0)add(cells,`${label} deve ser numérico e não negativo.`,'IMPEDITIVO',get(h),'Valor numérico maior ou igual a zero.');});
const informal=number(get(HEADERS[9])),interest=number(get(HEADERS[12]));if(!Number.isFinite(informal)||informal<0||informal>1000)add(cells,'Percentual de Renda Informal deve estar entre 0 e 1000.','IMPEDITIVO',get(HEADERS[9]),'Valor de 0 a 1000.');if(!Number.isFinite(interest)||interest<0||interest>100)add(cells,'Taxa de Juros Nominal Inicial deve estar entre 0 e 100.','IMPEDITIVO',get(HEADERS[12]),'Percentual de 0 a 100.');
const range=number(get(HEADERS[11])),eventDate=date(get(HEADERS[16])),rangeCutoff=new Date(2026,4,12);if(!Number.isInteger(range)||![1,2].includes(range))add(cells,'Faixa de Renda deve ser 1 ou 2.','IMPEDITIVO',get(HEADERS[11]),'1 ou 2.');else if(eventDate&&eventDate>=rangeCutoff&&range!==1)add(cells,'Faixa de Renda deve ser 1 para evento a partir de 12/05/2026.','ATENÇÃO',get(HEADERS[11]),'Faixa 1.');else if((!eventDate||eventDate<rangeCutoff)&&Number.isFinite(values[HEADERS[8]])&&((range===1&&values[HEADERS[8]]>3200)||(range===2&&values[HEADERS[8]]<=3200)))add(cells,'Faixa de Renda não corresponde à Renda Familiar Comprovada.','ATENÇÃO',get(HEADERS[11]),values[HEADERS[8]]<=3200?'Faixa 1.':'Faixa 2.');
const financing=values[HEADERS[13]],own=values[HEADERS[14]],investment=values[HEADERS[15]];
// VR_EVENTO (financiamento) pode ser zero em propostas pendentes de liberação ou canceladas.
// A equivalência com VR_INVESTIMENTO e a contrapartida de recursos próprios aplicam-se apenas a contratos com financiamento positivo.
if(Number.isFinite(financing)&&financing>0&&Number.isFinite(investment)&&Math.abs(financing-investment)>0.01)add(cells,'Valor do Financiamento deve ser igual ao Valor do Investimento quando houver financiamento contratado.','ATENÇÃO',get(HEADERS[13]),get(HEADERS[15]));
if(Number.isFinite(financing)&&financing>0&&Number.isFinite(own)&&own>0&&Math.abs(own-(financing*0.10))>0.01)add(cells,'Valor de Recursos Próprios preenchido deve corresponder a 10% do Valor do Financiamento quando houver financiamento contratado.','ATENÇÃO',get(HEADERS[14]),`10% de ${get(HEADERS[13])}.`);
[[HEADERS[8],'Valor da Renda Familiar Comprovada'],[HEADERS[15],'Valor do Investimento']].forEach(([h,label])=>{if(values[h]===0)add(cells,`${label} está zerado.`,'ATENÇÃO',get(h),'Valor a revisar.');});
const signature=date(get(HEADERS[16]));if(!signature)add(cells,'Data da Assinatura deve estar no formato DD/MM/AAAA e representar data válida.','IMPEDITIVO',get(HEADERS[16]),'DD/MM/AAAA.');else if(ref&&signature>ref)add(cells,'Data da Assinatura não pode ser posterior à Data de Referência.','IMPEDITIVO',get(HEADERS[16]),`Até ${String(ref.getDate()).padStart(2,'0')}/${String(ref.getMonth()+1).padStart(2,'0')}/${ref.getFullYear()}.`);else if(generation&&signature>generation)add(cells,'Data da Assinatura não pode ser posterior à Data de Geração.','IMPEDITIVO',get(HEADERS[16]),get(HEADERS[1]));
const term=number(get(HEADERS[17]));if(!Number.isInteger(term)||term<=0)add(cells,'Prazo do Financiamento deve ser inteiro maior que zero.','IMPEDITIVO',get(HEADERS[17]),'Número inteiro maior que zero.');};
let headerRead = false, lineNumber = 0;
function onRow(cells) {
  lineNumber++;
  if (!headerRead) {
    const names = cells.map(norm);
    if (checkCpf && names.includes(FTP_CPF)) {
      ftpIndexes = ftpColumns(names);
      cpfIndex = HEADERS.length;
      headerMap = Object.fromEntries(HEADERS.map((name, index) => [name, index]));
    } else {
      const missing = HEADERS.filter(name => !names.includes(norm(name)));
      if (missing.length) throw new Error('Cabeçalhos obrigatórios ausentes: ' + missing.join(', '));
      headerMap = Object.fromEntries(HEADERS.map(name => [name, names.indexOf(norm(name))]));
      if (checkCpf) cpfIndex = cpfColumn(names);
    }
    headerRead = true;
    return;
  }
  if (cells.some(value => clean(value) !== '')) {
    check(ftpIndexes ? ftpRow(cells, ftpIndexes) : cells, lineNumber);
  }
}
let input = checkCpf ? null : parser(onRow, ';');
let prefix = '';
function push(chunk, end = false) {
  if (input) { input.push(chunk); return; }
  prefix += chunk;
  const lineEnd = prefix.search(/[\r\n]/);
  if (lineEnd < 0 && !end) return;
  input = parser(onRow, ftpDelimiter(lineEnd < 0 ? prefix : prefix.slice(0, lineEnd)));
  input.push(prefix);
  prefix = '';
}
const decoder = await fileDecoder(file, checkCpf);
const reader=file.stream().getReader();let read=0,last=0;while(true){const {value,done}=await reader.read();if(done)break;read+=value.byteLength;push(decoder.decode(value,{stream:true}));if(Date.now()-last>150){last=Date.now();self.postMessage({type:'progress',records,percent:Math.min(99,Math.round(read/file.size*100))});}}push(decoder.decode(),true);input.end();if(!headerRead)throw new Error('Arquivo CSV ou TXT vazio.');self.postMessage({type:'complete',records,impeditivos,atencoes,summary,rows,reference:firstReference});}catch(error){self.postMessage({type:'error',message:error.message||'Não foi possível processar o arquivo.'});}};
