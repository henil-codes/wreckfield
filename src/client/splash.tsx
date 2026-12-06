import './index.css';

import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { FieldResponse } from '../shared/api';
import { dayLabel } from '../shared/daily';
import { STAGES_PER_DAY } from '../shared/physics';
import { fetchField } from './api';
import { fitView, render } from './game/render';

/** Inline feed view: a still frame of today's field + one Launch button. */
export const Splash = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [data, setData] = useState<FieldResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchField()
      .then((d) => {
        if (alive) setData(d);
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : 'Could not load');
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !data) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    render(ctx, fitView(canvas.clientWidth, canvas.clientHeight, dpr), {
      field: data.field,
      debris: data.debris,
      pulses: new Map(),
      ghost: null,
      pastTrails: [],
      trail: [],
      probe: data.field.launcher,
      aim: null,
      ignite: null,
      showZones: false,
      time: 0,
      labels: new Set(),
      coach: false,
      hand: false,
      me: null,
    });
  }, [data]);

  const me = data?.me;
  const done = me ? me.landed || me.stagesUsed >= STAGES_PER_DAY : false;
  const played = me ? me.stagesUsed > 0 : false;

  return (
    <div className="fixed inset-0 flex flex-col bg-[#05060d] text-[#dfe6ff]">
      <div className="px-3 pt-3 text-center">
        <h1 className="text-lg font-extrabold tracking-wide">
          {data ? dayLabel(data.dayNumber) : 'Wreckfield'}
        </h1>
        {!played && !error && (
          <p className="text-sm font-semibold text-[#ffdcb4]">
            Every crash stays. Wrecks have gravity.
          </p>
        )}
        <p className="text-xs text-[#aab4e8]">
          {error ??
            (data
              ? `${data.weekday} · ${data.debris.length} ${data.debris.length === 1 ? 'Wreck' : 'Wrecks'} · ${data.stats.landings} landed`
              : 'Loading today’s field')}
        </p>
        {data?.inbox && (
          <p className="mt-1 text-xs font-semibold text-[#ffcf6b]">
            ★ Your wrecks helped {data.inbox.assists}{' '}
            {data.inbox.assists === 1 ? 'pilot' : 'pilots'} land
          </p>
        )}
      </div>
      <canvas ref={canvasRef} className="flex-1 w-full min-h-0" />
      <div className="flex justify-center pb-4 pt-2">
        <button
          className="px-10 py-3 rounded-full font-extrabold tracking-[0.18em] text-[#05060d] bg-[#5cf2ff] shadow-[0_0_24px_#5cf2ff99] disabled:opacity-30"
          disabled={!data}
          onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
        >
          {done ? 'VIEW FIELD' : 'LAUNCH'}
        </button>
      </div>
    </div>
  );
};

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <Splash />
    </StrictMode>
  );
}
