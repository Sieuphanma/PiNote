import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  GripHorizontal,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Timer,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

interface CountdownTimerProps {
  onClose: () => void;
}

const PRESET_MINUTES = [1, 3, 5, 10, 15, 30, 45, 60, 90];

function playAlarmChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [880, 1046.5, 1318.5]; // A5, C6, E6
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.18);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + idx * 0.18 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.18 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.18);
      osc.stop(ctx.currentTime + idx * 0.18 + 0.38);
    });
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // Ignore if audio context is unavailable
  }
}

function formatCountdown(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (h > 0) {
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  }
  return `${pad(m)}:${pad(s)}`;
}

export const CountdownTimer: React.FC<CountdownTimerProps> = ({ onClose }) => {
  const [pos, setPos] = useState({
    x: Math.max(8, Math.min(window.innerWidth - 328, Math.round(window.innerWidth / 2 - 155))),
    y: 62,
  });
  const [minimized, setMinimized] = useState(false);
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);

  // Keep timer inside viewport whenever window is resized
  useEffect(() => {
    const clampToViewport = () => {
      const approxW = minimized ? 165 : Math.min(312, window.innerWidth - 16);
      setPos((p) => ({
        x: Math.max(8, Math.min(window.innerWidth - approxW - 8, p.x)),
        y: Math.max(46, Math.min(window.innerHeight - 64, p.y)),
      }));
    };
    window.addEventListener('resize', clampToViewport);
    return () => window.removeEventListener('resize', clampToViewport);
  }, [minimized]);

  // Configured time inputs (default 15 minutes)
  const [hoursInput, setHoursInput] = useState('0');
  const [minutesInput, setMinutesInput] = useState('15');
  const [secondsInput, setSecondsInput] = useState('0');

  const [configuredSec, setConfiguredSec] = useState(15 * 60);
  const [remainingMs, setRemainingMs] = useState(15 * 60 * 1000);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const deadlineRef = useRef<number>(0);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const startDrag = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, input')) return;
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y };
    const onMove = (ev: PointerEvent) => {
      if (!dragRef.current) return;
      setPos({
        x: Math.max(6, Math.min(window.innerWidth - 180, dragRef.current.ox + (ev.clientX - dragRef.current.sx))),
        y: Math.max(46, Math.min(window.innerHeight - 60, dragRef.current.oy + (ev.clientY - dragRef.current.sy))),
      });
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Accurate wall-clock countdown loop
  useEffect(() => {
    if (!running) return;
    deadlineRef.current = Date.now() + remainingMs;
    const id = window.setInterval(() => {
      const left = Math.max(0, deadlineRef.current - Date.now());
      setRemainingMs(left);
      if (left <= 0) {
        setRunning(false);
        setFinished(true);
        if (soundEnabledRef.current) {
          playAlarmChime();
        }
      }
    }, 150);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  const applyCustomTime = useCallback((hStr: string, mStr: string, sStr: string) => {
    const h = Math.max(0, Math.min(99, parseInt(hStr || '0', 10) || 0));
    const m = Math.max(0, Math.min(999, parseInt(mStr || '0', 10) || 0));
    const s = Math.max(0, Math.min(999, parseInt(sStr || '0', 10) || 0));
    const total = h * 3600 + m * 60 + s;
    setRunning(false);
    setFinished(false);
    setConfiguredSec(total);
    setRemainingMs(total * 1000);
  }, []);

  const selectPresetMinutes = (mins: number) => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    const hStr = String(h);
    const mStr = String(m);
    const sStr = '0';
    setHoursInput(hStr);
    setMinutesInput(mStr);
    setSecondsInput(sStr);
    applyCustomTime(hStr, mStr, sStr);
  };

  const handleToggleRun = () => {
    if (running) {
      setRemainingMs(Math.max(0, deadlineRef.current - Date.now()));
      setRunning(false);
      return;
    }
    if (remainingMs <= 0) {
      if (configuredSec <= 0) return;
      setRemainingMs(configuredSec * 1000);
      setFinished(false);
    }
    setFinished(false);
    setRunning(true);
  };

  const handleReset = () => {
    setRunning(false);
    setFinished(false);
    setRemainingMs(configuredSec * 1000);
  };

  const handleAddMinute = () => {
    const addMs = 60 * 1000;
    if (running) {
      deadlineRef.current += addMs;
    }
    setRemainingMs((prev) => prev + addMs);
    setConfiguredSec((prev) => (prev <= 0 ? 60 : prev));
    setFinished(false);
  };

  const remainingSec = Math.ceil(remainingMs / 1000);
  const progressPct =
    configuredSec > 0 ? Math.max(0, Math.min(100, (remainingMs / (configuredSec * 1000)) * 100)) : 0;
  const isWarning = !finished && remainingSec > 0 && remainingSec <= 60;
  const isUrgent = finished || (running && remainingSec > 0 && remainingSec <= 10);

  if (minimized) {
    return (
      <div
        className={`timer-minimized ${isUrgent ? 'urgent' : isWarning ? 'warning' : ''}`}
        style={{ left: pos.x, top: pos.y }}
        onPointerDown={startDrag}
      >
        <Timer size={15} />
        <span className="timer-mini-val">{formatCountdown(remainingSec)}</span>
        <button
          type="button"
          className="icon-btn-xs"
          onClick={handleToggleRun}
          title={running ? 'Tạm dừng' : 'Bắt đầu'}
        >
          {running ? <Pause size={13} /> : <Play size={13} />}
        </button>
        <button type="button" className="btn-xs" onClick={() => setMinimized(false)} title="Mở rộng">
          Mở
        </button>
        <button type="button" className="icon-btn-xs" onClick={onClose} title="Đóng">
          <X size={13} />
        </button>
      </div>
    );
  }

  return (
    <div className="floating-timer" style={{ left: pos.x, top: pos.y }}>
      <div className="rec-header timer-header" onPointerDown={startDrag}>
        <div className="rec-title">
          <GripHorizontal size={14} className="timer-grip" />
          <Timer size={16} />
          <span>Đồng hồ đếm ngược</span>
        </div>
        <div className="timer-win-actions">
          <button
            type="button"
            className="icon-btn-sm"
            onClick={() => setSoundEnabled((v) => !v)}
            title={soundEnabled ? 'Tắt âm báo khi hết giờ' : 'Bật âm báo khi hết giờ'}
          >
            {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
          </button>
          <button type="button" className="icon-btn-sm" onClick={() => setMinimized(true)} title="Thu gọn">
            <Minus size={14} />
          </button>
          <button type="button" className="icon-btn-sm" onClick={onClose} title="Đóng đồng hồ">
            <X size={15} />
          </button>
        </div>
      </div>

      <div className="timer-body">
        {/* Digital Display */}
        <div className={`timer-display ${isUrgent ? 'urgent' : isWarning ? 'warning' : ''}`}>
          <span className="timer-digits">{formatCountdown(remainingSec)}</span>
          {finished && <span className="timer-done-badge">HẾT GIỜ!</span>}
        </div>

        {/* Progress Bar */}
        <div className="timer-progress-track">
          <div
            className={`timer-progress-fill ${isUrgent ? 'urgent' : isWarning ? 'warning' : ''}`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Custom Duration Inputs (H : M : S) */}
        <div className="timer-inputs-row">
          <label className="timer-num-field">
            <span>Giờ</span>
            <input
              type="text"
              inputMode="numeric"
              value={hoursInput}
              disabled={running}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => {
                const v = e.target.value.replace(/[^\d]/g, '').slice(0, 2);
                setHoursInput(v);
                applyCustomTime(v, minutesInput, secondsInput);
              }}
            />
          </label>
          <span className="timer-colon">:</span>
          <label className="timer-num-field">
            <span>Phút</span>
            <input
              type="text"
              inputMode="numeric"
              value={minutesInput}
              disabled={running}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => {
                const v = e.target.value.replace(/[^\d]/g, '').slice(0, 3);
                setMinutesInput(v);
                applyCustomTime(hoursInput, v, secondsInput);
              }}
            />
          </label>
          <span className="timer-colon">:</span>
          <label className="timer-num-field">
            <span>Giây</span>
            <input
              type="text"
              inputMode="numeric"
              value={secondsInput}
              disabled={running}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => {
                const v = e.target.value.replace(/[^\d]/g, '').slice(0, 3);
                setSecondsInput(v);
                applyCustomTime(hoursInput, minutesInput, v);
              }}
            />
          </label>
        </div>

        {/* Quick Presets */}
        <div className="timer-presets">
          {PRESET_MINUTES.map((m) => (
            <button
              key={m}
              type="button"
              className={`timer-preset-chip ${configuredSec === m * 60 && !running ? 'active' : ''}`}
              onClick={() => selectPresetMinutes(m)}
            >
              {m}p
            </button>
          ))}
        </div>

        {/* Primary Action Controls */}
        <div className="timer-actions-row">
          <button
            type="button"
            className={`btn-primary timer-main-btn ${running ? 'is-running' : ''}`}
            disabled={!running && configuredSec <= 0 && remainingMs <= 0}
            onClick={handleToggleRun}
          >
            {running ? <Pause size={15} /> : <Play size={15} />}
            <span>{running ? 'Tạm dừng' : remainingMs > 0 && remainingMs < configuredSec * 1000 ? 'Tiếp tục' : 'Bắt đầu'}</span>
          </button>
          <button
            type="button"
            className="btn-secondary timer-sub-btn"
            onClick={handleAddMinute}
            title="Cộng thêm 1 phút"
          >
            <Plus size={14} />
            <span>1p</span>
          </button>
          <button
            type="button"
            className="btn-secondary timer-sub-btn"
            onClick={handleReset}
            title="Đặt lại về thời gian đã cài"
          >
            <RotateCcw size={14} />
          </button>
        </div>
      </div>
    </div>
  );
};
