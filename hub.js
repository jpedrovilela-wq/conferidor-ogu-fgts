const frame = document.getElementById('rotina');
const notice = document.getElementById('arquivo-origem');
const civil = document.getElementById('opcoes-casa-civil');
const ftp = document.getElementById('opcoes-ftp');
const agents = document.getElementById('opcoes-prioritarios');

const routines = {
  ogu: ['ogu.html', 'OGU', '<strong>Arquivo esperado:</strong> CSV ou TXT extraído de <code>view_exportar_ogu_casa_civil</code>.'],
  fgts: ['fgts.html', 'FGTS', '<strong>Arquivo esperado:</strong> CSV ou TXT (avulso ou em ZIP) extraído de <code>view_exportar_fgts_casa_civil</code>.'],
  rcb: ['rcb.html?v=11', 'Reforma Casa Brasil — Casa Civil', '<strong>Arquivo esperado:</strong> CSV ou TXT (avulso ou em ZIP) extraído de <code>view_exportar_rcb_casa_civil</code>.'],
  'rcb-ftp': ['rcb.html?v=10&origem=ftp', 'Reforma Casa Brasil — FTP', '<strong>Arquivo esperado:</strong> CSV ou TXT no leiaute PMCMV_REFORMAS_MCID.'],
  'prioritarios-caixa': ['prioritarios.html?v=7&agente=caixa', 'Dados Prioritários — CAIXA', '<strong>Dados Prioritários:</strong> selecione Empreendimentos ou Entregas de <code>SNH_PMCMV_DADOS_PRIORITARIOS_AF_CAIXA</code>.'],
  'prioritarios-bb': ['prioritarios.html?v=7&agente=bb', 'Dados Prioritários — Banco do Brasil', '<strong>Dados Prioritários:</strong> selecione Empreendimentos ou Entregas de <code>202606_SNH_PMCMV_DADOS_PRIORITARIOS_AF_BB</code>.']
};

function selected(name) {
  return document.querySelector(`input[name="${name}"]:checked`).value;
}

function updateRoutine() {
  const isFtp = selected('familia') === 'ftp';
  const ftpRoutine = selected('rotina-ftp');
  const showAgents = isFtp && ftpRoutine === 'prioritarios';
  civil.classList.toggle('hidden', isFtp);
  ftp.classList.toggle('hidden', !isFtp);
  agents.classList.toggle('hidden', !showAgents);

  const routine = isFtp ? (showAgents ? selected('agente') : ftpRoutine) : selected('rotina');
  const [path, label, hint] = routines[routine];
  if (frame.getAttribute('src') !== path) frame.src = path;
  frame.title = `Rotina de conferência ${label}`;
  notice.innerHTML = hint;
}

document.querySelector('.selection-panel').addEventListener('change', updateRoutine);
updateRoutine();
