import { useEffect, useRef, useState, useCallback } from 'react';
import { Gta6View } from '../three/Gta6View.js';

const INITIAL_HUD = { mph: 0, cash: 128450, health: 100, armor: 100, wanted: 2, phase: 'approach', wait: 0 };
const ROUTE_STATUS = {
  approach: '前方路口左转',
  turning: '绿箭头 · 正在左转',
  cruise: '沿 Palm Avenue 直行',
};

const cashFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

function Speedo({ mph }) {
  return (
    <div id="gta-speedo">
      <div id="gta-gear">D</div>
      <div id="gta-speed-num">{mph}</div>
      <div id="gta-speed-unit">MPH</div>
    </div>
  );
}

export default function Gta6Page() {
  const stageRef = useRef(null);
  const viewRef = useRef(null);
  const [hud, setHud] = useState(INITIAL_HUD);
  const [paused, setPaused] = useState(false);
  const [topdown, setTopdown] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const view = new Gta6View(stageRef.current, setHud);
    viewRef.current = view;
    setReady(true);
    return () => {
      view.dispose();
      viewRef.current = null;
    };
  }, []);

  const togglePause = useCallback(() => {
    setPaused(prev => {
      const next = !prev;
      viewRef.current?.setPaused(next);
      return next;
    });
  }, []);

  const toggleTopdown = useCallback(() => {
    setTopdown(prev => {
      const next = !prev;
      viewRef.current?.setTopdown(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.repeat || e.target?.closest?.('button, a, input, textarea, select, [contenteditable]')) return;
      if (e.key === 't' || e.key === 'T') toggleTopdown();
      if (e.code === 'Space') { e.preventDefault(); togglePause(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePause, toggleTopdown]);

  return (
    <>
      <div id="stage" ref={stageRef} />
      <div id="hud">
        <div className={`gta-route ${hud.phase}`}>
          <strong>{hud.phase === 'cruise' ? 'Palm Avenue' : 'Ocean Drive'}</strong>
          <span>{hud.phase === 'waiting' ? `红灯 · ${hud.wait} 秒` : ROUTE_STATUS[hud.phase]}</span>
        </div>
        <div id="gta-cash">{cashFormat.format(hud.cash)}</div>
        <Speedo mph={hud.mph} />
        <div id="gta-bars">
          <div className="gta-bar-row">
            <span className="gta-bar-label">HP</span>
            <div className="gta-bar"><div className="gta-bar-fill health" style={{ width: `${hud.health}%` }} /></div>
          </div>
          <div className="gta-bar-row">
            <span className="gta-bar-label">AR</span>
            <div className="gta-bar"><div className="gta-bar-fill armor" style={{ width: `${hud.armor}%` }} /></div>
          </div>
          <div id="gta-stars">{'★'.repeat(hud.wanted)}{'☆'.repeat(5 - hud.wanted)}</div>
        </div>
        {paused && <div id="midmode">已暂停</div>}
      </div>
      <div id="toolbar" className="gta-toolbar">
        <button className={topdown ? 'active' : ''} onClick={toggleTopdown}>
          车顶俯视 <span className="kbd">T</span>
        </button>
        <button className={paused ? 'active' : ''} onClick={togglePause}>
          {paused ? '继续' : '暂停'} <span className="kbd">空格</span>
        </button>
        <button onClick={() => { viewRef.current?.restart(); setPaused(false); }}>重播路线</button>
      </div>
      {!ready && <div id="info">正在生成 3D 环境…</div>}
    </>
  );
}
