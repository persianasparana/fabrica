// 15/12/2026 (2026.12.15b, 2ª parte) — O CAMINHO de cada peça até a Embalagem (`src/caminho-producao.js`): o setor da embalagem, o
// caminho pelo roteiro (com a Embalagem) ou pela premissa da fábrica (sem ela), e o ROTEIRO que a bipagem não consegue seguir
// (dependência circular, setor que não existe, sem a Embalagem) — o cadastro de produção de 04/12 (branch dados-producao).
import test from 'node:test';
import assert from 'node:assert/strict';
import { setorDaEmbalagem, contextoDoCaminho, caminhoDaPeca, setoresDoCaminho, problemasDoRoteiro, sugestaoDeRoteiro } from '../src/caminho-producao.js';

// os setores de produção (retrato de 04/12): os cortes e as células têm "imprime ordem de corte"; nenhum status é "final"
const SETORES = [
  { id: 5, nome: 'Corte Perfil', ordem: 9, ordem_corte: true, final: false },
  { id: 1, nome: 'Corte Tecido RL', ordem: 10, ordem_corte: true, final: false },
  { id: 2, nome: 'Montagem', ordem: 20, ordem_corte: false, final: false },
  { id: 3, nome: 'Fechamento', ordem: 30, ordem_corte: false, final: false },
  { id: 4, nome: 'Embalagem', ordem: 40, ordem_corte: false, final: false },
  { id: 6, nome: 'PH50', ordem: 60, ordem_corte: true, final: false },
  { id: 8, nome: 'Cortina', ordem: 70, ordem_corte: true, final: false },
  { id: 9, nome: 'Bandô Vertical', ordem: 80, ordem_corte: true, final: false },
  { id: 10, nome: 'PH25mm', ordem: 90, ordem_corte: true, final: false },
];
const CTX = contextoDoCaminho(SETORES, { setoresCorte: [] });
const nomes = (ids) => ids.map((id) => CTX.nome.get(id));

test('setor da embalagem: pelo NOME; sem ele, o de status final; sem os dois, o último que não é de corte', () => {
  assert.deepEqual(setorDaEmbalagem(SETORES, []), { id: 4, nome: 'Embalagem', pelo: 'nome' });
  const semNome = SETORES.map((s) => (s.id === 4 ? { ...s, nome: 'Expedição interna' } : s)).map((s) => (s.id === 3 ? { ...s, final: true } : s));
  assert.deepEqual(setorDaEmbalagem(semNome, []), { id: 3, nome: 'Fechamento', pelo: 'status_final' });
  const nada = semNome.map((s) => ({ ...s, final: false }));
  assert.deepEqual(setorDaEmbalagem(nada, []), { id: 4, nome: 'Expedição interna', pelo: 'ultimo' });
  // só setores de corte: não há embalagem
  assert.equal(setorDaEmbalagem(SETORES.filter((s) => s.ordem_corte), []), null);
  // um setor depois da Embalagem não entra no caminho (a baixa da embalagem para nela)
  const comExpedicao = [...SETORES, { id: 11, nome: 'Expedição', ordem: 50, ordem_corte: false }];
  assert.deepEqual(contextoDoCaminho(comExpedicao, { setoresCorte: [] }).depoisDaFabrica, [2, 3, 4]);
});

