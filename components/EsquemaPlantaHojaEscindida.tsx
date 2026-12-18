import React, { useId } from "react";
import { formatPocketMm, roundPocketMm } from "../services/calculator";

export interface EsquemaHojaEscindidaProps {
  anchoVano: number;           // Luz libre del vano W (mm)
  altoVano?: number;           // Alto H (mm) para Alzado
  cantidadHojas: number;       // N (ej: 1, 2, 3, 4, 6)
  anchoZocaloFinal: number;    // Medida final de corte del zócalo/cabezal (mm)
  solapeIzq: number;           // Solape sobre muro izquierdo (mm)
  solapeDer: number;           // Solape sobre muro derecho (mm)
  sinJambaIzq: boolean;        // Bolsillo activo lado izquierdo
  sinJambaDer: boolean;        // Bolsillo activo lado derecho
  anchoJambaLinea?: number;    // Valor jamba_1_lado_mm desde la receta
  extIzqMm?: number;           // Extensión real de bolsillo izquierdo (extraIzq)
  extDerMm?: number;           // Extensión real de bolsillo derecho (extraDer)
  largoTotalMarcoMm?: number;  // Largo total del marco/umbral/dintel extendido
  hojasEscondidasIzq?: 1 | 2;
  hojasEscondidasDer?: 1 | 2;
  standardBarLengthMm?: number;
  exceedsBarLength?: boolean;
}

