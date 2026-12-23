import React, { useEffect, useMemo, useRef, useState } from 'react';
import { geoInterpolate, geoMercator, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import worldAtlas from 'world-atlas/countries-110m.json';
import {
  Clock,
  Globe,
  Maximize2,
  Minimize2,
  Minus,
  Plane,
  Plus,
  RotateCcw,
  Ship,
  Truck,
  X,
} from 'lucide-react';
import { PurchaseOrder, Shipment } from '../types/planning';
import {
  diffDays,
  formatDateBR,
  getShipmentMetrics,
} from '../utils/formatters';

interface ShipmentLogisticsMapProps {
  shipments: Shipment[];
  orders: PurchaseOrder[];
  orderMap: Map<string, PurchaseOrder>;
  selectedShipmentId?: string | null;
  onSelectShipment: (shipmentId: string) => void;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
}

// [longitude, latitude]
const ORIGIN_COORDS: Record<string, [number, number]> = {
  'BR/RIG': [-52.107, -32.035],
  'BR/ITP': [-48.616, -26.118],
  'BR/PEC': [-38.802, -3.548],
  'BR/FOR': [-38.526, -3.731],
  'PT/LEI': [-8.702, 41.185],
  'BR/SSZ': [-46.304, -23.961],
  'BR/NVT': [-48.636, -26.898],
  'BR/GRU': [-46.473, -23.435],
};

const DESTINATION_COORDS: Record<string, [number, number]> = {
  CLOG: [0.107, 49.494], // Le Havre, França
  LOGIN: [0.22, 49.46], // Le Havre ZIP, França
  'SDB US': [-75.165, 39.952], // Philadelphia, EUA
  'SDB UK': [1.351, 51.961], // London / Felixstowe, Reino Unido
  'SDB AUS': [151.209, -33.868], // Sydney, Austrália
  'SDB CAN': [-79.383, 43.653], // Toronto, Canadá
  'SDB MEX': [-96.134, 19.173], // Veracruz, México
  'SDB KO': [129.04, 35.104], // Busan, Coreia do Sul
  CHINA: [121.473, 31.23], // Shanghai, China
  'FM BRASIL': [-48.65, -26.15], // Itapoá / SC, Brasil
  'FR/LEH': [0.107, 49.494],
  'FR/CDG': [2.548, 49.009],
  'US/PHL': [-75.165, 39.952],
  'GB/FXT': [1.351, 51.961],
  'AU/SYD': [151.209, -33.868],
  'CA/TOR': [-79.383, 43.653],
  'MX/VER': [-96.134, 19.173],
  'KR/PUS': [129.04, 35.104],
  'CN/SHA': [121.473, 31.23],
};

function resolveCoords(
  codeOrFacility: string,
  fallbackText: string,
  isOrigin: boolean
): [number, number] {
  const key = codeOrFacility.trim().toUpperCase();
  if (isOrigin && ORIGIN_COORDS[key]) return ORIGIN_COORDS[key];
  if (!isOrigin && DESTINATION_COORDS[key]) return DESTINATION_COORDS[key];

  const text = `${codeOrFacility} ${fallbackText}`.toUpperCase();
  if (text.includes('RIO GRANDE') || text.includes('RIG')) return [-52.107, -32.035];
  if (text.includes('ITAPO') || text.includes('ITP')) return [-48.616, -26.118];
  if (text.includes('PECEM') || text.includes('PECÉM') || text.includes('PEC'))
    return [-38.802, -3.548];
  if (text.includes('FORTALEZA') || text.includes('FOR')) return [-38.526, -3.731];
  if (text.includes('PORTO') || text.includes('LEIX') || text.includes('PT/'))
    return [-8.702, 41.185];
  if (text.includes('SANTOS') || text.includes('SSZ')) return [-46.304, -23.961];
  if (text.includes('HAVRE') || text.includes('FRAN') || text.includes('PARIS'))
    return [0.107, 49.494];
  if (text.includes('PHILADELPHIA') || text.includes('EUA') || text.includes('USA'))
    return [-75.165, 39.952];
  if (text.includes('LONDON') || text.includes('REINO UNIDO') || text.includes('UK'))
    return [1.351, 51.961];
  if (text.includes('SYDNEY') || text.includes('AUSTR')) return [151.209, -33.868];
  if (text.includes('TORONTO') || text.includes('CANAD')) return [-79.383, 43.653];
  if (text.includes('VERA') || text.includes('MEX')) return [-96.134, 19.173];
  if (text.includes('BUSAN') || text.includes('COREIA')) return [129.04, 35.104];
  if (text.includes('SHANGHAI') || text.includes('CHINA')) return [121.473, 31.23];
  return isOrigin ? [-48.5, -25.0] : [2.35, 48.85];
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function computeShipmentDelayDays(shipment: Shipment, hasConflict: boolean): number {
  if (shipment.departureActualDate && shipment.etdDate) {
    const d = diffDays(shipment.etdDate, shipment.departureActualDate);
    if (d > 0) return d;
  }
  if (shipment.actualEtaDate && shipment.etaDate) {
    const d = diffDays(shipment.etaDate, shipment.actualEtaDate);
    if (d > 0) return d;
  }
  if (shipment.arrivalWarehouseDate && shipment.plannedDeliveryDate) {
    const d = diffDays(shipment.plannedDeliveryDate, shipment.arrivalWarehouseDate);
    if (d > 0) return d;
  }
  const today = getTodayIso();
  if (
    shipment.status !== 'Em Trânsito' &&
    shipment.status !== 'No Destino' &&
    shipment.status !== 'Entregue no CD' &&
    shipment.etdDate &&
    shipment.etdDate < today
  ) {
    return diffDays(shipment.etdDate, today);
  }
  if (shipment.status === 'Em Trânsito' && shipment.etaDate && shipment.etaDate < today) {
    return diffDays(shipment.etaDate, today);
  }
  if (hasConflict) return 4;
  return 0;
}

interface PositionedMarker {
  shipment: Shipment;
  originCoords: [number, number];
  destCoords: [number, number];
  currentCoords: [number, number];
  delayDays: number;
  totalPairs: number;
  vendors: string[];
  hasConflict: boolean;
}

interface MarkerCluster {
  id: string;
  x: number;
  y: number;
  items: PositionedMarker[];
  maxDelay: number;
}

const SVG_WIDTH = 920;
const SVG_HEIGHT = 380;

// Web Mercator bounds so full world fits edge-to-edge at MIN_SCALE (920 / 2π ≈ 147)
const MIN_SCALE = 152;
const MAX_SCALE = 850;
const DEFAULT_CENTER: [number, number] = [-16, -4];
const DEFAULT_SCALE = 265;

function clampCenterForScale(
  rawCenter: [number, number],
  scale: number
): [number, number] {
  // At MIN_SCALE (~152), keep longitude near 0 and latitude centered on populated world (~16N)
  // so continents never drift off-screen or leave empty margins.
  const zoomRatio = Math.max(
    0,
    Math.min(1, (scale - MIN_SCALE) / (DEFAULT_SCALE - MIN_SCALE))
  );
  const maxLonOffset = 150 * zoomRatio;
  const lon = Math.max(-maxLonOffset, Math.min(maxLonOffset, rawCenter[0]));

  const minLat = scale <= 175 ? 12 : -48;
  const maxLat = scale <= 175 ? 24 : 58;
  const lat = Math.max(minLat, Math.min(maxLat, rawCenter[1]));
  return [lon, lat];
}

export const ShipmentLogisticsMap: React.FC<ShipmentLogisticsMapProps> = ({
  shipments,
  orders,
  orderMap,
  selectedShipmentId,
  onSelectShipment,
  isExpanded: controlledExpanded,
  onToggleExpand,
}) => {
  const [internalExpanded, setInternalExpanded] = useState(false);
  const isExpanded =
    controlledExpanded !== undefined ? controlledExpanded : internalExpanded;
  const handleToggleExpand = () => {
    if (onToggleExpand) {
      onToggleExpand();
    } else {
      setInternalExpanded((prev) => !prev);
    }
  };

  const [center, setCenter] = useState<[number, number]>(DEFAULT_CENTER);
  const [scale, setScale] = useState<number>(DEFAULT_SCALE);
  const [hoveredClusterId, setHoveredClusterId] = useState<string | null>(null);
  const [activeClusterId, setActiveClusterId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragStartRef = useRef<{
    x: number;
    y: number;
    startCenter: [number, number];
  } | null>(null);
  const didDragRef = useRef(false);

  const countries = useMemo(() => {
    const topo = worldAtlas as unknown as Topology<{
      countries: GeometryCollection;
    }>;
    const fc = feature(topo, topo.objects.countries);
    // Exclude Antarctica (ISO numeric '010') so Web Mercator zoom-out stays clean
    return {
      ...fc,
      features: fc.features.filter((f) => String(f.id) !== '010'),
    };
  }, []);

  const projection = useMemo(() => {
    return geoMercator()
      .center(center)
      .scale(scale)
      .translate([SVG_WIDTH / 2, SVG_HEIGHT / 2]);
  }, [center, scale]);

  const pathGenerator = useMemo(() => geoPath(projection), [projection]);

  const worldPaths = useMemo(() => {
    return countries.features.map((feat, idx) => ({
      id: String(feat.id ?? idx),
      d: pathGenerator(feat) || '',
    }));
  }, [countries, pathGenerator]);

  const positionedMarkers: PositionedMarker[] = useMemo(() => {
    const today = getTodayIso();
    return shipments.map((s) => {
      const originCoords = resolveCoords(s.originCode, s.originName, true);
      const destCoords = resolveCoords(
        s.destinationPortCode || s.destinationFacility,
        s.destinationCity,
        false
      );
      const metrics = getShipmentMetrics(s, orders, orderMap);
      const delayDays = computeShipmentDelayDays(s, metrics.hasConflict);

      let currentCoords: [number, number] = originCoords;
      if (s.status === 'No Destino' || s.status === 'Entregue no CD') {
        currentCoords = destCoords;
      } else if (s.status === 'Em Trânsito') {
        const start = s.departureActualDate || s.etdDate;
        const end = s.actualEtaDate || s.etaDate;
        let t = 0.55;
        if (start && end) {
          const total = Math.max(1, diffDays(start, end));
          const elapsed = diffDays(start, today);
          t = Math.min(0.86, Math.max(0.18, elapsed / total));
        }
        currentCoords = geoInterpolate(originCoords, destCoords)(t);
      }

      return {
        shipment: s,
        originCoords,
        destCoords,
        currentCoords,
        delayDays,
        totalPairs: metrics.totalPairs,
        vendors: metrics.vendors,
        hasConflict: metrics.hasConflict,
      };
    });
  }, [shipments, orders, orderMap]);

  // Route arcs for active shipments
  const routeArcs = useMemo(() => {
    return positionedMarkers.map((pm) => {
      const lineFeature = {
        type: 'Feature' as const,
        properties: {},
        geometry: {
          type: 'LineString' as const,
          coordinates: [pm.originCoords, pm.destCoords],
        },
      };
      return {
        id: pm.shipment.id,
        d: pathGenerator(lineFeature) || '',
        status: pm.shipment.status,
        modal: pm.shipment.modalType,
        isSelected: pm.shipment.id === selectedShipmentId,
      };
    });
  }, [positionedMarkers, pathGenerator, selectedShipmentId]);

  // Project markers and cluster nearby nodes (< 28px apart in SVG coordinates)
  const clusters: MarkerCluster[] = useMemo(() => {
    const projected = positionedMarkers
      .map((pm) => {
        const pt = projection(pm.currentCoords);
        if (!pt || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) {
          return null;
        }
        return { pm, x: pt[0], y: pt[1] };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    const grouped: MarkerCluster[] = [];
    const CLUSTER_RADIUS = 28;

    projected.forEach((node) => {
      let targetCluster: MarkerCluster | null = null;
      for (const c of grouped) {
        const dist = Math.hypot(c.x - node.x, c.y - node.y);
        if (dist <= CLUSTER_RADIUS) {
          targetCluster = c;
          break;
        }
      }
      if (targetCluster) {
        targetCluster.items.push(node.pm);
        const count = targetCluster.items.length;
        targetCluster.x =
          (targetCluster.x * (count - 1) + node.x) / count;
        targetCluster.y =
          (targetCluster.y * (count - 1) + node.y) / count;
        targetCluster.maxDelay = Math.max(
          targetCluster.maxDelay,
          node.pm.delayDays
        );
      } else {
        grouped.push({
          id: `cluster-${node.pm.shipment.id}`,
          x: node.x,
          y: node.y,
          items: [node.pm],
          maxDelay: node.pm.delayDays,
        });
      }
    });

    return grouped;
  }, [positionedMarkers, projection]);

  const activeCluster = useMemo(
    () => clusters.find((c) => c.id === activeClusterId) || null,
    [clusters, activeClusterId]
  );

  const hoveredCluster = useMemo(
    () => clusters.find((c) => c.id === hoveredClusterId) || null,
    [clusters, hoveredClusterId]
  );

  const applyScale = (nextScale: number) => {
    const clampedScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, nextScale));
    setScale(clampedScale);
    setCenter((prev) => clampCenterForScale(prev, clampedScale));
  };

  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const projectionRef = useRef(projection);
  projectionRef.current = projection;
  const centerRef = useRef(center);
  centerRef.current = center;

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const currentScale = scaleRef.current;
      const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
      const nextScale = Math.max(
        MIN_SCALE,
        Math.min(MAX_SCALE, Math.round(currentScale * factor))
      );
      if (nextScale === currentScale) return;

      const svgEl = svgRef.current;
      let nextCenter = centerRef.current;

      if (svgEl && projectionRef.current.invert) {
        const rect = svgEl.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const svgX = ((e.clientX - rect.left) / rect.width) * SVG_WIDTH;
          const svgY = ((e.clientY - rect.top) / rect.height) * SVG_HEIGHT;
          const geoPt = projectionRef.current.invert([svgX, svgY]);
          if (
            geoPt &&
            Number.isFinite(geoPt[0]) &&
            Number.isFinite(geoPt[1])
          ) {
            const blend = nextScale > currentScale ? 0.25 : -0.15;
            nextCenter = [
              centerRef.current[0] + (geoPt[0] - centerRef.current[0]) * blend,
              centerRef.current[1] + (geoPt[1] - centerRef.current[1]) * blend,
            ];
          }
        }
      }

      setScale(nextScale);
      setCenter(clampCenterForScale(nextCenter, nextScale));
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => container.removeEventListener('wheel', handleWheel);
  }, []);

  const handleZoomIn = () => applyScale(Math.round(scale * 1.32));
  const handleZoomOut = () => applyScale(Math.round(scale / 1.32));
  const handleReset = () => {
    setCenter(DEFAULT_CENTER);
    setScale(DEFAULT_SCALE);
    setActiveClusterId(null);
  };
  const handleWorldView = () => {
    setCenter([0, 18]);
    setScale(MIN_SCALE);
    setActiveClusterId(null);
  };

  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    setIsDragging(true);
    didDragRef.current = false;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      startCenter: center,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!isDragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      didDragRef.current = true;
    }
    const lonSensitivity = 57.3 / scale;
    const latSensitivity = 48 / scale;
    const rawLon = dragStartRef.current.startCenter[0] - dx * lonSensitivity;
    const rawLat = dragStartRef.current.startCenter[1] + dy * latSensitivity;
    setCenter(clampCenterForScale([rawLon, rawLat], scale));
  };

  const handleMouseUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const oceanSouthPos = projection([-18, -24]);
  const oceanNorthPos = projection([-38, 28]);

  return (
    <div
      ref={mapContainerRef}
      className="relative bg-[#B8D8F0] border border-slate-200 rounded-xl overflow-hidden select-none"
    >
      {/* Top-left preset view pills */}
      <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/95 border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-white shadow-sm"
        >
          <RotateCcw className="w-3 h-3 text-teal-700" />
          <span>Atlântico / Brasil</span>
        </button>
        <button
          type="button"
          onClick={handleWorldView}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/95 border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-white shadow-sm"
        >
          <Globe className="w-3 h-3 text-teal-700" />
          <span>Visão Global</span>
        </button>
      </div>

      {/* Top-right compact legend + Expand button */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
        <div className="hidden sm:flex items-center gap-3 px-2.5 py-1 rounded-md bg-white/95 border border-slate-200 text-[11px] text-slate-600 shadow-sm">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#0D9488]" />
            <span>Concentração / Rota</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-3 h-3 text-amber-600" />
            <span>Atraso / Conflito</span>
          </span>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleToggleExpand();
          }}
          title={
            isExpanded
              ? 'Reduzir tamanho do mapa'
              : 'Expandir visualização do mapa'
          }
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/95 border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-white shadow-sm"
        >
          {isExpanded ? (
            <>
              <Minimize2 className="w-3.5 h-3.5 text-teal-700" />
              <span>Reduzir</span>
            </>
          ) : (
            <>
              <Maximize2 className="w-3.5 h-3.5 text-teal-700" />
              <span>Expandir</span>
            </>
          )}
        </button>
      </div>

      {/* SVG Map */}
      <svg
        ref={svgRef}
        viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
        preserveAspectRatio="xMidYMid slice"
        className={`w-full block transition-[height] duration-200 ${
          isExpanded
            ? 'h-[440px] sm:h-[540px] lg:h-[600px]'
            : 'h-[290px] sm:h-[330px]'
        } ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onClick={() => {
          if (!didDragRef.current) setActiveClusterId(null);
        }}
      >
        {/* Ocean Background */}
        <rect width={SVG_WIDTH} height={SVG_HEIGHT} fill="#B8D8F0" />

        {/* Countries */}
        <g>
          {worldPaths.map((p) => (
            <path
              key={p.id}
              d={p.d}
              fill="#F3F0EA"
              stroke="#D8D3CA"
              strokeWidth={0.65}
            />
          ))}
        </g>

        {/* Subtle Ocean Labels */}
        {oceanSouthPos &&
          oceanSouthPos[0] > 40 &&
          oceanSouthPos[0] < SVG_WIDTH - 40 &&
          oceanSouthPos[1] > 30 &&
          oceanSouthPos[1] < SVG_HEIGHT - 20 && (
            <text
              x={oceanSouthPos[0]}
              y={oceanSouthPos[1]}
              textAnchor="middle"
              fill="#5D87AD"
              fontSize={12}
              fontStyle="italic"
              fontFamily="serif"
              opacity={0.75}
              pointerEvents="none"
            >
              Oceano Atlântico Sul
            </text>
          )}
        {oceanNorthPos &&
          oceanNorthPos[0] > 40 &&
          oceanNorthPos[0] < SVG_WIDTH - 40 &&
          oceanNorthPos[1] > 30 &&
          oceanNorthPos[1] < SVG_HEIGHT - 20 && (
            <text
              x={oceanNorthPos[0]}
              y={oceanNorthPos[1]}
              textAnchor="middle"
              fill="#5D87AD"
              fontSize={11}
              fontStyle="italic"
              fontFamily="serif"
              opacity={0.7}
              pointerEvents="none"
            >
              Oceano Atlântico Norte
            </text>
          )}

        {/* Shipping Route Arcs */}
        <g>
          {routeArcs.map((arc) => {
            if (!arc.d) return null;
            const isTransit = arc.status === 'Em Trânsito';
            return (
              <path
                key={arc.id}
                d={arc.d}
                fill="none"
                stroke={
                  arc.isSelected
                    ? '#0F766E'
                    : isTransit
                    ? '#0D9488'
                    : '#64748B'
                }
                strokeWidth={arc.isSelected ? 2.1 : isTransit ? 1.4 : 0.9}
                strokeDasharray={
                  arc.modal === 'Aéreo'
                    ? '3 3'
                    : isTransit
                    ? 'none'
                    : '4 4'
                }
                strokeOpacity={arc.isSelected ? 0.95 : isTransit ? 0.65 : 0.35}
                pointerEvents="none"
              />
            );
          })}
        </g>

        {/* Destination Hubs (small subtle dots) */}
        <g>
          {positionedMarkers.map((pm) => {
            const pt = projection(pm.destCoords);
            if (!pt || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) {
              return null;
            }
            return (
              <circle
                key={`dest-${pm.shipment.id}`}
                cx={pt[0]}
                cy={pt[1]}
                r={3}
                fill="#FFFFFF"
                stroke="#0F766E"
                strokeWidth={1.3}
                opacity={0.8}
                pointerEvents="none"
              />
            );
          })}
        </g>

        {/* Clustered / Single Shipment Markers */}
        <g>
          {clusters.map((cluster) => {
            const isMulti = cluster.items.length > 1;
            const first = cluster.items[0];
            const isHovered = hoveredClusterId === cluster.id;
            const isActive = activeClusterId === cluster.id;
            const isTransit = first.shipment.status === 'Em Trânsito';
            const iconColor = isTransit ? '#FFFFFF' : '#0D5C56';

            return (
              <g
                key={cluster.id}
                transform={`translate(${cluster.x}, ${cluster.y})`}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredClusterId(cluster.id)}
                onMouseLeave={() =>
                  setHoveredClusterId((prev) =>
                    prev === cluster.id ? null : prev
                  )
                }
                onClick={(e) => {
                  e.stopPropagation();
                  if (didDragRef.current) return;
                  if (cluster.items.length === 1) {
                    onSelectShipment(first.shipment.id);
                  } else {
                    setActiveClusterId((prev) =>
                      prev === cluster.id ? null : cluster.id
                    );
                  }
                }}
              >
                {/* Delay Badge beside marker */}
                {cluster.maxDelay > 0 && (
                  <g transform="translate(13, -12)">
                    <rect
                      x={0}
                      y={-8}
                      width={34}
                      height={16}
                      rx={8}
                      fill="#FEF3C7"
                      stroke="#F59E0B"
                      strokeWidth={0.9}
                    />
                    <text
                      x={17}
                      y={3}
                      textAnchor="middle"
                      fill="#92400E"
                      fontSize={9}
                      fontWeight={700}
                      fontFamily="monospace"
                    >
                      +{cluster.maxDelay}d
                    </text>
                  </g>
                )}

                {isMulti ? (
                  <>
                    <circle
                      r={isHovered || isActive ? 16 : 14}
                      fill="#0D9488"
                      stroke="#FFFFFF"
                      strokeWidth={2.2}
                    />
                    <text
                      textAnchor="middle"
                      dy="0.35em"
                      fill="#FFFFFF"
                      fontSize={11}
                      fontWeight={700}
                      fontFamily="sans-serif"
                    >
                      {cluster.items.length}
                    </text>
                  </>
                ) : (
                  <>
                    <circle
                      r={isHovered || isActive ? 14 : 12}
                      fill={isTransit ? '#0F766E' : '#D6F5EA'}
                      stroke="#0D9488"
                      strokeWidth={1.8}
                    />
                    {first.shipment.modalType === 'Aéreo' ? (
                      <Plane
                        x={-6}
                        y={-6}
                        width={12}
                        height={12}
                        color={iconColor}
                        strokeWidth={2.1}
                      />
                    ) : first.shipment.modalType === 'Rodoviário' ? (
                      <Truck
                        x={-6}
                        y={-6}
                        width={12}
                        height={12}
                        color={iconColor}
                        strokeWidth={2.1}
                      />
                    ) : (
                      <Ship
                        x={-6}
                        y={-6}
                        width={12}
                        height={12}
                        color={iconColor}
                        strokeWidth={2.1}
                      />
                    )}
                  </>
                )}
              </g>
            );
          })}
        </g>
      </svg>

      {/* Bottom-left subtle map count */}
      <div className="absolute bottom-3 left-3 z-10 px-2.5 py-1 rounded-md bg-white/90 border border-slate-200 text-[11px] font-medium text-slate-600 pointer-events-none">
        {shipments.length} embarques ativos mapeados · scroll para zoom · arraste para mover
      </div>

      {/* Bottom-right Zoom Controls (+ / -) */}
      <div className="absolute bottom-3 right-3 z-10 flex flex-col bg-white border border-slate-200 rounded-lg overflow-hidden shadow-sm">
        <button
          type="button"
          onClick={handleZoomIn}
          disabled={scale >= MAX_SCALE}
          title="Aproximar mapa"
          className="w-8 h-8 flex items-center justify-center text-slate-700 hover:bg-slate-50 border-b border-slate-200 disabled:opacity-40"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleZoomOut}
          disabled={scale <= MIN_SCALE}
          title="Afastar mapa"
          className="w-8 h-8 flex items-center justify-center text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          <Minus className="w-4 h-4" />
        </button>
      </div>

      {/* Hover Tooltip when not expanded */}
      {hoveredCluster && !activeCluster && (
        <div className="absolute bottom-12 left-3 z-20 bg-white border border-slate-200 rounded-lg shadow-md px-3 py-2 max-w-xs pointer-events-none">
          {hoveredCluster.items.length === 1 ? (
            <div className="text-xs space-y-0.5">
              <div className="font-mono font-semibold text-slate-900">
                {hoveredCluster.items[0].shipment.vejaReference}{' '}
                <span className="font-sans font-normal text-slate-500">
                  · {hoveredCluster.items[0].shipment.status}
                </span>
              </div>
              <div className="text-slate-600">
                {hoveredCluster.items[0].shipment.originCode} →{' '}
                {hoveredCluster.items[0].shipment.destinationFacility} (
                {hoveredCluster.items[0].shipment.destinationCity})
              </div>
              <div className="text-[11px] text-slate-500 font-mono">
                {hoveredCluster.items[0].totalPairs.toLocaleString('pt-BR')} pares · ETD{' '}
                {formatDateBR(
                  hoveredCluster.items[0].shipment.departureActualDate ||
                    hoveredCluster.items[0].shipment.etdDate
                )}
              </div>
            </div>
          ) : (
            <div className="text-xs space-y-0.5">
              <div className="font-semibold text-slate-900">
                {hoveredCluster.items.length} embarques neste ponto
              </div>
              <div className="text-[11px] text-slate-500">
                Clique no círculo para abrir ou selecionar um embarque
              </div>
            </div>
          )}
        </div>
      )}

      {/* Cluster Selection Popover */}
      {activeCluster && (
        <div
          className="absolute bottom-12 left-3 z-30 bg-white border border-slate-200 rounded-xl shadow-lg w-80 max-w-[calc(100%-24px)] overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
            <span className="text-xs font-semibold text-slate-900">
              {activeCluster.items.length} embarques selecionados
            </span>
            <button
              type="button"
              onClick={() => setActiveClusterId(null)}
              className="p-1 rounded text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="max-h-52 overflow-y-auto divide-y divide-slate-100">
            {activeCluster.items.map((pm) => (
              <button
                key={pm.shipment.id}
                type="button"
                onClick={() => {
                  setActiveClusterId(null);
                  onSelectShipment(pm.shipment.id);
                }}
                className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono font-semibold text-slate-900">
                    {pm.shipment.vejaReference}
                  </span>
                  <span className="text-[11px] font-medium text-teal-700">
                    {pm.shipment.status}
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 mt-0.5">
                  {pm.shipment.originCode} → {pm.shipment.destinationFacility} ·{' '}
                  {pm.vendors.join(' + ')}
                </div>
                <div className="text-[11px] font-mono text-slate-500 mt-0.5 flex items-center justify-between">
                  <span>{pm.totalPairs.toLocaleString('pt-BR')} pares</span>
                  {pm.delayDays > 0 && (
                    <span className="text-amber-700 font-semibold">
                      +{pm.delayDays}d atraso
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
