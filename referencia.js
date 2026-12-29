function showFileReference(result) {
  const panel = document.getElementById('referencia');
  panel.querySelector('strong').textContent = result.reference || 'Não identificada';
  panel.querySelector('.nome').textContent = result.fileName;
  const prefix = /^(\d{4})_(\d{2})_(\d{2})(?=_|\.|$)/.exec(result.fileName);
  const notes = [];
  if (result.mixedReferences) notes.push('Há datas diferentes na base. A data exibida é a primeira válida.');
  if (result.invalidReferences) notes.push('Há registros com data de referência vazia ou inválida.');
  if (prefix && result.reference) {
    const nameDate = [prefix[3], prefix[2], prefix[1]].join('/');
    notes.push(nameDate === result.reference
      ? 'A data exibida coincide com a data do nome do arquivo.'
      : 'A data exibida difere da data do nome do arquivo (' + nameDate + ').');
  }
  panel.querySelector('.comparacao').textContent = notes.join(' ');
  panel.hidden = false;
}
