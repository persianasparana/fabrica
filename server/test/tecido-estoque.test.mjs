// 04/12/2026 — ESTOQUE DE TECIDO (tecido-estoque.js, puro): a lista de metros digitada, a validação do rolo,
// os grupos de iguais, o resumo por tecido e o que o planejador do corte (Núcleo) recebe.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  lerListaDeMetros, validarRolo, proximoGrupo, rotuloDoGrupo, rolosParaONucleo, formatarRolo, resumirRolos,
  conferirMesmoTecido, situacaoPelosMetros, baixaNoRolo, filtrarPorTecidos, chaveDoTecido, lerNumero, lerMedida,
  mesmoTecido, MAX_ROLOS_DE_UMA_VEZ, conferirDivisaoDoPedido, chaveDoComodo,
} from '../src/tecido-estoque.js';

const erro422 = (campo, msg) => (e) => {
  assert.equal(e.status, 422);
  if (campo) assert.equal(e.campo, campo);
  if (msg) assert.match(e.message, msg);
  return true;
};

test('lista de metros: espaço, linha e ";" separam; vírgula é decimal; "m" da unidade aceito', () => {
  assert.deepEqual(lerListaDeMetros('50 51 47 43'), [50, 51, 47, 43]);
  assert.deepEqual(lerListaDeMetros('50\n51\r\n47,5\n\n43'), [50, 51, 47.5, 43]);
  assert.deepEqual(lerListaDeMetros('50;51; 47,5 ;43'), [50, 51, 47.5, 43]);
  assert.deepEqual(lerListaDeMetros('\t50\t51  '), [50, 51]);
  // vírgula no FIM do número é separador ("50, 51, 47"); a vírgula solta também
  assert.deepEqual(lerListaDeMetros('50, 51, 47'), [50, 51, 47]);
  assert.deepEqual(lerListaDeMetros('50 , 51'), [50, 51]);
  // "50,51" (sem espaço) é UM rolo de 50,51 m — a vírgula é decimal
  assert.deepEqual(lerListaDeMetros('50,51'), [50.51]);
  assert.deepEqual(lerListaDeMetros('50m 51 m 47,5M'), [50, 51, 47.5]);
  assert.deepEqual(lerListaDeMetros('1.234,5 12.5'), [1234.5, 12.5]);
  assert.deepEqual(lerListaDeMetros('47,555'), [47.56]); // 2 casas
  assert.deepEqual(lerListaDeMetros(['50', '51']), [50, 51]);
  assert.deepEqual(lerListaDeMetros(50), [50]);
});

test('lista de metros: entrada que não serve é recusada com 422 dizendo qual', () => {
  assert.throws(() => lerListaDeMetros(''), erro422('lista_metros', /Informe os metros/));
  assert.throws(() => lerListaDeMetros('   \n '), erro422('lista_metros', /Informe os metros/));
  assert.throws(() => lerListaDeMetros(null), erro422('lista_metros'));
  assert.throws(() => lerListaDeMetros('50 abc 47'), erro422('lista_metros', /“abc”/));
  assert.throws(() => lerListaDeMetros('50 0 47'), erro422('lista_metros', /“0”.*mais de 0 m/));
  assert.throws(() => lerListaDeMetros('2000,01'), erro422('lista_metros', /no máximo 2\.000 m/));
  assert.throws(() => lerListaDeMetros('1.250'), erro422('lista_metros', /“1\.250”.*ponto de milhar/)); // ambíguo
  assert.throws(() => lerListaDeMetros('-5'), erro422('lista_metros', /“-5”/));
  assert.throws(() => lerListaDeMetros('5e2'), erro422('lista_metros', /“5e2”/));
  assert.deepEqual(lerListaDeMetros(Array(MAX_ROLOS_DE_UMA_VEZ).fill('10').join(' ')).length, MAX_ROLOS_DE_UMA_VEZ);
  assert.throws(() => lerListaDeMetros(Array(MAX_ROLOS_DE_UMA_VEZ + 1).fill('10').join(' ')), erro422('lista_metros', /No máximo 200 rolos/));
});

