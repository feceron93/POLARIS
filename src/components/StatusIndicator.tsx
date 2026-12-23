import React from 'react';
import {
  Anchor,
  CheckCircle2,
  Clock,
  FileCheck2,
  Send,
  Ship,
  Truck,
} from 'lucide-react';
import { ShipmentStatus, TechnicalReviewStatus } from '../types/planning';

export const TechReviewBadge: React.FC<{ status: TechnicalReviewStatus }> = ({
  status,
}) => {
  if (status === 'Liberada') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
        <span>Liberada</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
      <Clock className="w-3.5 h-3.5 shrink-0" />
      <span>Pendente</span>
    </span>
  );
};

export const ShipmentStatusBadge: React.FC<{
  status: ShipmentStatus;
  isQuoting?: boolean;
}> = ({ status, isQuoting }) => {
  if (status === 'Entregue no CD') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>Entregue no CD</span>
      </span>
    );
  }
  if (status === 'No Destino') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 whitespace-nowrap">
        <Anchor className="w-3.5 h-3.5 shrink-0" />
        <span>No Destino</span>
      </span>
    );
  }
  if (status === 'Em Trânsito') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 whitespace-nowrap">
        <Ship className="w-3.5 h-3.5 shrink-0" />
        <span>Em Trânsito</span>
      </span>
    );
  }
  if (status === 'Booking Confirmado') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <Truck className="w-3.5 h-3.5 shrink-0" />
        <span>Booking Confirmado</span>
      </span>
    );
  }
  if (status === 'Instrução Enviada') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <Send className="w-3.5 h-3.5 shrink-0" />
        <span>
          Instrução Enviada{isQuoting ? ' · Em Cotação' : ''}
        </span>
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${
        isQuoting ? 'text-amber-700' : 'text-slate-600'
      }`}
    >
      <Clock className="w-3.5 h-3.5 shrink-0" />
      <span>Planejado{isQuoting ? ' · Em Cotação' : ''}</span>
    </span>
  );
};
