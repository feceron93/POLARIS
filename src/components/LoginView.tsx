import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Upload,
} from 'lucide-react';
import loginSupplyChainBackdrop from '../assets/images/login_supply_chain_backdrop_1797362851704.jpg';
import { usePlanning } from '../context/PlanningContext';
import { PolarisMark } from './PolarisBackdrop';

export const LoginView: React.FC = () => {
  const { login, importUsersSyncData } = usePlanning();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showSyncPanel, setShowSyncPanel] = useState(false);
  const [syncInput, setSyncInput] = useState('');
  const [syncMessage, setSyncMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    const res = login(email, password);
    if (!res.ok) {
      setErrorMessage(res.error || 'Não foi possível autenticar.');
    }
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center overflow-hidden bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950">
      {/* Full-bleed supply chain & footwear manufacturing photography backdrop */}
      <img
        src={loginSupplyChainBackdrop}
        alt="Linha de produção calçadista, portos, navios cargueiros e logística aérea"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover object-center select-none"
      />

      {/* Contrast scrim for crisp readability */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/65 to-slate-950/50"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-slate-950/40"
      />

      {/* Main Content Grid */}
      <div className="relative z-10 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left Brand Narrative Column */}
        <div className="lg:col-span-7 text-white space-y-6 hidden lg:block">
          <div className="inline-flex items-center gap-3">
            <PolarisMark className="w-10 h-10 text-blue-400 shrink-0" />
            <div>
              <div className="text-2xl font-bold tracking-[0.22em] text-white leading-none">
                POLARIS
              </div>
              <div className="text-xs font-mono uppercase tracking-[0.18em] text-blue-200/80 mt-1">
                Supply Chain &amp; Export Control
              </div>
            </div>
          </div>

          <h1 className="text-3xl xl:text-4xl font-semibold tracking-tight leading-tight text-white max-w-xl">
            Do chão de fábrica ao centro de distribuição com precisão logística.
          </h1>

          <p className="text-sm text-slate-200/90 leading-relaxed max-w-lg">
            Plataforma integrada de planejamento Ex-Factory, consolidação de pedidos,
            alocação marítima, aérea e rodoviária, conferência de custos e rastreabilidade documental.
          </p>

          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/15 max-w-lg text-xs">
            <div>
              <div className="font-semibold text-white">Produção Fabril</div>
              <div className="text-slate-300/85 mt-0.5">
                Controle de Ex-Factory e saldo por SKU
              </div>
            </div>
            <div>
              <div className="font-semibold text-white">Modal Global</div>
              <div className="text-slate-300/85 mt-0.5">
                Marítimo, Aéreo, Rodoviário e Bookings
              </div>
            </div>
            <div>
              <div className="font-semibold text-white">Custos &amp; KPIs</div>
              <div className="text-slate-300/85 mt-0.5">
                Frete USD, aproveitamento e auditoria
              </div>
            </div>
          </div>
        </div>

        {/* Right Login Form Card */}
        <div className="lg:col-span-5 flex justify-center lg:justify-end">
          <div className="w-full max-w-md bg-white/95 backdrop-blur-md border border-white/80 rounded-xl shadow-2xl p-7 sm:p-8 space-y-6">
            <div className="space-y-2">
              <div className="flex items-center gap-2.5 lg:hidden">
                <PolarisMark className="w-7 h-7 text-blue-600 shrink-0" />
                <span className="text-lg font-bold tracking-[0.18em] text-slate-900">
                  POLARIS
                </span>
              </div>
              <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
                Acesso Corporativo
              </h2>
              <p className="text-xs text-slate-500">
                Informe seu e-mail corporativo e sua senha para acessar o ambiente operacional.
              </p>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800"
              >
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  E-mail Corporativo
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="email"
                    autoFocus
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    placeholder="nome.sobrenome@veja.fr"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Senha
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    placeholder="Digite sua senha"
                    className="w-full pl-9 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Visualizar senha'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors shadow-sm"
              >
                <span>Entrar no Sistema</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="pt-4 border-t border-slate-200 space-y-2.5 text-[11px] text-slate-500 leading-relaxed">
              <p>
                Cada acesso é individual por e-mail corporativo. Caso precise cadastrar ou
                redefinir credenciais, solicite ao Coordenador de Planejamento na aba Ajustes.
              </p>

              <button
                type="button"
                onClick={() => {
                  setShowSyncPanel((v) => !v);
                  setSyncMessage(null);
                }}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-blue-700 hover:text-blue-800"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>
                  {showSyncPanel
                    ? 'Ocultar sincronização de acessos'
                    : 'Importar acessos atualizados (versão publicada)'}
                </span>
              </button>

              {showSyncPanel && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <div className="text-[11px] text-slate-700">
                    Cole o código ou selecione o arquivo <span className="font-mono">.json</span> exportado em Ajustes:
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={syncInput}
                      onChange={(e) => setSyncInput(e.target.value)}
                      placeholder="POLARIS_ACCESS::..."
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-[11px] font-mono border border-slate-300 rounded bg-white text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const res = importUsersSyncData(syncInput);
                        if (res.ok) {
                          setSyncMessage({
                            type: 'success',
                            text: `${res.count} acesso(s) sincronizado(s). Já pode fazer login.`,
                          });
                          setSyncInput('');
                        } else {
                          setSyncMessage({
                            type: 'error',
                            text: res.error || 'Código inválido.',
                          });
                        }
                      }}
                      className="px-2.5 py-1.5 rounded bg-blue-600 text-white text-[11px] font-medium hover:bg-blue-700 whitespace-nowrap"
                    >
                      Aplicar
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-300 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
                      <Upload className="w-3 h-3" />
                      <span>Selecionar arquivo .json</span>
                      <input
                        type="file"
                        accept=".json,application/json"
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = () => {
                            const res = importUsersSyncData(
                              String(reader.result || '')
                            );
                            if (res.ok) {
                              setSyncMessage({
                                type: 'success',
                                text: `${res.count} acesso(s) sincronizado(s). Já pode fazer login.`,
                              });
                            } else {
                              setSyncMessage({
                                type: 'error',
                                text:
                                  res.error || 'Arquivo de acessos inválido.',
                              });
                            }
                          };
                          reader.readAsText(file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  {syncMessage && (
                    <div
                      className={`flex items-center gap-1.5 text-[11px] font-medium ${
                        syncMessage.type === 'success'
                          ? 'text-emerald-700'
                          : 'text-red-700'
                      }`}
                    >
                      {syncMessage.type === 'success' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>{syncMessage.text}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