export const EsquemaPlantaHojaEscindida: React.FC<EsquemaHojaEscindidaProps> = ({
  anchoVano = 3000,
  cantidadHojas = 2,
  anchoZocaloFinal = 1539,
  solapeIzq = 30,
  solapeDer = 30,
  sinJambaIzq = true,
  sinJambaDer = false,
  anchoJambaLinea = 39,
  extIzqMm,
  extDerMm,
  largoTotalMarcoMm,
  hojasEscondidasIzq = 1,
  hojasEscondidasDer = 1,
  standardBarLengthMm = 6000,
  exceedsBarLength = false,
}) => {
  const patternId = useId().replace(/:/g, "_");
  const safeVano = Math.max(100, roundPocketMm(Number(anchoVano || 0)));
  const safeLeaves = Math.max(1, Number(cantidadHojas || 1));
  const safeSolapeIzq = sinJambaIzq ? Math.max(0, roundPocketMm(Number(solapeIzq || 0))) : 0;
  const safeSolapeDer = sinJambaDer ? Math.max(0, roundPocketMm(Number(solapeDer || 0))) : 0;
  const safeJamba = Math.max(0, roundPocketMm(Number(anchoJambaLinea || 0)));
  const safeZocalo = Math.max(10, roundPocketMm(Number(anchoZocaloFinal || safeVano / safeLeaves)));

  const extIzq = sinJambaIzq
    ? roundPocketMm(extIzqMm !== undefined ? extIzqMm : safeZocalo * hojasEscondidasIzq)
    : 0;
  const extDer = sinJambaDer
    ? roundPocketMm(extDerMm !== undefined ? extDerMm : safeZocalo * hojasEscondidasDer)
    : 0;

  const largoTotalMarco = roundPocketMm(
    largoTotalMarcoMm !== undefined ? largoTotalMarcoMm : safeVano + extIzq + extDer,
  );

  // Dimensiones SVG
  const svgWidth = 840;
  const svgHeight = 290;
  const marginX = 56;
  const anchoUtilSvg = svgWidth - marginX * 2;

  const maxMedida = Math.max(largoTotalMarco, safeVano, 1);
  const scale = anchoUtilSvg / maxMedida;

  const frameTotalPx = largoTotalMarco * scale;
  const frameStartX = (svgWidth - frameTotalPx) / 2;
  const extIzqPx = extIzq * scale;
  const extDerPx = extDer * scale;
  const vanoPx = safeVano * scale;

  const vanoStartX = frameStartX + extIzqPx;
  const vanoEndX = vanoStartX + vanoPx;
  const frameEndX = frameStartX + frameTotalPx;

  const jambVisualBase = Math.max(safeJamba * scale, 5);
  const jIzqDrawW = jambVisualBase;
  const jDerDrawW = jambVisualBase;
  const sIzqPx = safeSolapeIzq * scale;
  const sDerPx = safeSolapeDer * scale;

  // Posiciones reales del paño de hojas cerrado:
  // En lado con bolsillo, la jamba está dentro del muro (no descuenta W), la hoja llega a W +/- solape
  // En lado sin bolsillo, la jamba está en el borde del vano W, la hoja llega al interior de la jamba
  const panoStartX = sinJambaIzq ? vanoStartX - sIzqPx : vanoStartX + jIzqDrawW;
  const panoEndX = sinJambaDer ? vanoEndX + sDerPx : vanoEndX - jDerDrawW;
  const panoTotalPx = Math.max(10, panoEndX - panoStartX);

  const hojaPx = Math.min(panoTotalPx, Math.max(14, safeZocalo * scale));
  const pasoPorHojaPx =
    safeLeaves > 1 ? (panoTotalPx - hojaPx) / (safeLeaves - 1) : 0;

  const yWall = 126;
  const yGuia1 = 102; // Guía exterior
  const yGuia2 = 142; // Guía interior
  const altoHoja = 14;

  const hojas = Array.from({ length: safeLeaves }, (_, i) => {
    const x = panoStartX + i * pasoPorHojaPx;
    const esGuiaExterior =
      safeLeaves === 4 ? i === 0 || i === 3 : i % 2 === 0;
    return {
      index: i + 1,
      x,
      y: esGuiaExterior ? yGuia1 : yGuia2,
      esGuiaExterior,
    };
  });

  // Posición obligatoria de AMBAS jambas verticales
  const leftJambX = sinJambaIzq ? frameStartX : vanoStartX;
  const rightJambX = sinJambaDer ? frameEndX - jDerDrawW : vanoEndX - jDerDrawW;

  return (
    <div className="w-full rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
            Esquema Técnico en Planta (Vista Superior)
          </h4>
          <p className="text-[11px] text-slate-500">
            {safeLeaves} {safeLeaves === 1 ? "Hoja" : "Hojas"} · Zócalo/Cabezal:{" "}
            <strong className="text-slate-700">{formatPocketMm(safeZocalo)} mm</strong>{" "}
            · Largo Total Marco:{" "}
            <strong className={exceedsBarLength ? "text-amber-700" : "text-indigo-700"}>
              {formatPocketMm(largoTotalMarco)} mm
            </strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-[11px] font-medium">
          <span className="flex items-center gap-1.5 text-slate-600">
            <span className="h-2.5 w-2.5 rounded-sm bg-slate-500 inline-block" /> Muro / Jambas
          </span>
          <span className="flex items-center gap-1.5 text-sky-700">
            <span className="h-2.5 w-2.5 rounded-sm bg-sky-500 inline-block" /> Guía 1
          </span>
          <span className="flex items-center gap-1.5 text-indigo-700">
            <span className="h-2.5 w-2.5 rounded-sm bg-indigo-500 inline-block" /> Guía 2
          </span>
          <span className="flex items-center gap-1.5 text-emerald-700">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500 inline-block" /> Solape Muro
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        className="w-full h-auto max-h-64 select-none overflow-visible"
      >
        <defs>
          <pattern
            id={`muroHatch_${patternId}`}
            width="8"
            height="8"
            patternTransform="rotate(45 0 0)"
            patternUnits="userSpaceOnUse"
          >
            <line x1="0" y1="0" x2="0" y2="8" stroke="#94a3b8" strokeWidth="2" />
          </pattern>
        </defs>

        {/* COTA 1 (SUPERIOR): LARGO TOTAL DE MARCO (INCLUYE BOLSILLOS Y JAMBAS) */}
        <g className="text-[10px] font-bold">
          <line
            x1={frameStartX}
            y1={20}
            x2={frameEndX}
            y2={20}
            stroke={exceedsBarLength ? "#b45309" : "#4f46e5"}
            strokeWidth="1.6"
          />
          <line
            x1={frameStartX}
            y1={14}
            x2={frameStartX}
            y2={yGuia1 - 6}
            stroke={exceedsBarLength ? "#b45309" : "#4f46e5"}
            strokeWidth="1"
            strokeDasharray="3,3"
          />
          <line
            x1={frameEndX}
            y1={14}
            x2={frameEndX}
            y2={yGuia1 - 6}
            stroke={exceedsBarLength ? "#b45309" : "#4f46e5"}
            strokeWidth="1"
            strokeDasharray="3,3"
          />
          <rect
            x={svgWidth / 2 - 145}
            y={9}
            width="290"
            height="20"
            rx="4"
            fill={exceedsBarLength ? "#fef3c7" : "#eef2ff"}
          />
          <text
            x={svgWidth / 2}
            y={23}
            textAnchor="middle"
            fill={exceedsBarLength ? "#92400e" : "#3730a3"}
          >
            Largo Total Marco: {formatPocketMm(largoTotalMarco)} mm
            {exceedsBarLength ? ` (> ${standardBarLengthMm} mm)` : ""}
          </text>
        </g>

        {/* COTA 2 (INTERMEDIA): EXTENSIÓN BOLSILLO IZQ Y DER POR SEPARADO */}
        {sinJambaIzq && extIzq > 0 && (
          <g className="text-[9px] font-bold fill-sky-700">
            <line x1={frameStartX} y1={52} x2={vanoStartX} y2={52} stroke="#0284c7" strokeWidth="1.3" />
            <line x1={vanoStartX} y1={45} x2={vanoStartX} y2={yGuia1 - 4} stroke="#0284c7" strokeWidth="1" strokeDasharray="2,2" />
            <rect x={(frameStartX + vanoStartX) / 2 - 58} y={42} width="116" height="17" rx="3" fill="#e0f2fe" />
            <text x={(frameStartX + vanoStartX) / 2} y={54} textAnchor="middle">
              Bolsillo Izq: +{formatPocketMm(extIzq)} mm
            </text>
          </g>
        )}

        {sinJambaDer && extDer > 0 && (
          <g className="text-[9px] font-bold fill-sky-700">
            <line x1={vanoEndX} y1={52} x2={frameEndX} y2={52} stroke="#0284c7" strokeWidth="1.3" />
            <line x1={vanoEndX} y1={45} x2={vanoEndX} y2={yGuia1 - 4} stroke="#0284c7" strokeWidth="1" strokeDasharray="2,2" />
            <rect x={(vanoEndX + frameEndX) / 2 - 58} y={42} width="116" height="17" rx="3" fill="#e0f2fe" />
            <text x={(vanoEndX + frameEndX) / 2} y={54} textAnchor="middle">
              Bolsillo Der: +{formatPocketMm(extDer)} mm
            </text>
          </g>
        )}

        {/* MUROS Y BOLSILLOS EN MAMPOSTERÍA */}
        {/* Lado izquierdo */}
        {sinJambaIzq ? (
          <g>
            {/* Muro exterior izquierda */}
            <rect
              x={10}
              y={yWall}
              width={Math.max(8, frameStartX - 10)}
              height={24}
              fill={`url(#muroHatch_${patternId})`}
              stroke="#475569"
              strokeWidth="1.2"
            />
            {/* Cavidad bolsillo izq (muro doble tabique) */}
            <rect
              x={frameStartX}
              y={yGuia1 - 12}
              width={Math.max(6, extIzqPx)}
              height={11}
              fill={`url(#muroHatch_${patternId})`}
              stroke="#64748b"
              strokeWidth="1"
            />
            <rect
              x={frameStartX}
              y={yGuia2 + altoHoja + 1}
              width={Math.max(6, extIzqPx)}
              height={11}
              fill={`url(#muroHatch_${patternId})`}
              stroke="#64748b"
              strokeWidth="1"
            />
          </g>
        ) : (
          <rect
            x={10}
            y={yWall}
            width={Math.max(8, vanoStartX - 10)}
            height={24}
            fill={`url(#muroHatch_${patternId})`}
            stroke="#475569"
            strokeWidth="1.5"
          />
        )}

        {/* Lado derecho */}
        {sinJambaDer ? (
          <g>
            <rect
              x={frameEndX}
              y={yWall}
              width={Math.max(8, svgWidth - 10 - frameEndX)}
              height={24}
              fill={`url(#muroHatch_${patternId})`}
              stroke="#475569"
              strokeWidth="1.2"
            />
            {/* Cavidad bolsillo der */}
            <rect
              x={vanoEndX}
              y={yGuia1 - 12}
              width={Math.max(6, extDerPx)}
              height={11}
              fill={`url(#muroHatch_${patternId})`}
              stroke="#64748b"
              strokeWidth="1"
            />
            <rect
              x={vanoEndX}
              y={yGuia2 + altoHoja + 1}
              width={Math.max(6, extDerPx)}
              height={11}
              fill={`url(#muroHatch_${patternId})`}
              stroke="#64748b"
              strokeWidth="1"
            />
          </g>
        ) : (
          <rect
            x={vanoEndX}
            y={yWall}
            width={Math.max(8, svgWidth - 10 - vanoEndX)}
            height={24}
            fill={`url(#muroHatch_${patternId})`}
            stroke="#475569"
            strokeWidth="1.5"
          />
        )}

        {/* GUÍAS DE CORREDERA / MARCO EXTENDIDO (DE JAMBA A JAMBA) */}
        <line
          x1={frameStartX}
          y1={yGuia1 + altoHoja / 2}
          x2={frameEndX}
          y2={yGuia1 + altoHoja / 2}
          stroke="#94a3b8"
          strokeWidth="1.4"
          strokeDasharray="4,3"
        />
        <line
          x1={frameStartX}
          y1={yGuia2 + altoHoja / 2}
          x2={frameEndX}
          y2={yGuia2 + altoHoja / 2}
          stroke="#94a3b8"
          strokeWidth="1.4"
          strokeDasharray="4,3"
        />

        {/* SIEMPRE DIBUJAR AMBAS JAMBAS VERTICALES (EXTREMO DE BOLSILLO O BORDE DE VANO) */}
        <g>
          <rect
            x={leftJambX}
            y={yGuia1 - 4}
            width={jIzqDrawW}
            height={yGuia2 - yGuia1 + altoHoja + 8}
            fill="#334155"
            rx="1"
          />
          <text
            x={leftJambX + jIzqDrawW / 2}
            y={yGuia2 + altoHoja + 16}
            textAnchor="middle"
            className="text-[8px] font-bold fill-slate-600"
          >
            Jamba
          </text>
        </g>
        <g>
          <rect
            x={rightJambX}
            y={yGuia1 - 4}
            width={jDerDrawW}
            height={yGuia2 - yGuia1 + altoHoja + 8}
            fill="#334155"
            rx="1"
          />
          <text
            x={rightJambX + jDerDrawW / 2}
            y={yGuia2 + altoHoja + 16}
            textAnchor="middle"
            className="text-[8px] font-bold fill-slate-600"
          >
            Jamba
          </text>
        </g>

        {/* ZONAS DE SOLAPE EN CRUCES ENTRE HOJAS */}
        {hojas.slice(0, -1).map((h, idx) => {
          const nextH = hojas[idx + 1];
          const overlapStart = nextH.x;
          const overlapEnd = h.x + hojaPx;
          const overlapWidth = overlapEnd - overlapStart;
          if (overlapWidth <= 0) return null;

          return (
            <g key={`cruce-${idx}`}>
              <rect
                x={overlapStart}
                y={yGuia1 - 3}
                width={overlapWidth}
                height={yGuia2 - yGuia1 + altoHoja + 6}
                fill="#fef3c7"
                stroke="#f59e0b"
                strokeWidth="1"
                strokeDasharray="2,2"
                rx="2"
              />
              <text
                x={overlapStart + overlapWidth / 2}
                y={yWall + 14}
                textAnchor="middle"
                className="text-[9px] font-bold fill-amber-800"
              >
                Cruce
              </text>
            </g>
          );
        })}

        {/* DIBUJO DE LAS HOJAS */}
        {hojas.map((h) => (
          <g key={h.index}>
            <rect
              x={h.x}
              y={h.y}
              width={hojaPx}
              height={altoHoja}
              rx="2"
              fill={h.esGuiaExterior ? "#e0f2fe" : "#e0e7ff"}
              stroke={h.esGuiaExterior ? "#0284c7" : "#4338ca"}
              strokeWidth="1.8"
            />
            <rect
              x={h.x}
              y={h.y}
              width={4.5}
              height={altoHoja}
              fill={h.esGuiaExterior ? "#0284c7" : "#4338ca"}
            />
            <rect
              x={h.x + hojaPx - 4.5}
              y={h.y}
              width={4.5}
              height={altoHoja}
              fill={h.esGuiaExterior ? "#0284c7" : "#4338ca"}
            />

            <text
              x={h.x + hojaPx / 2}
              y={h.esGuiaExterior ? h.y - 7 : h.y + altoHoja + 13}
              textAnchor="middle"
              className={`text-[10px] font-bold ${
                h.esGuiaExterior ? "fill-sky-800" : "fill-indigo-800"
              }`}
            >
              H{h.index} ({formatPocketMm(safeZocalo)})
            </text>
          </g>
        ))}

        {/* INDICADORES DE SOLAPE SOBRE MURO (IZQ Y DER POR SEPARADO) */}
        {sinJambaIzq && safeSolapeIzq > 0 && (
          <g>
            <rect x={panoStartX} y={yWall + 8} width={Math.max(3, sIzqPx)} height={6} fill="#10b981" rx="1" />
            <text
              x={panoStartX - 4}
              y={yWall - 2}
              textAnchor="end"
              className="text-[9px] font-bold fill-emerald-700"
            >
              Solape Izq: +{formatPocketMm(safeSolapeIzq)} mm
            </text>
          </g>
        )}

        {sinJambaDer && safeSolapeDer > 0 && (
          <g>
            <rect x={vanoEndX} y={yWall + 8} width={Math.max(3, sDerPx)} height={6} fill="#10b981" rx="1" />
            <text
              x={panoEndX + 4}
              y={yWall - 2}
              textAnchor="start"
              className="text-[9px] font-bold fill-emerald-700"
            >
              Solape Der: +{formatPocketMm(safeSolapeDer)} mm
            </text>
          </g>
        )}

        {/* COTA INFERIOR: LUZ LIBRE VANO (W) */}
        <g className="text-[11px] font-bold fill-slate-700">
          <line x1={vanoStartX} y1={246} x2={vanoEndX} y2={246} stroke="#059669" strokeWidth="1.6" />
          <line x1={vanoStartX} y1={yGuia2 + altoHoja + 6} x2={vanoStartX} y2={254} stroke="#059669" strokeWidth="1.2" strokeDasharray="3,2" />
          <line x1={vanoEndX} y1={yGuia2 + altoHoja + 6} x2={vanoEndX} y2={254} stroke="#059669" strokeWidth="1.2" strokeDasharray="3,2" />
          <rect x={(vanoStartX + vanoEndX) / 2 - 98} y={236} width="196" height="20" rx="4" fill="#ecfdf5" />
          <text x={(vanoStartX + vanoEndX) / 2} y={250} textAnchor="middle" fill="#047857">
            Luz Libre Vano (W): {formatPocketMm(safeVano)} mm
          </text>
        </g>
      </svg>
    </div>
  );
};

