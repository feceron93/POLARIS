import PptxGenJS from 'pptxgenjs';
import {
  AppUser,
  PlanningRegistries,
  PurchaseOrder,
  Shipment,
} from '../types/planning';
import {
  getTwoWeekReadyAlerts,
  getVolumeBreakdown,
} from './formatters';

interface ExportProposalPptInput {
  orders: PurchaseOrder[];
  shipments: Shipment[];
  registries: PlanningRegistries;
  users: AppUser[];
}

const COLORS = {
  navy: '0F172A',
  slate800: '1E293B',
  slate600: '475569',
  slate500: '64748B',
  slate200: 'E2E8F0',
  slate100: 'F1F5F9',
  bgLight: 'F8FAFC',
  white: 'FFFFFF',
  blue: '2563EB',
  blueLight: 'EFF6FF',
  blueBorder: 'BFDBFE',
  sky: '0284C7',
  emerald: '059669',
  emeraldLight: 'ECFDF5',
  emeraldBorder: 'A7F3D0',
  amber: 'D97706',
  amberLight: 'FFFBEB',
  amberBorder: 'FDE68A',
  red: 'DC2626',
  redLight: 'FEF2F2',
  redBorder: 'FECACA',
};

function addSlideHeader(
  slide: PptxGenJS.Slide,
  pptx: PptxGenJS,
  tag: string,
  title: string,
  subtitle: string
) {
  slide.background = { color: COLORS.bgLight };

  slide.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 13.333,
    h: 0.08,
    fill: { color: COLORS.blue },
    line: { color: COLORS.blue, width: 0 },
  });

  slide.addText(tag.toUpperCase(), {
    x: 0.55,
    y: 0.28,
    w: 10,
    h: 0.24,
    fontFace: 'Arial',
    fontSize: 9,
    bold: true,
    color: COLORS.blue,
    charSpacing: 1.5,
  });

  slide.addText(title, {
    x: 0.55,
    y: 0.5,
    w: 12.2,
    h: 0.42,
    fontFace: 'Arial',
    fontSize: 22,
    bold: true,
    color: COLORS.navy,
  });

  slide.addText(subtitle, {
    x: 0.55,
    y: 0.92,
    w: 12.2,
    h: 0.28,
    fontFace: 'Arial',
    fontSize: 11,
    color: COLORS.slate600,
  });

  slide.addShape(pptx.ShapeType.line, {
    x: 0.55,
    y: 1.26,
    w: 12.23,
    h: 0,
    line: { color: COLORS.slate200, width: 1 },
  });
}

function addSlideFooter(
  slide: PptxGenJS.Slide,
  pptx: PptxGenJS,
  pageNumber: number,
  totalPages: number
) {
  slide.addShape(pptx.ShapeType.line, {
    x: 0.55,
    y: 7.06,
    w: 12.23,
    h: 0,
    line: { color: COLORS.slate200, width: 0.75 },
  });

  slide.addText(
    'POLARIS · Proposta de Plataforma Integrada (Planejamento de Produção & Embarque Internacional)',
    {
      x: 0.55,
      y: 7.12,
      w: 10.5,
      h: 0.26,
      fontFace: 'Arial',
      fontSize: 8.5,
      color: COLORS.slate500,
    }
  );

  slide.addText(`${pageNumber} / ${totalPages}`, {
    x: 11.4,
    y: 7.12,
    w: 1.38,
    h: 0.26,
    fontFace: 'Arial',
    fontSize: 8.5,
    bold: true,
    color: COLORS.slate600,
    align: 'right',
  });
}