test('caminho: sem roteiro (o PED-2026/0025: itens sem Estrutura ligada) = o corte da peça + Montagem → Fechamento → Embalagem', () => {
  const c = caminhoDaPeca({ roteiro: [], precisa: { tecido: true, perfis: true } }, CTX);
  assert.deepEqual(c.corte, [{ id: 5, coisas: ['perfis'] }, { id: 1, coisas: ['tecido'] }]);
  assert.deepEqual(nomes(c.depois), ['Montagem', 'Fechamento', 'Embalagem']);
  assert.equal(c.pelo, 'fabrica');
  assert.deepEqual(nomes(setoresDoCaminho(c, CTX)), ['Corte Perfil', 'Corte Tecido RL', 'Montagem', 'Fechamento', 'Embalagem']);
  // nunca a célula de outro produto (PH50, Cortina…) na peça de rolô
  assert.ok(!setoresDoCaminho(c, CTX).some((sid) => [6, 8, 9, 10].includes(sid)));
  // a troca de tela (só tecido): sem o corte dos perfis
  const tela = caminhoDaPeca({ roteiro: [], precisa: { tecido: true, perfis: false } }, CTX);
  assert.deepEqual(nomes(setoresDoCaminho(tela, CTX)), ['Corte Tecido RL', 'Montagem', 'Fechamento', 'Embalagem']);
});

test('caminho: roteiro só com os cortes (o de produção, com a dependência circular) = SUPÕE os setores da fábrica depois do corte', () => {
  const c = caminhoDaPeca({ roteiro: [{ setor_id: 5, depende_de: [1] }, { setor_id: 1, depende_de: [5] }], precisa: null }, CTX);
  assert.equal(c.pelo, 'suposto');
  assert.deepEqual(nomes(setoresDoCaminho(c, CTX)), ['Corte Perfil', 'Corte Tecido RL', 'Montagem', 'Fechamento', 'Embalagem']);
  // com a Embalagem no roteiro, vale o roteiro (aqui sem o Fechamento)
  const r = caminhoDaPeca({ roteiro: [5, 1, 2, 4], precisa: null }, CTX);
  assert.equal(r.pelo, 'roteiro');
  assert.deepEqual(nomes(setoresDoCaminho(r, CTX)), ['Corte Perfil', 'Corte Tecido RL', 'Montagem', 'Embalagem']);
  // a célula da PH50 com a Embalagem: a célula e a Embalagem
  const ph = caminhoDaPeca({ roteiro: [6, 4], precisa: { tecido: true, perfis: true } }, CTX);
  assert.deepEqual(nomes(setoresDoCaminho(ph, CTX)), ['PH50', 'Embalagem']); // o corte (a célula) antes da Embalagem
  assert.deepEqual(ph.corte, [{ id: 6, coisas: ['tecido', 'perfis'] }]);
  // a célula da PH50 SEM a Embalagem no roteiro (o cadastro de produção): direto à Embalagem — nunca a Montagem/Fechamento da
  // linha de rolô, que a PH50 não usa (a célula faz o produto inteiro)
  const phSem = caminhoDaPeca({ roteiro: [{ setor_id: 6, depende_de: [] }], precisa: null }, CTX);
  assert.equal(phSem.pelo, 'suposto');
  assert.deepEqual(nomes(setoresDoCaminho(phSem, CTX)), ['PH50', 'Embalagem']);
});