test('números digitados: a mesma regra do apontamento (vírgula decimal, "1.250" ambíguo)', () => {
  assert.equal(lerNumero('12'), 12);
  assert.equal(lerNumero('12,5'), 12.5);
  assert.equal(lerNumero('12.5'), 12.5);
  assert.equal(lerNumero('1.234,5'), 1234.5);
  assert.ok(Number.isNaN(lerNumero('1.250')));
  assert.equal(lerNumero(''), null);
  assert.equal(lerNumero(null), null);
  assert.ok(Number.isNaN(lerNumero(true)));
  assert.ok(Number.isNaN(lerNumero({})));
  assert.equal(lerMedida('2,80 m'), 2.8);
  assert.equal(lerMedida('10 cm', 'cm'), 10);
  assert.ok(Number.isNaN(lerMedida('220cm', 'm')));
});

test('rolo: cadastro completo normalizado (coleção/cor sem espaço sobrando, largura em metros)', () => {
  assert.deepEqual(validarRolo({ colecao: '  AM   2861 ', cor: ' Bege ', largura_m: '2,80', metros: '50' }), {
    colecao: 'AM 2861', cor: 'Bege', largura_m: 2.8, metros: 50, grupo: null, lote: null,
    faixa_tecido_cm: null, faixa_tela_cm: null, obs: null, situacao: 'disponivel',
  });
  for (const [v, m] of [['3', 3], ['3,00', 3], ['2.2', 2.2], [2.2, 2.2], ['2,205', 2.205], ['6', 6], ['0,30', 0.3], ['2,80 m', 2.8]]) {
    assert.equal(validarRolo({ colecao: 'X', largura_m: v, metros: 10 }).largura_m, m, `largura ${v}`);
  }
  const r = validarRolo({ colecao: 'X', cor: '', largura_m: 3, metros: 10, grupo: ' a ', lote: ' L-12 ', obs: ' veio com um risco ', situacao: 'Disponível' });
  assert.equal(r.cor, '');
  assert.equal(r.grupo, 'A');
  assert.equal(r.lote, 'L-12');
  assert.equal(r.obs, 'veio com um risco');
  assert.equal(r.situacao, 'disponivel');
});

test('rolo: largura em centímetros é recusada dizendo que é em METROS', () => {
  assert.throws(() => validarRolo({ colecao: 'X', largura_m: '220', metros: 10 }), erro422('largura_m', /METROS.*“2,20”.*não “220”/));
  assert.throws(() => validarRolo({ colecao: 'X', largura_m: '6,5', metros: 10 }), erro422('largura_m', /METROS/));
  assert.throws(() => validarRolo({ colecao: 'X', largura_m: '0,2', metros: 10 }), erro422('largura_m', /0,3 m a 6 m/));
  assert.throws(() => validarRolo({ colecao: 'X', metros: 10 }), erro422('largura_m', /Informe a largura/));
  assert.throws(() => validarRolo({ colecao: 'X', largura_m: 'dois', metros: 10 }), erro422('largura_m', /inválida/));
  assert.throws(() => validarRolo({ colecao: 'X', largura_m: '220cm', metros: 10 }), erro422('largura_m'));
});

test('rolo: coleção obrigatória; metros > 0 no cadastro e 0..2000 na edição', () => {
  assert.throws(() => validarRolo({ largura_m: 3, metros: 10 }), erro422('colecao', /coleção/));
  assert.throws(() => validarRolo({ colecao: '   ', largura_m: 3, metros: 10 }), erro422('colecao'));
  assert.throws(() => validarRolo({ colecao: 'x'.repeat(201), largura_m: 3, metros: 10 }), erro422('colecao', /200/));
  assert.throws(() => validarRolo({ colecao: 'X', cor: 'c'.repeat(101), largura_m: 3, metros: 10 }), erro422('cor', /100/));
  assert.throws(() => validarRolo({ colecao: 'X', largura_m: 3, metros: 0 }), erro422('metros', /mais de 0 m/));
  assert.throws(() => validarRolo({ colecao: 'X', largura_m: 3 }), erro422('metros', /Informe os metros/));
  assert.throws(() => validarRolo({ colecao: 'X', largura_m: 3, metros: 2001 }), erro422('metros', /0 a 2\.000 m/));
  assert.throws(() => validarRolo({ colecao: 'X', largura_m: 3, metros: '1.250' }), erro422('metros', /ponto de milhar/));
  assert.deepEqual(validarRolo({ metros: '0' }, { parcial: true }), { metros: 0 });
  assert.deepEqual(validarRolo({ metros: '30,5' }, { parcial: true }), { metros: 30.5 });
  assert.throws(() => validarRolo({ grupo: 'G'.repeat(41) }, { parcial: true }), erro422('grupo', /40/));
  assert.throws(() => validarRolo({ lote: 'L'.repeat(81) }, { parcial: true }), erro422('lote', /80/));
  assert.throws(() => validarRolo({ situacao: 'perdido' }, { parcial: true }), erro422('situacao'));
  assert.throws(() => validarRolo({ situacao: '' }, { parcial: true }), erro422('situacao'));
});