export async function exportProposalPpt({
  orders,
  shipments,
  registries,
  users,
}: ExportProposalPptInput): Promise<void> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'POLARIS';
  pptx.company = 'Planejamento de Produção & Embarque Internacional';
  pptx.subject = 'Proposta de Desenvolvimento e Fluxograma de Processos';
  pptx.title = 'POLARIS — Apresentação da Plataforma e Fluxo de Processos';

  const volumes = getVolumeBreakdown(orders, shipments);
  const twoWeekAlerts = getTwoWeekReadyAlerts(orders, shipments);
  const totalSkus = orders.reduce((sum, o) => sum + o.skus.length, 0);
  const totalPages = 6;

  // =========================================================================
  // SLIDE 1: CAPA EXECUTIVA
  // =========================================================================
  const s1 = pptx.addSlide();
  s1.background = { color: COLORS.navy };

  s1.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 0.16,
    h: 7.5,
    fill: { color: COLORS.blue },
    line: { color: COLORS.blue, width: 0 },
  });

  // Ornamento sutil da Estrela Polar na capa escura
  s1.addShape(pptx.ShapeType.ellipse, {
    x: 9.75,
    y: 0.75,
    w: 2.8,
    h: 2.8,
    fill: { color: COLORS.navy },
    line: { color: '1E3A8A', width: 1 },
  });
  s1.addShape(pptx.ShapeType.star4, {
    x: 10.35,
    y: 1.35,
    w: 1.6,
    h: 1.6,
    fill: { color: '1E293B' },
    line: { color: '3B82F6', width: 1 },
  });

  s1.addShape(pptx.ShapeType.roundRect, {
    x: 0.8,
    y: 0.9,
    w: 5.1,
    h: 0.36,
    rectRadius: 0.08,
    fill: { color: COLORS.slate800 },
    line: { color: COLORS.blue, width: 1 },
  });
  s1.addText('PROPOSTA DE DESENVOLVIMENTO · VISÃO DE PROCESSO', {
    x: 0.9,
    y: 0.94,
    w: 4.9,
    h: 0.28,
    fontFace: 'Arial',
    fontSize: 9.5,
    bold: true,
    color: '93C5FD',
    align: 'center',
  });

  s1.addText('POLARIS', {
    x: 0.8,
    y: 1.48,
    w: 9.0,
    h: 0.8,
    fontFace: 'Arial',
    fontSize: 44,
    bold: true,
    color: COLORS.white,
    charSpacing: 4,
  });

  s1.addText('A estrela que orienta os navegadores.', {
    x: 0.8,
    y: 2.24,
    w: 9.0,
    h: 0.34,
    fontFace: 'Arial',
    fontSize: 13.5,
    italic: true,
    color: '93C5FD',
  });

  s1.addText(
    'Plataforma Integrada de Planejamento de Produção\ne Embarque Internacional de Calçados',
    {
      x: 0.8,
      y: 2.7,
      w: 9.5,
      h: 0.95,
      fontFace: 'Arial',
      fontSize: 21,
      color: 'CBD5E1',
    }
  );

  s1.addText(
    'Solução web desenvolvida para preencher os gaps operacionais entre o SAP S/4HANA e a operação diária — eliminando controles paralelos em Excel com rastreabilidade ponta a ponta por PO, SKU e Embarque.',
    {
      x: 0.8,
      y: 3.75,
      w: 10.4,
      h: 0.85,
      fontFace: 'Arial',
      fontSize: 13,
      color: '94A3B8',
    }
  );

  const coverKpis = [
    {
      value: `${orders.length} POs`,
      label: `${totalSkus.toLocaleString('pt-BR')} SKUs detalhados`,
    },
    {
      value: `${volumes.totalPairs.toLocaleString('pt-BR')}`,
      label: 'Pares em acompanhamento',
    },
    {
      value: `${registries.factories.length} Fábricas`,
      label: '4 Brasil + 1 Portugal',
    },
    {
      value: `${registries.destinationWarehouses.length} Warehouses`,
      label: 'Ciclo logístico em 6 etapas',
    },
  ];

  coverKpis.forEach((kpi, idx) => {
    const x = 0.8 + idx * 3.0;
    s1.addShape(pptx.ShapeType.roundRect, {
      x,
      y: 5.15,
      w: 2.78,
      h: 1.35,
      rectRadius: 0.08,
      fill: { color: COLORS.slate800 },
      line: { color: '334155', width: 1 },
    });
    s1.addText(kpi.value, {
      x: x + 0.2,
      y: 5.35,
      w: 2.38,
      h: 0.45,
      fontFace: 'Arial',
      fontSize: 20,
      bold: true,
      color: COLORS.white,
    });
    s1.addText(kpi.label, {
      x: x + 0.2,
      y: 5.88,
      w: 2.38,
      h: 0.4,
      fontFace: 'Arial',
      fontSize: 10.5,
      color: '94A3B8',
    });
  });

  s1.addText('Dezembro 2026 · Documento de Apresentação Funcional', {
    x: 0.8,
    y: 6.9,
    w: 11.5,
    h: 0.28,
    fontFace: 'Arial',
    fontSize: 9.5,
    color: '64748B',
  });

  // =========================================================================
  // SLIDE 2: CONTEXTO & OBJETIVOS (DO EXCEL PARA PLATAFORMA ÚNICA)
  // =========================================================================
  const s2 = pptx.addSlide();
  addSlideHeader(
    s2,
    pptx,
    'Contexto & Proposta de Valor',
    'Por que substituir as planilhas paralelas pelo POLARIS?',
    'O SAP S/4HANA permanece como ERP de origem dos pedidos; a plataforma resolve os fluxos operacionais que hoje dependem de Excel e e-mails manuais.'
  );

  // Left Column: Gaps Atuais
  s2.addShape(pptx.ShapeType.roundRect, {
    x: 0.55,
    y: 1.5,
    w: 5.9,
    h: 5.3,
    rectRadius: 0.08,
    fill: { color: COLORS.white },
    line: { color: COLORS.redBorder, width: 1.2 },
  });
  s2.addShape(pptx.ShapeType.rect, {
    x: 0.55,
    y: 1.5,
    w: 5.9,
    h: 0.48,
    fill: { color: COLORS.redLight },
    line: { color: COLORS.redBorder, width: 1 },
  });
  s2.addText('CENÁRIO ATUAL · GAPS EM EXCEL', {
    x: 0.78,
    y: 1.6,
    w: 5.4,
    h: 0.28,
    fontFace: 'Arial',
    fontSize: 11.5,
    bold: true,
    color: COLORS.red,
  });

  const gaps = [
    {
      title: '1. Controle fragmentado de Ex-Factory',
      desc: 'Atualizações de 1º XF e Last XF feitas manualmente em Excel, sem vínculo direto com o prazo (Deadline) de cada embarque.',
    },
    {
      title: '2. Falta de visibilidade de saldos parciais',
      desc: 'Dificuldade para controlar quais SKUs ou quantidades parciais de um pedido já foram embarcados e o que ficou livre.',
    },
    {
      title: '3. Risco de atraso sem aviso cruzado',
      desc: 'Quando a fábrica atrasa um item já alocado em booking, o time de Embarque Internacional não recebe alerta automático.',
    },
    {
      title: '4. Sem auditoria e custo consolidado/par',
      desc: 'Histórico disperso de revisões, instruções enviadas por e-mail e cálculo manual do custo de frete internacional por par.',
    },
  ];

  gaps.forEach((item, idx) => {
    const y = 2.15 + idx * 1.12;
    s2.addShape(pptx.ShapeType.roundRect, {
      x: 0.78,
      y,
      w: 5.44,
      h: 0.96,
      rectRadius: 0.06,
      fill: { color: COLORS.bgLight },
      line: { color: COLORS.slate200, width: 0.75 },
    });
    s2.addText(item.title, {
      x: 0.94,
      y: y + 0.1,
      w: 5.1,
      h: 0.26,
      fontFace: 'Arial',
      fontSize: 11,
      bold: true,
      color: COLORS.navy,
    });
    s2.addText(item.desc, {
      x: 0.94,
      y: y + 0.38,
      w: 5.1,
      h: 0.48,
      fontFace: 'Arial',
      fontSize: 9.8,
      color: COLORS.slate600,
    });
  });

  // Arrow between columns
  s2.addShape(pptx.ShapeType.rightArrow, {
    x: 6.53,
    y: 3.9,
    w: 0.32,
    h: 0.45,
    fill: { color: COLORS.blue },
    line: { color: COLORS.blue, width: 0 },
  });

  // Right Column: Solução POLARIS
  s2.addShape(pptx.ShapeType.roundRect, {
    x: 6.92,
    y: 1.5,
    w: 5.86,
    h: 5.3,
    rectRadius: 0.08,
    fill: { color: COLORS.white },
    line: { color: COLORS.blueBorder, width: 1.2 },
  });
  s2.addShape(pptx.ShapeType.rect, {
    x: 6.92,
    y: 1.5,
    w: 5.86,
    h: 0.48,
    fill: { color: COLORS.blueLight },
    line: { color: COLORS.blueBorder, width: 1 },
  });
  s2.addText('SOLUÇÃO POLARIS · PLATAFORMA INTEGRADA', {
    x: 7.15,
    y: 1.6,
    w: 5.4,
    h: 0.28,
    fontFace: 'Arial',
    fontSize: 11.5,
    bold: true,
    color: COLORS.blue,
  });

  const solutions = [
    {
      title: '1. Pedidos consolidados + SKUs detalhados',
      desc: '1 linha por PO na visão geral com abertura instantânea dos 15–30 SKUs, status de Revisão Técnica e Veja Reference vinculada.',
    },
    {
      title: '2. Pool dinâmico de Saldo a Embarcar',
      desc: 'Mostra somente pares livres por SKU/PO. Cortes ou reduções no embarque devolvem o saldo automaticamente ao pool.',
    },
    {
      title: '3. Radar de Alertas em tempo real',
      desc: 'Notificação imediata se Last XF ultrapassar Deadline e alerta automático de pedidos prontos em ≤14 dias sem instrução.',
    },
    {
      title: '4. Gestão de Embarque + Custo/Par + Auditoria',
      desc: '6 etapas logísticas, instrução automática por e-mail, conferência documental, OTIF mensal, frete/par e Log completo.',
    },
  ];

  solutions.forEach((item, idx) => {
    const y = 2.15 + idx * 1.12;
    s2.addShape(pptx.ShapeType.roundRect, {
      x: 7.15,
      y,
      w: 5.4,
      h: 0.96,
      rectRadius: 0.06,
      fill: { color: COLORS.emeraldLight },
      line: { color: COLORS.emeraldBorder, width: 0.75 },
    });
    s2.addText(item.title, {
      x: 7.31,
      y: y + 0.1,
      w: 5.08,
      h: 0.26,
      fontFace: 'Arial',
      fontSize: 11,
      bold: true,
      color: COLORS.navy,
    });
    s2.addText(item.desc, {
      x: 7.31,
      y: y + 0.38,
      w: 5.08,
      h: 0.48,
      fontFace: 'Arial',
      fontSize: 9.8,
      color: COLORS.slate600,
    });
  });

  addSlideFooter(s2, pptx, 2, totalPages);

  // =========================================================================
  // SLIDE 3: FLUXOGRAMA SIMPLES E CLARO DAS ETAPAS DO PROCESSO
  // =========================================================================
  const s3 = pptx.addSlide();
  addSlideHeader(
    s3,
    pptx,
    'Fluxograma Ponta a Ponta',
    'Etapas do Processo: da Produção ao Recebimento no CD',
    'Visão clara de como os pedidos entram, passam pelo planejamento fabril, geram saldo embarque e percorrem as 6 etapas logísticas.'
  );

  const flowBoxes = [
    {
      step: 'ETAPA 1 · ORIGEM SAP',
      title: 'Pedidos SAP / XML\nenviados às Fábricas',
      headerColor: COLORS.slate800,
      borderColor: COLORS.slate200,
      bullets: [
        '• Base XML já enviada às 5 fábricas (4 Brasil + 1 Portugal)',
        '• Consolidado por PO (1 linha/pedido) + 15 a 30 SKUs internos',
        '• Dados: Drop, Segmento, Pares, Valor, WH Date e Destino',
      ],
    },
    {
      step: 'ETAPA 2 · PRODUÇÃO',
      title: 'Planejamento Fabril\n& Revisão Técnica',
      headerColor: COLORS.blue,
      borderColor: COLORS.blueBorder,
      bullets: [
        '• Controle de 1º XF, Last XF e motivo de desvio por SKU',
        '• Liberação ou Pendência da Revisão Técnica',
        '• Alerta se Last XF > Deadline ou pronto em ≤14d sem instrução',
      ],
    },
    {
      step: 'ETAPA 3 · PONTE LOGÍSTICA',
      title: 'Saldo a Embarcar\n& Criação de Embarque',
      headerColor: COLORS.sky,
      borderColor: COLORS.blueBorder,
      bullets: [
        '• Exibe apenas pares ainda não alocados (inteiros ou parciais)',
        '• Gera Veja Reference automática (ex: SM CLO-1, PM US-1)',
        '• Regra: Agente vazio = Em Cotação | Selecionado = Sem Cotação',
      ],
    },
    {
      step: 'ETAPA 4 · LOGÍSTICA',
      title: 'Gestão do Embarque\n& Entrega no CD',
      headerColor: COLORS.emerald,
      borderColor: COLORS.emeraldBorder,
      bullets: [
        '• E-mail de instrução, Booking, Draft, Navio e ETD/ETA',
        '• Conferência documental por Fábrica, PO, Modelo e SKU',
        '• Atualiza Veja Reference na tela de Pedidos + Custo/Par',
      ],
    },
  ];

  flowBoxes.forEach((box, idx) => {
    const x = 0.55 + idx * 3.12;
    const w = 2.86;
    const y = 1.48;
    const h = 2.78;

    s3.addShape(pptx.ShapeType.roundRect, {
      x,
      y,
      w,
      h,
      rectRadius: 0.08,
      fill: { color: COLORS.white },
      line: { color: box.borderColor, width: 1.2 },
    });

    s3.addShape(pptx.ShapeType.rect, {
      x,
      y,
      w,
      h: 0.34,
      fill: { color: box.headerColor },
      line: { color: box.headerColor, width: 0 },
    });

    s3.addText(box.step, {
      x: x + 0.12,
      y: y + 0.05,
      w: w - 0.24,
      h: 0.24,
      fontFace: 'Arial',
      fontSize: 8.5,
      bold: true,
      color: COLORS.white,
    });

    s3.addText(box.title, {
      x: x + 0.14,
      y: y + 0.44,
      w: w - 0.28,
      h: 0.54,
      fontFace: 'Arial',
      fontSize: 12,
      bold: true,
      color: COLORS.navy,
    });

    s3.addText(box.bullets.join('\n'), {
      x: x + 0.14,
      y: y + 1.04,
      w: w - 0.28,
      h: 1.62,
      fontFace: 'Arial',
      fontSize: 9.2,
      color: COLORS.slate600,
      valign: 'top',
    });

    if (idx < flowBoxes.length - 1) {
      s3.addShape(pptx.ShapeType.rightArrow, {
        x: x + w + 0.04,
        y: y + 1.2,
        w: 0.18,
        h: 0.32,
        fill: { color: COLORS.blue },
        line: { color: COLORS.blue, width: 0 },
      });
    }
  });

  // Middle Section: 6-Stage Shipment Lifecycle Chevrons
  s3.addShape(pptx.ShapeType.roundRect, {
    x: 0.55,
    y: 4.44,
    w: 12.23,
    h: 1.32,
    rectRadius: 0.08,
    fill: { color: COLORS.white },
    line: { color: COLORS.slate200, width: 1 },
  });

  s3.addText(
    'SEQUÊNCIA OFICIAL DAS 6 ETAPAS DO EMBARQUE INTERNACIONAL',
    {
      x: 0.75,
      y: 4.54,
      w: 11.8,
      h: 0.24,
      fontFace: 'Arial',
      fontSize: 9,
      bold: true,
      color: COLORS.slate500,
      charSpacing: 1,
    }
  );

  const stages = [
    {
      num: '01',
      name: 'Planejado',
      sub: 'Pode iniciar Em Cotação',
      bg: COLORS.slate100,
      fg: COLORS.navy,
      subColor: COLORS.amber,
    },
    {
      num: '02',
      name: 'Instrução Enviada',
      sub: 'Opção interna Em Cotação',
      bg: COLORS.blueLight,
      fg: COLORS.blue,
      subColor: COLORS.amber,
    },
    {
      num: '03',
      name: 'Booking Confirmado',
      sub: 'Booking, Draft e Navio',
      bg: COLORS.blueLight,
      fg: COLORS.blue,
      subColor: COLORS.slate600,
    },
    {
      num: '04',
      name: 'Em Trânsito',
      sub: 'Sailing, ETD e ETA ativos',
      bg: 'E0F2FE',
      fg: COLORS.sky,
      subColor: COLORS.slate600,
    },
    {
      num: '05',
      name: 'No Destino',
      sub: 'Porto/Aeroporto destino',
      bg: COLORS.emeraldLight,
      fg: COLORS.emerald,
      subColor: COLORS.slate600,
    },
    {
      num: '06',
      name: 'Entregue no CD',
      sub: 'Recebido no Warehouse',
      bg: COLORS.emerald,
      fg: COLORS.white,
      subColor: 'D1FAE5',
    },
  ];

  stages.forEach((st, idx) => {
    const x = 0.72 + idx * 1.99;
    const w = 1.94;
    s3.addShape(pptx.ShapeType.chevron, {
      x,
      y: 4.86,
      w,
      h: 0.74,
      fill: { color: st.bg },
      line: { color: COLORS.white, width: 1 },
    });
    s3.addText(`${st.num}. ${st.name}`, {
      x: x + 0.16,
      y: 4.94,
      w: w - 0.3,
      h: 0.28,
      fontFace: 'Arial',
      fontSize: 9.3,
      bold: true,
      color: st.fg,
      align: 'center',
    });
    s3.addText(st.sub, {
      x: x + 0.16,
      y: 5.24,
      w: w - 0.3,
      h: 0.26,
      fontFace: 'Arial',
      fontSize: 7.8,
      color: st.subColor,
      align: 'center',
    });
  });

  // Bottom Row: 3 Automated Loop Rules
  const bottomRules = [
    {
      title: 'Loop de Corte & Embarque Parcial',
      body: 'Se um SKU atrasar dentro do embarque, é possível reduzir os pares ou remover o item: o saldo retorna automaticamente para Saldo a Embarcar.',
      bg: COLORS.amberLight,
      border: COLORS.amberBorder,
      titleColor: COLORS.amber,
    },
    {
      title: 'Alertas Cruzados Automáticos',
      body: 'Alterar Last XF além do Deadline dispara alerta crítico ao time logístico; pedidos prontos em ≤ 14 dias sem instrução aparecem na Visão Geral.',
      bg: COLORS.redLight,
      border: COLORS.redBorder,
      titleColor: COLORS.red,
    },
    {
      title: 'Rastreabilidade & Indicadores Contínuos',
      body: 'Toda ação grava Log de Alterações (usuário, hora, antes → depois) e atualiza em tempo real os painéis de OTIF Fabril e Custo de Frete/Par.',
      bg: COLORS.blueLight,
      border: COLORS.blueBorder,
      titleColor: COLORS.blue,
    },
  ];

  bottomRules.forEach((rule, idx) => {
    const x = 0.55 + idx * 4.14;
    const w = 3.95;
    s3.addShape(pptx.ShapeType.roundRect, {
      x,
      y: 5.92,
      w,
      h: 0.98,
      rectRadius: 0.06,
      fill: { color: rule.bg },
      line: { color: rule.border, width: 1 },
    });
    s3.addText(rule.title, {
      x: x + 0.14,
      y: 6.0,
      w: w - 0.28,
      h: 0.24,
      fontFace: 'Arial',
      fontSize: 9.8,
      bold: true,
      color: rule.titleColor,
    });
    s3.addText(rule.body, {
      x: x + 0.14,
      y: 6.25,
      w: w - 0.28,
      h: 0.58,
      fontFace: 'Arial',
      fontSize: 8.6,
      color: COLORS.slate800,
    });
  });

  addSlideFooter(s3, pptx, 3, totalPages);

  // =========================================================================
  // SLIDE 4: O QUE É CONTROLADO NO SITE (MÓDULOS OPERACIONAIS)
  // =========================================================================
  const s4 = pptx.addSlide();
  addSlideHeader(
    s4,
    pptx,
    'Escopo Funcional · Telas Principais',
    'O que é Controlado no Site (Módulos Operacionais)',
    'Cada tela foi desenhada para substituir planilhas específicas, mantendo visão agregada fácil e detalhamento completo com um clique.'
  );

  const coreModules = [
    {
      tag: 'TELA 1 · VISÃO GERAL',
      title: 'Painel Executivo & Radar de Alertas',
      accent: COLORS.navy,
      items: [
        '• Volume de pares em cada fabricante + saldo livre sem booking',
        '• Volume revisado (liberado) vs. pendente de revisão técnica',
        '• Funil logístico: Sem Instrução, Instruído, Embarcado e Entregue',
        '• Quantidade total de pedidos (POs) e embarques/bookings ativos',
        `• Alertas de pedidos prontos em ≤14 dias sem instrução (${twoWeekAlerts.length} ativos na base) e conflitos XF vs. Deadline`,
      ],
    },
    {
      tag: 'TELA 2 · PEDIDOS (PRODUÇÃO)',
      title: 'Gestão por Pedido (PO) e SKUs Internos',
      accent: COLORS.blue,
      items: [
        '• 1 linha única por pedido: Drop, Nº Pedido, Segmento, Fábrica, Pares, Valor, 1º XF, Last XF, Status, Revisão, Destino, Customer, WH Date e Veja Reference',
        '• Ao abrir o pedido: lista de todos os SKUs com quantidade, valor, cubagem e datas individuais de Ex-Factory',
        '• Edição de Last XF + motivo de desvio e aprovação de Revisão Técnica',
        '• Exportação CSV completa da carteira filtrada',
      ],
    },
    {
      tag: 'TELA 3 · SALDO A EMBARCAR',
      title: 'Controle de Saldo Livre & Criação de Embarque',
      accent: COLORS.sky,
      items: [
        '• Exibe exclusivamente pedidos/SKUs com saldo ainda não alocado, inclusive saldos parciais remanescentes',
        '• Permite combinar múltiplos POs e múltiplas fábricas em um embarque',
        '• Criação enxuta: exige apenas Veja Reference + Modal (datas, navio, booking e inbound são opcionais)',
        '• Regra automática: se Agente de Cargas ficar vazio, embarque nasce marcado como Em Cotação',
      ],
    },
    {
      tag: 'TELA 4 · EMBARQUES INTERNACIONAIS',
      title: 'Acompanhamento Logístico & Conferência',
      accent: COLORS.emerald,
      items: [
        '• Tabela master: Freight Booking, Veja Ref, Fábricas, Booking, Draft, Sailing Date, ETD, ETA, Origin, Destination e Cargo',
        '• Visão interna completa: 6 etapas, equipamentos/containers, pares, valor, cubagem, parceiros e status da instrução',
        '• Filtros de Conferência Documental por botão de Fábrica, PO, Modelo e SKU com recálculo imediato do cabeçalho',
        '• Geração de e-mail pronto de Instrução de Embarque por fábrica',
      ],
    },
  ];

  coreModules.forEach((mod, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 0.55 + col * 6.22;
    const y = 1.48 + row * 2.76;
    const w = 6.0;
    const h = 2.58;

    s4.addShape(pptx.ShapeType.roundRect, {
      x,
      y,
      w,
      h,
      rectRadius: 0.08,
      fill: { color: COLORS.white },
      line: { color: COLORS.slate200, width: 1 },
    });

    s4.addShape(pptx.ShapeType.rect, {
      x,
      y,
      w: 0.08,
      h,
      fill: { color: mod.accent },
      line: { color: mod.accent, width: 0 },
    });

    s4.addText(mod.tag, {
      x: x + 0.22,
      y: y + 0.14,
      w: w - 0.36,
      h: 0.22,
      fontFace: 'Arial',
      fontSize: 8.5,
      bold: true,
      color: mod.accent,
    });

    s4.addText(mod.title, {
      x: x + 0.22,
      y: y + 0.36,
      w: w - 0.36,
      h: 0.32,
      fontFace: 'Arial',
      fontSize: 13,
      bold: true,
      color: COLORS.navy,
    });

    s4.addText(mod.items.join('\n'), {
      x: x + 0.22,
      y: y + 0.74,
      w: w - 0.36,
      h: 1.72,
      fontFace: 'Arial',
      fontSize: 9.2,
      color: COLORS.slate600,
      valign: 'top',
    });
  });

  addSlideFooter(s4, pptx, 4, totalPages);

  // =========================================================================
  // SLIDE 5: RELATÓRIOS, AUDITORIA E AJUSTES (GOVERNANÇA)
  // =========================================================================
  const s5 = pptx.addSlide();
  addSlideHeader(
    s5,
    pptx,
    'Escopo Funcional · Governança & Inteligência',
    'Relatórios Gerenciais, Auditoria e Cadastros em Ajustes',
    'Além da operação diária, o sistema consolida indicadores de desempenho dos fornecedores, custos de frete por par e trilha completa de auditoria.'
  );

  const govCards = [
    {
      badge: 'RELATÓRIOS & CUSTOS',
      title: 'Desempenho Fabril & Frete / Par',
      color: COLORS.blue,
      bg: COLORS.blueLight,
      points: [
        'Desempenho Mensal por Fornecedor:',
        '• Volume total vs. alocado em embarques',
        '• OTIF Ex-Factory (% de SKUs no prazo)',
        '• Desvio médio em dias e motivos recorrentes',
        '• Taxa de revisões técnicas liberadas',
        '',
        'Custo de Frete Internacional / Par:',
        '• Vinculação de cotação (USD, EUR ou BRL)',
        '• Rateio automático por par embarcado e por fábrica',
        '• Exportação CSV pronta para fechamento gerencial',
      ],
    },
    {
      badge: 'LOG DE ALTERAÇÕES',
      title: 'Rastreabilidade Total no Sistema',
      color: COLORS.emerald,
      bg: COLORS.emeraldLight,
      points: [
        'Registro automático de toda ação crítica:',
        '• Atualizações de data Last XF e motivo',
        '• Liberação ou pendência de Revisão Técnica',
        '• Criação, edição de status e "Em Cotação"',
        '• Cortes parciais e remoção de SKUs atrasados',
        '• Disparo de instruções e cotações salvas',
        '• Inclusões/exclusões na aba Ajustes',
        '',
        'Detalhes auditáveis:',
        '• Usuário ativo, papel, data/hora e Antes → Depois',
      ],
    },
    {
      badge: 'AJUSTES (CADASTROS MESTRES)',
      title: 'Autonomia de Gestão de Parceiros',
      color: COLORS.amber,
      bg: COLORS.amberLight,
      points: [
        'Cadastro dinâmico sem depender de TI:',
        '• Fabricantes (código, cidade/país e e-mail PCP)',
        '• Agentes de Cargas (Forwarders)',
        '• Transportadores rodoviários de coleta',
        '• Despachantes aduaneiros',
        '• Portos/Origens (com prefixo S/N/E/C/P e modal padrão)',
        '• Portos/Warehouses Destino (com código da Veja Ref)',
        '',
        'Nomenclatura Inteligente:',
        '• Gera Veja Reference sequencial (ex: SM CLO-1, NA LOG-1)',
      ],
    },
  ];

  govCards.forEach((card, idx) => {
    const x = 0.55 + idx * 4.14;
    const w = 3.95;
    s5.addShape(pptx.ShapeType.roundRect, {
      x,
      y: 1.5,
      w,
      h: 5.3,
      rectRadius: 0.08,
      fill: { color: COLORS.white },
      line: { color: COLORS.slate200, width: 1 },
    });

    s5.addShape(pptx.ShapeType.rect, {
      x,
      y: 1.5,
      w,
      h: 0.44,
      fill: { color: card.bg },
      line: { color: COLORS.slate200, width: 0.75 },
    });

    s5.addText(card.badge, {
      x: x + 0.16,
      y: 1.59,
      w: w - 0.32,
      h: 0.26,
      fontFace: 'Arial',
      fontSize: 9.5,
      bold: true,
      color: card.color,
    });

    s5.addText(card.title, {
      x: x + 0.18,
      y: 2.06,
      w: w - 0.36,
      h: 0.36,
      fontFace: 'Arial',
      fontSize: 13,
      bold: true,
      color: COLORS.navy,
    });

    s5.addText(card.points.join('\n'), {
      x: x + 0.18,
      y: 2.52,
      w: w - 0.36,
      h: 4.1,
      fontFace: 'Arial',
      fontSize: 9.4,
      color: COLORS.slate600,
      valign: 'top',
    });
  });

  addSlideFooter(s5, pptx, 5, totalPages);

  // =========================================================================
  // SLIDE 6: REDE LOGÍSTICA, FÁBRICAS & PERFIS DE ACESSO
  // =========================================================================
  const s6 = pptx.addSlide();
  addSlideHeader(
    s6,
    pptx,
    'Estrutura Operacional & Segurança',
    'Rede Produtiva, Warehouses, Portos e Perfis de Acesso',
    'Parametrização mapeada para a operação global da marca, respeitando segregação de funções entre Produção, Embarque, Gestão e Consulta.'
  );

  // Left: Fábricas, Warehouses e Portos
  s6.addShape(pptx.ShapeType.roundRect, {
    x: 0.55,
    y: 1.5,
    w: 5.95,
    h: 5.3,
    rectRadius: 0.08,
    fill: { color: COLORS.white },
    line: { color: COLORS.slate200, width: 1 },
  });

  s6.addText('REDE FABRIL E DESTINOS CONFIGURADOS', {
    x: 0.78,
    y: 1.66,
    w: 5.5,
    h: 0.26,
    fontFace: 'Arial',
    fontSize: 10,
    bold: true,
    color: COLORS.blue,
  });

  const factoryLines = registries.factories
    .map((f) => `• ${f.code} — ${f.shortName} (${f.city}/${f.state})`)
    .join('\n');

  s6.addShape(pptx.ShapeType.roundRect, {
    x: 0.78,
    y: 2.0,
    w: 5.49,
    h: 1.62,
    rectRadius: 0.06,
    fill: { color: COLORS.bgLight },
    line: { color: COLORS.slate200, width: 0.75 },
  });
  s6.addText(`${registries.factories.length} Fábricas Parceiras (Brasil + Portugal)`, {
    x: 0.92,
    y: 2.08,
    w: 5.2,
    h: 0.24,
    fontFace: 'Arial',
    fontSize: 10.2,
    bold: true,
    color: COLORS.navy,
  });
  s6.addText(factoryLines, {
    x: 0.92,
    y: 2.34,
    w: 5.2,
    h: 1.22,
    fontFace: 'Arial',
    fontSize: 8.8,
    color: COLORS.slate600,
  });

  const whList = registries.destinationWarehouses
    .map((d) => `${d.facility} (${d.city})`)
    .join(' · ');

  s6.addShape(pptx.ShapeType.roundRect, {
    x: 0.78,
    y: 3.74,
    w: 5.49,
    h: 1.52,
    rectRadius: 0.06,
    fill: { color: COLORS.bgLight },
    line: { color: COLORS.slate200, width: 0.75 },
  });
  s6.addText(
    `${registries.destinationWarehouses.length} CDs Destino & Portos Internacionais`,
    {
      x: 0.92,
      y: 3.82,
      w: 5.2,
      h: 0.24,
      fontFace: 'Arial',
      fontSize: 10.2,
      bold: true,
      color: COLORS.navy,
    }
  );
  s6.addText(whList, {
    x: 0.92,
    y: 4.1,
    w: 5.2,
    h: 1.08,
    fontFace: 'Arial',
    fontSize: 8.9,
    color: COLORS.slate600,
  });

  const originList = registries.originPorts
    .map((p) => `${p.name} (${p.code})`)
    .join(' · ');

  s6.addShape(pptx.ShapeType.roundRect, {
    x: 0.78,
    y: 5.38,
    w: 5.49,
    h: 1.24,
    rectRadius: 0.06,
    fill: { color: COLORS.blueLight },
    line: { color: COLORS.blueBorder, width: 0.75 },
  });
  s6.addText('Portos de Origem & Modais Suportados', {
    x: 0.92,
    y: 5.46,
    w: 5.2,
    h: 0.24,
    fontFace: 'Arial',
    fontSize: 10.2,
    bold: true,
    color: COLORS.blue,
  });
  s6.addText(
    `Origens: ${originList}\nModais: Marítimo · Aéreo · Rodoviário`,
    {
      x: 0.92,
      y: 5.74,
      w: 5.2,
      h: 0.8,
      fontFace: 'Arial',
      fontSize: 8.9,
      color: COLORS.slate800,
    }
  );

  // Right: Perfis de Acesso (RBAC)
  s6.addShape(pptx.ShapeType.roundRect, {
    x: 6.72,
    y: 1.5,
    w: 6.06,
    h: 5.3,
    rectRadius: 0.08,
    fill: { color: COLORS.white },
    line: { color: COLORS.slate200, width: 1 },
  });

  s6.addText('PERFIS DE USUÁRIOS E PERMISSÕES', {
    x: 6.95,
    y: 1.66,
    w: 5.6,
    h: 0.26,
    fontFace: 'Arial',
    fontSize: 10,
    bold: true,
    color: COLORS.emerald,
  });

  const roleGroups = [
    {
      title: `Fernando · ${users.find((u) => u.id === 'fernando')?.role || 'Coordenador de Planejamento'}`,
      desc: 'Gerencia todas as informações do sistema: edita pedidos, revisões técnicas, embarques, cadastros em Ajustes e acompanha todo o Log de Alterações.',
      color: COLORS.navy,
      bg: COLORS.slate100,
    },
    {
      title: 'Claudineia e Sandro · Planejamento de Produção',
      desc: 'Atualizam datas de Ex-Factory, extraem relatórios e visualizam dados de produção. Visualizam embarques em modo consulta (sem editar).',
      color: COLORS.blue,
      bg: COLORS.blueLight,
    },
    {
      title: 'Gabriela, Mariane e Alana · Embarque Internacional',
      desc: 'Gerenciam embarques, criam e alteram instruções, cotações e alocações parciais; extraem relatórios. Visualizam pedidos sem editar produção.',
      color: COLORS.emerald,
      bg: COLORS.emeraldLight,
    },
    {
      title: 'LOGAMONT · Consulta / Auditoria Externa',
      desc: 'Visualiza pedidos de produção e embarques internacionais sem permissão de edição, podendo extrair relatórios em CSV.',
      color: COLORS.amber,
      bg: COLORS.amberLight,
    },
  ];

  roleGroups.forEach((rg, idx) => {
    const y = 2.02 + idx * 1.17;
    s6.addShape(pptx.ShapeType.roundRect, {
      x: 6.95,
      y,
      w: 5.6,
      h: 1.03,
      rectRadius: 0.06,
      fill: { color: rg.bg },
      line: { color: COLORS.slate200, width: 0.75 },
    });
    s6.addText(rg.title, {
      x: 7.12,
      y: y + 0.1,
      w: 5.26,
      h: 0.26,
      fontFace: 'Arial',
      fontSize: 10.5,
      bold: true,
      color: rg.color,
    });
    s6.addText(rg.desc, {
      x: 7.12,
      y: y + 0.38,
      w: 5.26,
      h: 0.58,
      fontFace: 'Arial',
      fontSize: 9,
      color: COLORS.slate800,
    });
  });

  addSlideFooter(s6, pptx, 6, totalPages);

  const fileName = `POLARIS_Apresentacao_Fluxograma_${new Date()
    .toISOString()
    .slice(0, 10)}.pptx`;
  await pptx.writeFile({ fileName });
}