test('roteiro de produção (04/12): dependência circular e sem a Embalagem; PH50 sem a Embalagem; vazio não é problema', () => {
  const rolo = problemasDoRoteiro([{ setor_id: 5, depende_de: [1] }, { setor_id: 1, depende_de: [5] }], CTX);
  assert.deepEqual(rolo.problemas.map((p) => p.tipo), ['ciclo', 'sem_embalagem']);
  assert.match(rolo.problemas[0].texto, /«Corte Perfil» depende de «Corte Tecido RL» e «Corte Tecido RL» depende de «Corte Perfil»/);
  assert.match(rolo.problemas[0].texto, /nenhum dos dois/);
  assert.deepEqual(rolo.problemas[1].setores, ['Montagem', 'Fechamento', 'Embalagem']);
  assert.equal(rolo.sugestao, '«Corte Perfil» e «Corte Tecido RL» sem depender um do outro; «Montagem» depende dos dois; «Fechamento» depende de «Montagem»; «Embalagem» depende de «Fechamento»');
  // com a Montagem (a Estrutura com o 2 depende do 5): o ciclo e sem a Embalagem
  const comMontagem = problemasDoRoteiro([{ setor_id: 5, depende_de: [1] }, { setor_id: 1, depende_de: [5] }, { setor_id: 2, depende_de: [5] }], CTX);
  assert.deepEqual(comMontagem.problemas.map((p) => p.tipo), ['ciclo', 'sem_embalagem']);
  assert.deepEqual(comMontagem.problemas[1].setores, ['Fechamento', 'Embalagem']);
  // a PH50 (célula): sem a Embalagem; a sugestão é a célula e a Embalagem
  const ph = problemasDoRoteiro([{ setor_id: 6, depende_de: [] }], CTX);
  assert.deepEqual(ph.problemas.map((p) => p.tipo), ['sem_embalagem']);
  assert.deepEqual(ph.problemas[0].setores, ['Embalagem']); // só a Embalagem falta — a PH50 não passa pela Montagem
  assert.equal(ph.sugestao, '«PH50» sem dependência; «Embalagem» depende de «PH50»');
  // três setores de corte (a Estrutura de rolô com a PH50 no roteiro, no cadastro de produção): "uns dos outros", em lista
  const tresCortes = problemasDoRoteiro([{ setor_id: 5, depende_de: [1] }, { setor_id: 1, depende_de: [5] }, { setor_id: 6, depende_de: [] }], CTX);
  assert.match(tresCortes.sugestao, /^«Corte Perfil», «Corte Tecido RL» e «PH50» sem depender uns dos outros; «Montagem» depende de «Corte Perfil», «Corte Tecido RL» e «PH50»;/);
  // vazio: a bipagem aceita qualquer setor
  assert.deepEqual(problemasDoRoteiro([], CTX), { vazio: true, problemas: [], sugestao: null });
  // o roteiro certo: nenhum problema
  const certo = problemasDoRoteiro([{ setor_id: 5, depende_de: [] }, { setor_id: 1, depende_de: [] }, { setor_id: 2, depende_de: [5, 1] }, { setor_id: 3, depende_de: [2] }, { setor_id: 4, depende_de: [3] }], CTX);
  assert.deepEqual(certo.problemas, []);
  // ciclo de três setores
  const tres = problemasDoRoteiro([{ setor_id: 2, depende_de: [4] }, { setor_id: 3, depende_de: [2] }, { setor_id: 4, depende_de: [3] }], CTX);
  assert.equal(tres.problemas.filter((p) => p.tipo === 'ciclo').length, 1);
  assert.match(tres.problemas[0].texto, /→/);
});

test('roteiro: setor que não existe (id fora do cadastro; na linha, o nome "Corte" — o caminho da cortina em produção)', () => {
  const id = problemasDoRoteiro([{ setor_id: 5, depende_de: [] }, { setor_id: 99, depende_de: [5] }, { setor_id: 4, depende_de: [99] }], CTX);
  assert.deepEqual(id.problemas.map((p) => p.tipo), ['setor_inexistente']);
  assert.match(id.problemas[0].texto, /#99/);
  // a linha guarda NOMES: "Corte" não existe → a bipagem resolve só Montagem → Embalagem (sem a célula)
  const linha = problemasDoRoteiro([2, 4], CTX, { faltam: ['Corte'] });
  assert.deepEqual(linha.problemas.map((p) => p.tipo), ['setor_inexistente']);
  assert.match(linha.problemas[0].texto, /«Corte» não existe/);
  // só nomes que não existem (nada resolvido): ainda assim é problema, não "vazio"
  const nada = problemasDoRoteiro([], CTX, { faltam: ['Corte'] });
  assert.equal(nada.vazio, false);
  assert.deepEqual(nada.problemas.map((p) => p.tipo), ['setor_inexistente', 'sem_embalagem']);
  // a sugestão sem cortes no roteiro: a sequência da fábrica
  assert.equal(sugestaoDeRoteiro([2, 4], CTX), '«Montagem» sem dependência; «Fechamento» depende de «Montagem»; «Embalagem» depende de «Fechamento»');
});
