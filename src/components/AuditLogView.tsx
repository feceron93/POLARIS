import React, { useMemo, useState } from 'react';
import { Download, History, Search, User } from 'lucide-react';
import { usePlanning } from '../context/PlanningContext';
import { AuditArea } from '../types/planning';
import { exportToCsv, formatDateTimeBR } from '../utils/formatters';

export const AuditLogView: React.FC = () => {
  const { auditLogs, users, currentUser } = usePlanning();

  const [search, setSearch] = useState('');
  const [userFilter, setUserFilter] = useState<string>('ALL');
  const [areaFilter, setAreaFilter] = useState<'ALL' | AuditArea>('ALL');

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((entry) => {
      if (userFilter !== 'ALL' && entry.userId !== userFilter) return false;
      if (areaFilter !== 'ALL' && entry.area !== areaFilter) return false;
      if (!q) return true;
      return (
        entry.userName.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q) ||
        entry.entityRef.toLowerCase().includes(q) ||
        entry.details.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, search, userFilter, areaFilter]);

  const handleExportLog = () => {
    const headers = [
      'Data/Hora',
      'Usuario',
      'Papel',
      'Area',
      'Acao',
      'Referencia',
      'Detalhamento',
    ];
    const rows = filteredLogs.map((l) => [
      formatDateTimeBR(l.timestamp),
      l.userName,
      l.userRole,
      l.area,
      l.action,
      l.entityRef,
      l.details,
    ]);
    exportToCsv(
      `log_alteracoes_${new Date().toISOString().slice(0, 10)}.csv`,
      headers,
      rows
    );
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <History className="w-4 h-4 text-slate-500" />
              <span>Log de Alterações do Sistema ({filteredLogs.length})</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Registro automático de quem alterou datas de Ex-Factory, revisões, embarques, parciais, cotações e instruções
            </p>
          </div>

          {currentUser.permissions.canExportReports && (
            <button
              type="button"
              onClick={handleExportLog}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap self-start sm:self-auto"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar CSV Log</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar pedido, booking, usuário ou detalhe..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg"
            />
          </div>

          <select
            value={userFilter}
            onChange={(e) => setUserFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="ALL">Usuário: Todos</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.role})
              </option>
            ))}
          </select>

          <select
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value as 'ALL' | AuditArea)}
            className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="ALL">Área: Todas</option>
            <option value="Produção">Produção</option>
            <option value="Embarques">Embarques</option>
            <option value="Instruções">Instruções</option>
            <option value="Cotações">Cotações</option>
            <option value="Revisão Técnica">Revisão Técnica</option>
            <option value="Custos">Custos</option>
            <option value="Financeiro">Financeiro</option>
            <option value="Consolidação ADV">Consolidação ADV</option>
            <option value="Ajustes">Ajustes</option>
          </select>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left border-collapse min-w-[920px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Data / Hora</th>
                <th className="py-3 px-4">Usuário &amp; Papel</th>
                <th className="py-3 px-4">Área</th>
                <th className="py-3 px-4">Ação</th>
                <th className="py-3 px-4">Referência</th>
                <th className="py-3 px-4">Detalhamento</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-12 text-center text-sm text-slate-500"
                  >
                    Nenhum registro encontrado para os filtros aplicados.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50">
                    <td className="py-3.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {formatDateTimeBR(entry.timestamp)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                        <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{entry.userName}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {entry.userRole}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-700 whitespace-nowrap">
                      {entry.area}
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                      {entry.action}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-blue-700 whitespace-nowrap">
                      {entry.entityRef}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 leading-relaxed">
                      {entry.details}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
