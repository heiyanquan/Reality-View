import { useEffect, useRef, useState, useCallback } from 'react';
import { RealityView } from '../three/RealityView.js';

const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });

const INITIAL_HUD = {
  mph: 0,
  range: 212,
  battery: 68,
  tripDist: 1.3,
  tripMinutes: 7,
  now: Date.now(),
};

function TopBar({ hud }) {
  return (
    <div id="topbar">
      <div className="hud-item"><span>{hud.range}</span><span style={{ fontSize: 11 }}>mi</span></div>
      <div className="hud-item"><span className="big">{hud.mph}<span className="unit">MPH</span></span></div>
    </div>
  );
}

function TripCard({ hud, onEndTrip }) {
  const tripTime = timeFormat.format(hud.now + hud.tripMinutes * 60_000).toLowerCase();
  return (
    <div id="tripcard">
      <div className="trip-head"><span className="trip-time">{tripTime}</span><span className="trip-dest">Home</span></div>
      <div className="trip-line"><span>{hud.tripMinutes} min</span><span className="val">{hud.tripDist.toFixed(1)} mi</span></div>
      <div className="trip-btn" onClick={onEndTrip}>End Trip</div>
      <div className="battery"><div className="battery-fill" style={{ width: `${hud.battery.toFixed(1)}%` }} /></div>
      <div id="batlabel"><span>电池</span><span>{Math.round(hud.battery)}%</span></div>
    </div>
  );
}

export default function RealityViewPage() {
  const stageRef = useRef(null);
  const viewRef = useRef(null);
  const [hud, setHud] = useState(INITIAL_HUD);
  const [paused, setPaused] = useState(false);
  const [topdown, setTopdown] = useState(false);
  const [tripEnded, setTripEnded] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const view = new RealityView(stageRef.current, setHud);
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
      if (e.key === 't' || e.key === 'T') toggleTopdown();
      if (e.code === 'Space') { e.preventDefault(); togglePause(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePause, toggleTopdown]);

  const endTrip = useCallback(() => {
    viewRef.current?.endTrip();
    setTripEnded(true);
    setTimeout(() => setTripEnded(false), 2200);
  }, []);

  return (
    <>
      <div id="stage" ref={stageRef} />
      <div id="hud">
        <TopBar hud={hud} />
        {tripEnded && <div id="midmode">行程已结束</div>}
        <TripCard hud={hud} onEndTrip={endTrip} />
      </div>
      <div id="toolbar">
        <button className={topdown ? 'active' : ''} onClick={toggleTopdown}>
          车顶俯视 <span className="kbd">T</span>
        </button>
        <button className={paused ? 'active' : ''} onClick={togglePause}>
          {paused ? '继续' : '暂停'} <span className="kbd">空格</span>
        </button>
      </div>
      <div id="info">{ready ? '拖动旋转视角 · 滚轮缩放' : '正在生成 3D 环境…'}</div>
    </>
  );
}