test('rolo: edição parcial devolve só o que veio (grupo vazio = sem grupo)', () => {
  assert.deepEqual(validarRolo({}, { parcial: true }), {});
  assert.deepEqual(validarRolo({ grupo: '' }, { parcial: true }), { grupo: null });
  assert.deepEqual(validarRolo({ grupo: null }, { parcial: true }), { grupo: null });
  assert.deepEqual(validarRolo({ cor: undefined, situacao: 'INATIVO' }, { parcial: true }), { situacao: 'inativo' });
  assert.deepEqual(validarRolo({ colecao: 'Y', largura_m: '2,5' }, { parcial: true }), { colecao: 'Y', largura_m: 2.5 });
});

test('faixa do sheer: as duas (0 < cm ≤ 100) ou nenhuma', () => {
  const base = { colecao: 'SHEER', largura_m: 3, metros: 40 };
  const r = validarRolo({ ...base, faixa_tecido_cm: '10', faixa_tela_cm: '6,5' });
  assert.equal(r.faixa_tecido_cm, 10);
  assert.equal(r.faixa_tela_cm, 6.5);
  assert.equal(validarRolo({ ...base, faixa_tecido_cm: '10 cm', faixa_tela_cm: 6 }).faixa_tecido_cm, 10);
  const vazio = validarRolo({ ...base, faixa_tecido_cm: '', faixa_tela_cm: '  ' });
  assert.equal(vazio.faixa_tecido_cm, null);
  assert.equal(vazio.faixa_tela_cm, null);
  const msg = /faixa de tecido e a faixa de tela \(cm, até 100\), ou deixe as duas vazias/;
  assert.throws(() => validarRolo({ ...base, faixa_tecido_cm: '10' }), erro422('faixa_tela_cm', msg));
  assert.throws(() => validarRolo({ ...base, faixa_tela_cm: '6' }), erro422('faixa_tecido_cm', msg));
  assert.throws(() => validarRolo({ ...base, faixa_tecido_cm: '0', faixa_tela_cm: '6' }), erro422('faixa_tecido_cm', msg));
  assert.throws(() => validarRolo({ ...base, faixa_tecido_cm: '10', faixa_tela_cm: '101' }), erro422('faixa_tela_cm', msg));
  assert.throws(() => validarRolo({ ...base, faixa_tecido_cm: 'dez', faixa_tela_cm: '6' }), erro422('faixa_tecido_cm', msg));
  // na edição: quem manda uma manda as duas; as duas vazias = volta ao padrão da coleção
  assert.throws(() => validarRolo({ faixa_tecido_cm: '12' }, { parcial: true }), erro422('faixa_tela_cm', msg));
  assert.deepEqual(validarRolo({ faixa_tecido_cm: '', faixa_tela_cm: '' }, { parcial: true }), { faixa_tecido_cm: null, faixa_tela_cm: null });
  assert.deepEqual(validarRolo({ faixa_tecido_cm: 12, faixa_tela_cm: 7 }, { parcial: true }), { faixa_tecido_cm: 12, faixa_tela_cm: 7 });
});

test('grupos de iguais: A…Z, depois AA, AB… — o primeiro rótulo livre', () => {
  assert.equal(rotuloDoGrupo(1), 'A');
  assert.equal(rotuloDoGrupo(26), 'Z');
  assert.equal(rotuloDoGrupo(27), 'AA');
  assert.equal(rotuloDoGrupo(28), 'AB');
  assert.equal(rotuloDoGrupo(52), 'AZ');
  assert.equal(rotuloDoGrupo(53), 'BA');
  assert.equal(rotuloDoGrupo(702), 'ZZ');
  assert.equal(rotuloDoGrupo(703), 'AAA');
  assert.equal(proximoGrupo([]), 'A');
  assert.equal(proximoGrupo(null), 'A');
  assert.equal(proximoGrupo(['A', 'B']), 'C');
  assert.equal(proximoGrupo(['a', ' b ', null, '']), 'C');
  assert.equal(proximoGrupo(['B']), 'A'); // o primeiro LIVRE
  const az = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i));
  assert.equal(proximoGrupo(az), 'AA');
  assert.equal(proximoGrupo([...az, 'AA']), 'AB');
  assert.equal(proximoGrupo(['LOTE 5', 'A']), 'B'); // rótulo escrito à mão não atrapalha
});

