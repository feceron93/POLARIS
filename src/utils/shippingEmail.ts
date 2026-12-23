import {
  ConsolidationRequest,
  ConsolidationRequestItem,
  DestinationWarehouse,
  Factory,
  PurchaseOrder,
  PurchaseOrderSku,
  Shipment,
  VejaSubsidiary,
} from '../types/planning';
import { formatDateBR, formatPairs } from './formatters';

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = 'text/plain'
) {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8;` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface ShippingEmailContextData {
  subsidiaries?: VejaSubsidiary[];
  destinationWarehouses?: DestinationWarehouse[];
}

export function buildShippingInstructionEmail(
  shipment: Shipment,
  factory: Factory,
  factoryItems: {
    order: PurchaseOrder;
    sku: PurchaseOrderSku;
    allocatedPairs: number;
  }[],
  context?: ShippingEmailContextData
): {
  subject: string;
  to: string;
  body: string;
  matchedSubsidiaries: VejaSubsidiary[];
  unmatchedPlantCodes: string[];
} {
  const totalPairs = factoryItems.reduce((s, x) => s + x.allocatedPairs, 0);
  const freightBookingLabel = shipment.freightBooking || 'A definir';
  const carrierBookingLabel = shipment.carrierBooking || 'A definir';
  const refLabel = `${shipment.vejaReference} (${shipment.modalType})`;

  const plantCodes = Array.from(
    new Set(
      factoryItems
        .map(({ order }) => (order.segment || '').trim().toUpperCase())
        .filter(Boolean)
    )
  );

  const allSubsidiaries = context?.subsidiaries || [];
  const matchedSubsidiaries = allSubsidiaries.filter((sub) =>
    sub.plantCodes.some((p) => plantCodes.includes(p.trim().toUpperCase()))
  );
  const coveredPlants = new Set(
    matchedSubsidiaries.flatMap((s) =>
      s.plantCodes.map((p) => p.trim().toUpperCase())
    )
  );
  const unmatchedPlantCodes = plantCodes.filter((c) => !coveredPlants.has(c));

  const matchedWarehouse = (context?.destinationWarehouses || []).find(
    (w) =>
      w.facility.toUpperCase() === shipment.destinationFacility.toUpperCase()
  );
  const warehouseAddress =
    shipment.destinationWarehouseAddress || matchedWarehouse?.address;

  const poListText = factoryItems
    .map(
      ({ order, sku, allocatedPairs }) =>
        `- PO ${order.poNumber} (Planta: ${order.segment}) | SKU ${sku.materialCode} · ${sku.model} (${sku.color}) | Embarcar: ${formatPairs(allocatedPairs)} (de ${sku.pairs}p) | QC: ${order.qualityControlReq} | Selo: ${order.shoeBoxSeal}`
    )
    .join('\n');

  const subject = `[INSTRUÇÃO DE EMBARQUE] ${refLabel} · Booking ${carrierBookingLabel} — ${factory.code} — Deadline ${formatDateBR(shipment.cargoDeadline)}`;

  const carrierLine =
    shipment.modalType === 'Rodoviário'
      ? ''
      : `\n- Booking Cia ${shipment.modalType === 'Aéreo' ? 'Aérea' : 'Marítima'}: ${carrierBookingLabel}${shipment.shippingLine ? ` (${shipment.shippingLine})` : ''}`;
  const vesselLine =
    shipment.modalType === 'Rodoviário'
      ? ''
      : shipment.modalType === 'Aéreo'
      ? `\n- Voo Nº: ${shipment.voyage || 'A definir'}`
      : `\n- Navio / Viagem: ${shipment.vessel || 'A definir'} · ${shipment.voyage || '—'}`;
  const docLabel =
    shipment.modalType === 'Aéreo'
      ? 'AWB'
      : shipment.modalType === 'Rodoviário'
      ? 'CRT'
      : 'HBL';

  const destPortLine = shipment.destinationPortCode
    ? `\n- Porto de Destino: ${shipment.destinationPortCode}${shipment.destinationPortName ? ` — ${shipment.destinationPortName}` : ''}`
    : '';
  const warehouseAddressLine = warehouseAddress
    ? `\n- Endereço CD de Destino: ${warehouseAddress}`
    : '';

  const subsidiarySection =
    matchedSubsidiaries.length > 0
      ? matchedSubsidiaries
          .map((sub) => {
            const matchingPlants = sub.plantCodes.filter((p) =>
              plantCodes.includes(p.trim().toUpperCase())
            );
            return [
              `- Razão Social (Consignee / Faturamento): ${sub.name}`,
              `  Registro Fiscal (VAT / EIN / CNPJ): ${sub.taxId}`,
              `  Endereço: ${sub.address} (${sub.country})`,
              `  Planta(s) dos Pedidos: ${matchingPlants.join(', ')}`,
              sub.contactEmail ? `  E-mail Fiscal: ${sub.contactEmail}` : '',
              sub.notes ? `  Observações: ${sub.notes}` : '',
            ]
              .filter(Boolean)
              .join('\n');
          })
          .join('\n\n')
      : `- Atenção: Nenhuma Subsidiária VEJA vinculada para a(s) planta(s) ${plantCodes.join(', ') || 'dos pedidos'}. Verificar em Ajustes → Subsidiárias VEJA.`;

  const primarySubsidiaryLabel =
    matchedSubsidiaries.length > 0
      ? matchedSubsidiaries.map((s) => `${s.name} (${s.taxId})`).join(' / ')
      : 'a subsidiária VEJA indicada nos pedidos';

  const consigneeSection = shipment.consigneeInfo
    ? `\n\n2B. CONSIGNEE CONFIRMADO PELA ADV${shipment.consolidationRequestCode ? ` (${shipment.consolidationRequestCode})` : ''}\n- Razão Social / Consignee: ${shipment.consigneeInfo.name}${shipment.consigneeInfo.taxId ? `\n- Registro Fiscal: ${shipment.consigneeInfo.taxId}` : ''}\n- Endereço: ${shipment.consigneeInfo.address}${shipment.consigneeInfo.city ? ` · ${shipment.consigneeInfo.city}` : ''}${shipment.consigneeInfo.country ? ` (${shipment.consigneeInfo.country})` : ''}${shipment.consigneeInfo.contactName || shipment.consigneeInfo.contactEmail ? `\n- Contato: ${[shipment.consigneeInfo.contactName, shipment.consigneeInfo.contactEmail].filter(Boolean).join(' · ')}` : ''}${shipment.consigneeInfo.notifyParty ? `\n- Notify Party: ${shipment.consigneeInfo.notifyParty}` : ''}`
    : '';

  const body = `Prezado(a) ${factory.contactName} (${factory.name}),

Seguem abaixo as instruções oficiais de embarque internacional referentes à Veja Reference ${shipment.vejaReference} (${shipment.modalType})${shipment.modalType !== 'Rodoviário' ? ` — Booking Cia: ${carrierBookingLabel}` : ''} · Freight Booking (SAP): ${freightBookingLabel}.

1. DADOS DO EMBARQUE
- Modal: ${shipment.modalType}
- Freight Booking (SAP S/4HANA): ${freightBookingLabel}${carrierLine}
- Agente de Cargas Origem: ${shipment.freightForwarder || 'A definir'}${shipment.destinationForwarder ? `\n- Agente de Cargas Destino: ${shipment.destinationForwarder}` : ''}${shipment.carrierName ? `\n- Transportador: ${shipment.carrierName}` : ''}${shipment.customsBroker ? `\n- Despachante: ${shipment.customsBroker}` : ''}
- Equipamento: ${shipment.equipmentCount} × ${shipment.equipmentType}${shipment.containerNumbers ? ` (${shipment.containerNumbers})` : ''}${shipment.transportDocNumber ? `\n- Nº ${docLabel}: ${shipment.transportDocNumber}` : ''}${vesselLine}
- Porto / Local de Origem: ${shipment.originCode} — ${shipment.originName}${destPortLine}
- CD de Destino (Armazém): ${shipment.destinationFacility} (${shipment.destinationCity})${warehouseAddressLine}
- Deadline Draft: ${formatDateBR(shipment.cargoDeadline)}
- ETD Previsto: ${formatDateBR(shipment.etdDate)}
- ETA Previsto: ${formatDateBR(shipment.etaDate)}

2. DADOS DA SUBSIDIÁRIA VEJA (FATURAMENTO / CONSIGNEE)
${subsidiarySection}${consigneeSection}

3. PEDIDOS & SKUs LIBERADOS (${formatPairs(totalPairs)})
${poListText}

4. ORIENTAÇÕES DOCUMENTAIS
- Emitir Commercial Invoice e Packing List em nome de ${shipment.consigneeInfo?.name || primarySubsidiaryLabel}, discriminando Veja Ref ${shipment.vejaReference}, Booking ${carrierBookingLabel} e Freight Booking SAP ${freightBookingLabel}.
- Enviar Draft para conferência até 48h antes do Deadline (${formatDateBR(shipment.cargoDeadline)}).

Atenciosamente,
Planejamento de Embarque Internacional`;

  return {
    subject,
    to: factory.contactEmail,
    body,
    matchedSubsidiaries,
    unmatchedPlantCodes,
  };
}

export function buildPackingListRequestEmail(
  request: ConsolidationRequest,
  factory: Factory,
  factoryItems: ConsolidationRequestItem[],
  destinationWarehouse?: DestinationWarehouse
): {
  subject: string;
  to: string;
  body: string;
} {
  const totalPairs = factoryItems.reduce((s, i) => s + i.requestedPairs, 0);
  const totalCubage = factoryItems.reduce((s, i) => s + i.cubageM3, 0);
  const poCount = new Set(factoryItems.map((i) => i.poNumber)).size;

  const linesText = factoryItems
    .map(
      (i) =>
        `- PO ${i.poNumber} (${i.seasonDrop}) | SKU ${i.materialCode} · ${i.model} · ${i.color} | ${formatPairs(i.requestedPairs)} | Cubagem est.: ${i.cubageM3.toFixed(2)} m³`
    )
    .join('\n');

  const destLabel = destinationWarehouse
    ? `${destinationWarehouse.facility} (${destinationWarehouse.city})`
    : request.destinationHub;

  const subject = `[SOLICITAÇÃO DE PACKING LIST] ${request.requestCode} — ${factory.code} → ${request.destinationHub} (${formatPairs(totalPairs)})`;

  const body = `Prezado(a) ${factory.contactName} (${factory.name}),

Recebemos da equipe comercial (ADV) a programação de embarque ${request.requestCode} com destino ${destLabel} (Modal previsto: ${request.confirmedModal || request.suggestedModal}${request.desiredDate ? ` · Previsão desejada: ${formatDateBR(request.desiredDate)}` : ''}).

Para darmos sequência à validação logística junto ao cliente/ADV e posterior emissão da Instrução de Embarque, solicitamos o envio do PACKING LIST preliminar com:
- Quantidade total de caixas/volumes
- Peso bruto (kg) e peso líquido (kg)
- Cubagem exata (m³) e dimensões por caixa

RESUMO DOS PEDIDOS (${poCount} PO(s) · ${formatPairs(totalPairs)} · ${totalCubage.toFixed(2)} m³ est.):
${linesText}
${request.notes ? `\nObservação do atendimento: ${request.notes}` : ''}

Aguardamos o retorno do Packing List para prosseguir com a confirmação do booking e agente de cargas.

Atenciosamente,
Equipe de Embarque Internacional`;

  return {
    subject,
    to: factory.contactEmail,
    body,
  };
}