export const EsquemaAlzadoHojaEscindida: React.FC<EsquemaHojaEscindidaProps> = ({
  anchoVano = 3000,
  altoVano = 2100,
  cantidadHojas = 2,
  anchoZocaloFinal = 1539,
  solapeIzq = 30,
  solapeDer = 30,
  sinJambaIzq = true,
  sinJambaDer = false,
  anchoJambaLinea = 39,
  extIzqMm,
  extDerMm,
  largoTotalMarcoMm,
  hojasEscondidasIzq = 1,
  hojasEscondidasDer = 1,
  standardBarLengthMm = 6000,
  exceedsBarLength = false,
}) => {
  const patternId = useId().replace(/:/g, "_");
  const safeVano = Math.max(100, roundPocketMm(Number(anchoVano || 0)));
  const safeH = Math.max(200, roundPocketMm(Number(altoVano || 2100)));
  const safeLeaves = Math.max(1, Number(cantidadHojas || 1));
  const safeSolapeIzq = sinJambaIzq ? Math.max(0, roundPocketMm(Number(solapeIzq || 0))) : 0;
  const safeSolapeDer = sinJambaDer ? Math.max(0, roundPocketMm(Number(solapeDer || 0))) : 0;
  const safeJamba = Math.max(0, roundPocketMm(Number(anchoJambaLinea || 0)));
  const safeZocalo = Math.max(10, roundPocketMm(Number(anchoZocaloFinal || safeVano / safeLeaves)));

  const extIzq = sinJambaIzq
    ? roundPocketMm(extIzqMm !== undefined ? extIzqMm : safeZocalo * hojasEscondidasIzq)
    : 0;
  const extDer = sinJambaDer
    ? roundPocketMm(extDerMm !== undefined ? extDerMm : safeZocalo * hojasEscondidasDer)
    : 0;
  const largoTotalMarco = roundPocketMm(
    largoTotalMarcoMm !== undefined ? largoTotalMarcoMm : safeVano + extIzq + extDer,
  );

  const svgWidth = 840;
  const svgHeight = 250;
  const marginX = 56;
  const topPad = 42;
  const bottomPad = 42;
  const availW = svgWidth - marginX * 2;
  const availH = svgHeight - topPad - bottomPad;

  const scale = Math.min(availW / Math.max(largoTotalMarco, 1), availH / Math.max(safeH, 1));
  const frameW = largoTotalMarco * scale;
  const frameH = safeH * scale;
  const frameX = (svgWidth - frameW) / 2;
  const frameY = topPad + (availH - frameH) / 2;

  const extIzqPx = extIzq * scale;
  const vanoW = safeVano * scale;
  const vanoX = frameX + extIzqPx;
  const vanoEndX = vanoX + vanoW;

  const jambT = Math.max(4.5, safeJamba * scale);
  const railT = Math.max(4.5, jambT);

  const leafAreaStartX = sinJambaIzq ? vanoX - safeSolapeIzq * scale : vanoX + jambT;
  const leafAreaEndX = sinJambaDer ? vanoEndX + safeSolapeDer * scale : vanoEndX - jambT;
  const leafAreaW = Math.max(12, leafAreaEndX - leafAreaStartX);
  const hojaW = Math.min(leafAreaW, Math.max(14, safeZocalo * scale));
  const stepX = safeLeaves > 1 ? (leafAreaW - hojaW) / (safeLeaves - 1) : 0;

  return (
    <div className="w-full rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
            Alzado Frontal (Marco Extendido y Bolsillos)
          </h4>
          <p className="text-[11px] text-slate-500">
            Ambas jambas verticales presentes en extremos del marco ·{" "}
            Dintel con tapajuntas desmontable para mantenimiento
          </p>
        </div>
        <span className="text-[11px] font-bold text-slate-600">
          Alto H: {formatPocketMm(safeH)} mm
        </span>
      </div>

      <svg
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        className="w-full h-auto max-h-56 select-none overflow-visible"
      >
        <defs>
          <pattern
            id={`pocketHatch_${patternId}`}
            width="8"
            height="8"
            patternTransform="rotate(45 0 0)"
            patternUnits="userSpaceOnUse"
          >
            <line x1="0" y1="0" x2="0" y2="8" stroke="#94a3b8" strokeWidth="1.8" />
          </pattern>
        </defs>

        {/* Cota superior: Largo Total de Marco */}
        <g className="text-[10px] font-bold">
          <line
            x1={frameX}
            y1={16}
            x2={frameX + frameW}
            y2={16}
            stroke={exceedsBarLength ? "#b45309" : "#4f46e5"}
            strokeWidth="1.5"
          />
          <line x1={frameX} y1={11} x2={frameX} y2={frameY} stroke="#94a3b8" strokeWidth="1" strokeDasharray="3,3" />
          <line x1={frameX + frameW} y1={11} x2={frameX + frameW} y2={frameY} stroke="#94a3b8" strokeWidth="1" strokeDasharray="3,3" />
          <rect
            x={svgWidth / 2 - 125}
            y={6}
            width="250"
            height="18"
            rx="4"
            fill={exceedsBarLength ? "#fef3c7" : "#eef2ff"}
          />
          <text x={svgWidth / 2} y={18.5} textAnchor="middle" fill={exceedsBarLength ? "#92400e" : "#3730a3"}>
            Largo Total Marco: {formatPocketMm(largoTotalMarco)} mm
            {exceedsBarLength ? ` (> ${standardBarLengthMm} mm)` : ""}
          </text>
        </g>

        {/* Zonas de Bolsillo Embutido en Muro */}
        {sinJambaIzq && extIzqPx > 0 && (
          <rect
            x={frameX}
            y={frameY}
            width={extIzqPx}
            height={frameH}
            fill={`url(#pocketHatch_${patternId})`}
            stroke="#94a3b8"
            strokeWidth="1"
          />
        )}
        {sinJambaDer && extDer * scale > 0 && (
          <rect
            x={vanoEndX}
            y={frameY}
            width={extDer * scale}
            height={frameH}
            fill={`url(#pocketHatch_${patternId})`}
            stroke="#94a3b8"
            strokeWidth="1"
          />
        )}

        {/* Dintel y Umbral Extendidos */}
        <rect x={frameX} y={frameY} width={frameW} height={railT} fill="#475569" />
        <rect x={frameX} y={frameY + frameH - railT} width={frameW} height={railT} fill="#475569" />

        {/* SIEMPRE AMBAS JAMBAS VERTICALES (extremo exterior del bolsillo si hay bolsillo, borde del vano si no hay) */}
        <rect x={frameX} y={frameY} width={jambT} height={frameH} fill="#1e293b" />
        <rect x={frameX + frameW - jambT} y={frameY} width={jambT} height={frameH} fill="#1e293b" />

        {/* Hojas corredizas */}
        {Array.from({ length: safeLeaves }, (_, i) => {
          const lx = leafAreaStartX + i * stepX;
          const ly = frameY + railT;
          const lh = Math.max(16, frameH - railT * 2);
          const sashT = Math.max(3.5, Math.min(7, hojaW * 0.08));
          const gw = Math.max(4, hojaW - sashT * 2);
          const gh = Math.max(6, lh - sashT * 2);
          return (
            <g key={`alzado-h-${i}`}>
              <rect
                x={lx}
                y={ly}
                width={hojaW}
                height={lh}
                fill="#475569"
                stroke="#1e293b"
                strokeWidth="1"
              />
              <rect
                x={lx + sashT}
                y={ly + sashT}
                width={gw}
                height={gh}
                fill="#e0f2fe"
                stroke="#0284c7"
                strokeWidth="0.9"
              />
              <text
                x={lx + hojaW / 2}
                y={ly + lh / 2 + 3}
                textAnchor="middle"
                className="text-[9px] font-bold fill-slate-700"
              >
                H{i + 1}
              </text>
            </g>
          );
        })}

        {/* Líneas límite del Vano Libre W */}
        {sinJambaIzq && (
          <line x1={vanoX} y1={frameY - 4} x2={vanoX} y2={frameY + frameH + 14} stroke="#059669" strokeWidth="1.3" strokeDasharray="4,3" />
        )}
        {sinJambaDer && (
          <line x1={vanoEndX} y1={frameY - 4} x2={vanoEndX} y2={frameY + frameH + 14} stroke="#059669" strokeWidth="1.3" strokeDasharray="4,3" />
        )}

        {/* Cota inferior: Vano Libre W */}
        <g className="text-[10px] font-bold">
          <line x1={vanoX} y1={frameY + frameH + 16} x2={vanoEndX} y2={frameY + frameH + 16} stroke="#059669" strokeWidth="1.4" />
          <rect x={(vanoX + vanoEndX) / 2 - 86} y={frameY + frameH + 7} width="172" height="17" rx="4" fill="#ecfdf5" />
          <text x={(vanoX + vanoEndX) / 2} y={frameY + frameH + 19} textAnchor="middle" fill="#047857">
            Vano Libre W: {formatPocketMm(safeVano)} mm
          </text>
        </g>
      </svg>
    </div>
  );
};

export default EsquemaPlantaHojaEscindida;