test('iguais só no mesmo tecido, cor e largura (sem acento/caixa)', () => {
  const a = { colecao: 'Açaí Sheer', cor: 'Off White', largura_m: '2.800' };
  const b = { colecao: 'acai  sheer', cor: 'OFF WHITE', largura_m: 2.8 };
  assert.equal(mesmoTecido(a, b), true);
  assert.doesNotThrow(() => conferirMesmoTecido([a, b]));
  assert.doesNotThrow(() => conferirMesmoTecido([]));
  assert.throws(() => conferirMesmoTecido([a, { ...b, cor: 'Beige' }]), erro422('ids', /mesmo tecido, da mesma cor e da mesma largura.*Off White.*Beige/));
  assert.throws(() => conferirMesmoTecido([a, { ...b, largura_m: 3 }]), erro422('ids', /2,8 m.*3 m/));
  assert.equal(chaveDoTecido(' Coleção  X ', 'Bégé'), 'colecao x|bege');
});

test('situação pelos metros: menos de 5 cm = esgotado; esgotado que volta = disponível; inativo fica', () => {
  assert.equal(situacaoPelosMetros('disponivel', 0.04), 'esgotado');
  assert.equal(situacaoPelosMetros('disponivel', 0), 'esgotado');
  assert.equal(situacaoPelosMetros('disponivel', 0.05), 'disponivel');
  assert.equal(situacaoPelosMetros('esgotado', 3), 'disponivel');
  assert.equal(situacaoPelosMetros('inativo', 3), 'inativo');
  assert.equal(situacaoPelosMetros('inativo', 0), 'esgotado');
  assert.deepEqual(baixaNoRolo({ metros: '50.00', situacao: 'disponivel' }, '12.5'), { antes: 50, baixado: 12.5, depois: 37.5, situacao: 'disponivel' });
  assert.deepEqual(baixaNoRolo({ metros: 10, situacao: 'disponivel' }, 12), { antes: 10, baixado: 12, depois: 0, situacao: 'esgotado' });
  assert.deepEqual(baixaNoRolo({ metros: 10.03, situacao: 'disponivel' }, 10), { antes: 10.03, baixado: 10, depois: 0.03, situacao: 'esgotado' });
});

const linha = (o) => ({
  id: 1, codigo: 'R-0001', colecao: 'AM 2861', cor: 'Bege', largura_m: '2.800', metros: '50.00', metros_entrada: '50.00',
  grupo: null, lote: null, faixa_tecido_cm: null, faixa_tela_cm: null, situacao: 'disponivel', obs: null,
  criado_por: 1, criado_por_nome: 'Admin', criado_em: null, atualizado_em: null, reservas: [], ...o,
});

test('rolo formatado: reservado = todas as reservas; disponível = o rolo menos as dos OUTROS pedidos', () => {
  const row = linha({ reservas: [{ pedido: 'PED-1', metros: 12.5, versao: 2 }, { pedido: 'PED-2', metros: '20.00', versao: null }] });
  const todos = formatarRolo(row);
  assert.equal(todos.metros, 50);
  assert.equal(todos.largura_m, 2.8);
  assert.equal(todos.reservado_m, 32.5);
  assert.equal(todos.disponivel_m, 17.5);
  assert.deepEqual(todos.reservas, [{ pedido: 'PED-1', metros: 12.5, versao: 2 }, { pedido: 'PED-2', metros: 20, versao: null }]);
  // o plano do PED-1 pode usar o que ele mesmo já reservou
  const doPed1 = formatarRolo(row, { pedido: ' PED-1 ' });
  assert.equal(doPed1.reservado_m, 32.5);
  assert.equal(doPed1.disponivel_m, 30);
  // nunca negativo; rolo que não está disponível não tem nada livre
  assert.equal(formatarRolo(linha({ metros: '10', reservas: [{ pedido: 'X', metros: 12 }] })).disponivel_m, 0);
  assert.equal(formatarRolo(linha({ situacao: 'inativo' })).disponivel_m, 0);
  assert.equal(formatarRolo(linha({ situacao: 'esgotado', metros: '0' })).disponivel_m, 0);
  assert.equal(formatarRolo(linha({ faixa_tecido_cm: '10.00', faixa_tela_cm: '6.50' })).faixa_tela_cm, 6.5);
  assert.equal(formatarRolo(linha({ reservas: null })).reservado_m, 0);
});

test('o que o planejador recebe: só rolos disponíveis com tecido livre, números como números', () => {
  const rolos = [
    formatarRolo(linha({ id: 1, codigo: 'R-0001', grupo: 'A', faixa_tecido_cm: '10.00', faixa_tela_cm: '6.00', lote: 'L1' })),
    formatarRolo(linha({ id: 2, codigo: 'R-0002', metros: '30.00', reservas: [{ pedido: 'PED-9', metros: 30 }] })), // todo reservado
    formatarRolo(linha({ id: 3, codigo: 'R-0003', situacao: 'inativo' })),
    formatarRolo(linha({ id: 4, codigo: 'R-0004', metros: '0.01' })),
    formatarRolo(linha({ id: 5, codigo: 'R-0005', metros: '47.25', cor: null })),
  ];
  assert.deepEqual(rolosParaONucleo(rolos), [
    { id: 1, codigo: 'R-0001', colecao: 'AM 2861', cor: 'Bege', largura: 2.8, metros: 50, grupo: 'A', lote: 'L1', faixa_tecido_cm: 10, faixa_tela_cm: 6 },
    { id: 4, codigo: 'R-0004', colecao: 'AM 2861', cor: 'Bege', largura: 2.8, metros: 0.01, grupo: null, lote: null, faixa_tecido_cm: null, faixa_tela_cm: null },
    { id: 5, codigo: 'R-0005', colecao: 'AM 2861', cor: '', largura: 2.8, metros: 47.25, grupo: null, lote: null, faixa_tecido_cm: null, faixa_tela_cm: null },
  ]);
  // o limiar é "mais de 0,009 m livre" (o banco guarda 2 casas: na prática, 1 cm ou mais)
  assert.deepEqual(rolosParaONucleo([{ ...formatarRolo(linha({})), disponivel_m: 0.009 }]), []);
  assert.equal(rolosParaONucleo([{ ...formatarRolo(linha({})), disponivel_m: 0.01 }]).length, 1);
  assert.deepEqual(rolosParaONucleo(null), []);
  // o mesmo rolo, na lista DO pedido que o reservou, volta com o que ele reservou
  const doPed9 = [formatarRolo(linha({ id: 2, codigo: 'R-0002', metros: '30.00', reservas: [{ pedido: 'PED-9', metros: 30 }] }), { pedido: 'PED-9' })];
  assert.equal(rolosParaONucleo(doPed9)[0].metros, 30);
});

test('filtro por tecidos: coleção × cor sem acento/caixa; cor ausente = qualquer cor da coleção', () => {
  const rolos = [
    { colecao: 'AM 2861', cor: 'Bege' }, { colecao: 'AM 2861', cor: 'Branco' }, { colecao: 'Sheer Açaí', cor: '' }, { colecao: 'Outra', cor: 'Bege' },
  ];
  assert.equal(filtrarPorTecidos(rolos, null).length, 4);
  assert.deepEqual(filtrarPorTecidos(rolos, [{ colecao: 'am  2861', cor: 'BEGE' }]), [rolos[0]]);
  assert.deepEqual(filtrarPorTecidos(rolos, [{ colecao: 'AM 2861' }]), [rolos[0], rolos[1]]);
  assert.deepEqual(filtrarPorTecidos(rolos, [{ colecao: 'sheer acai', cor: '' }]), [rolos[2]]);
  assert.deepEqual(filtrarPorTecidos(rolos, []), []);
});

test('resumo por tecido: rolos, metros, reservado, disponível e os grupos de iguais', () => {
  const rolos = [
    formatarRolo(linha({ id: 1, metros: '50', grupo: 'A' })),
    formatarRolo(linha({ id: 2, metros: '51', grupo: 'A', cor: 'BEGE' })), // mesma cor, outra grafia
    formatarRolo(linha({ id: 3, metros: '47', grupo: 'B', reservas: [{ pedido: 'P', metros: 7 }] })),
    formatarRolo(linha({ id: 4, metros: '43' })),
    formatarRolo(linha({ id: 5, metros: '30', largura_m: '2.000', grupo: 'A' })), // outra largura = outro tecido
    formatarRolo(linha({ id: 6, metros: '20', colecao: 'Aa', cor: '' })),
  ];
  const res = resumirRolos(rolos);
  assert.equal(res.length, 3);
  assert.deepEqual(res.map((g) => [g.colecao, g.cor, g.largura_m]), [['Aa', '', 2.8], ['AM 2861', 'Bege', 2], ['AM 2861', 'Bege', 2.8]]);
  const principal = res[2];
  assert.equal(principal.rolos, 4);
  assert.equal(principal.metros, 191);
  assert.equal(principal.reservado_m, 7);
  assert.equal(principal.disponivel_m, 184);
  assert.deepEqual(principal.grupos, [{ grupo: 'A', rolos: 2, metros: 101, disponivel_m: 101 }, { grupo: 'B', rolos: 1, metros: 47, disponivel_m: 40 }]);
  assert.deepEqual(res[1].grupos, [{ grupo: 'A', rolos: 1, metros: 30, disponivel_m: 30 }]);
  assert.deepEqual(res[0].grupos, []);
  // rótulos em ordem de planilha: Z antes de AA
  const ord = resumirRolos([formatarRolo(linha({ id: 1, grupo: 'AA' })), formatarRolo(linha({ id: 2, grupo: 'Z' }))]);
  assert.deepEqual(ord[0].grupos.map((g) => g.grupo), ['Z', 'AA']);
  assert.deepEqual(resumirRolos([]), []);
});

test('divisão à mão do PEDIDO: a peça no rolo do tecido dela; o cômodo em rolos não iguais AVISA (10/12), também entre gravações', () => {
  const A1 = { codigo: 'R-0001', grupo: 'A', colecao: 'Sheer X', cor: 'Off', largura_m: 3 };
  const A2 = { codigo: 'R-0002', grupo: 'a', colecao: 'SHEER X', cor: 'OFF', largura_m: 3 };
  const S = { codigo: 'R-0003', grupo: null, colecao: 'Sheer X', cor: 'Off', largura_m: 3 };
  const L = (peca_id, ambiente, rolo, colecao = 'Sheer X', cor = 'Off') => ({ peca_id, ambiente, colecao, cor, rolo });
  assert.equal(chaveDoComodo('Galeria - 01'), chaveDoComodo('galeria'));
  assert.notEqual(chaveDoComodo('Bloco B - 101'), chaveDoComodo('Bloco B'));
  assert.deepEqual(conferirDivisaoDoPedido([L(1, 'Galeria - 01', A1), L(2, 'Galeria - 02', A2), L(3, 'Copa', S)]).avisos, []);
  // P1 → grupo A e P2 → rolo sem igual (gravadas em chamadas separadas): aceito, com AVISO do cômodo
  const av = conferirDivisaoDoPedido([L(1, 'Galeria - 01', A1), L(2, 'Galeria - 02', S)]).avisos;
  assert.equal(av.length, 1);
  assert.match(av[0], /Galeria/); assert.match(av[0], /NÃO são iguais/); assert.match(av[0], /R-0003: 3 m, sem igual/);
  // iguais em larguras diferentes: aceito, com aviso; cômodos diferentes em rolos diferentes: sem aviso
  assert.equal(conferirDivisaoDoPedido([L(1, 'Sala', A1), L(2, 'Sala', { ...A2, largura_m: 2.2 })]).avisos.length, 1);
  assert.deepEqual(conferirDivisaoDoPedido([L(1, 'Sala', A1), L(2, 'Copa', { ...S, largura_m: 2 })]).avisos, []);
  // peça de outro tecido num rolo do sheer: 409; peça sem coleção conhecida: não se confere
  assert.throws(() => conferirDivisaoDoPedido([L(1, 'Sala', A1, 'Blackout Y', 'Off')]), (e) => e.status === 409 && /Blackout Y/.test(e.message));
  assert.throws(() => conferirDivisaoDoPedido([L(1, 'Sala', A1, 'Sheer X', 'Black')]), (e) => e.status === 409);
  conferirDivisaoDoPedido([L(1, 'Sala', A1, '', '')]);
});
