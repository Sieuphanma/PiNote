import React, { useEffect, useRef, useState } from 'react';
import { Download, Mic, MicOff, Monitor, Square, Video, X } from 'lucide-react';

interface LectureRecorderProps {
  onRequestCompositeCanvas: () => HTMLCanvasElement | null;
  onClose: () => void;
}

export const LectureRecorder: React.FC<LectureRecorderProps> = ({
  onRequestCompositeCanvas,
  onClose,
}) => {
  const [source, setSource] = useState<'screen' | 'canvas'>('screen');
  const [includeMic, setIncludeMic] = useState(true);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamsRef = useRef<MediaStream[]>([]);
  const timerRef = useRef<number | null>(null);
  const canvasLoopRef = useRef<number | null>(null);

  const cleanupStreams = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (canvasLoopRef.current) cancelAnimationFrame(canvasLoopRef.current);
    streamsRef.current.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    streamsRef.current = [];
  };

  useEffect(() => {
    return () => {
      cleanupStreams();
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startRecording = async () => {
    setError(null);
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(null);
    }

    try {
      const tracks: MediaStreamTrack[] = [];

      if (source === 'screen') {
        const displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: 30 },
          audio: true,
        });
        streamsRef.current.push(displayStream);
        displayStream.getTracks().forEach((t) => tracks.push(t));
        displayStream.getVideoTracks()[0]?.addEventListener('ended', () => stopRecording());
      } else {
        // Record whiteboard composite canvas directly at 25fps
        const recCanvas = document.createElement('canvas');
        recCanvas.width = 1280;
        recCanvas.height = 720;
        const rCtx = recCanvas.getContext('2d')!;
        const drawFrame = () => {
          const snap = onRequestCompositeCanvas();
          if (snap) {
            rCtx.fillStyle = '#0f172a';
            rCtx.fillRect(0, 0, recCanvas.width, recCanvas.height);
            const ratio = Math.min(recCanvas.width / snap.width, recCanvas.height / snap.height);
            const dw = snap.width * ratio;
            const dh = snap.height * ratio;
            rCtx.drawImage(snap, (recCanvas.width - dw) / 2, (recCanvas.height - dh) / 2, dw, dh);
          }
          canvasLoopRef.current = requestAnimationFrame(drawFrame);
        };
        drawFrame();
        const canvasStream = recCanvas.captureStream(25);
        streamsRef.current.push(canvasStream);
        canvasStream.getVideoTracks().forEach((t) => tracks.push(t));
      }

      if (includeMic) {
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          streamsRef.current.push(micStream);
          micStream.getAudioTracks().forEach((t) => tracks.push(t));
        } catch {
          setError('Không thể truy cập micro — đang quay không có tiếng mic.');
        }
      }

      const combined = new MediaStream(tracks);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : 'video/webm';

      chunksRef.current = [];
      const mr = new MediaRecorder(combined, { mimeType });
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        setRecordedUrl(url);
        cleanupStreams();
        setRecording(false);
      };

      recorderRef.current = mr;
      mr.start(1000);
      setSeconds(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch (err) {
      cleanupStreams();
      setError(`Đã hủy hoặc trình duyệt chưa cấp quyền ghi hình: ${(err as Error)?.message || ''}`);
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    } else {
      cleanupStreams();
      setRecording(false);
    }
  };

  const fmtTime = (s: number) => {
    const m = Math.floor(s / 60)
      .toString()
      .padStart(2, '0');
    const sec = (s % 60).toString().padStart(2, '0');
    return `${m}:${sec}`;
  };

  return (
    <div className="floating-recorder">
      <div className="rec-header">
        <div className="rec-title">
          <Video size={16} />
          <span>Quay video bài giảng (Offline)</span>
        </div>
        {!recording && (
          <button type="button" className="icon-btn-sm" onClick={onClose}>
            <X size={15} />
          </button>
        )}
      </div>

      {!recording ? (
        <div className="rec-body">
          <div className="rec-source-row">
            <button
              type="button"
              className={`btn-xs ${source === 'screen' ? 'active' : ''}`}
              onClick={() => setSource('screen')}
            >
              <Monitor size={14} /> Toàn màn hình / Tab
            </button>
            <button
              type="button"
              className={`btn-xs ${source === 'canvas' ? 'active' : ''}`}
              onClick={() => setSource('canvas')}
            >
              <Video size={14} /> Riêng bảng viết
            </button>
          </div>

          <button
            type="button"
            className={`btn-xs ${includeMic ? 'active' : ''}`}
            onClick={() => setIncludeMic((v) => !v)}
          >
            {includeMic ? <Mic size={14} /> : <MicOff size={14} />}
            <span>{includeMic ? 'Đang bật Micro thu âm' : 'Tắt Micro'}</span>
          </button>

          {error && <div className="rec-error">{error}</div>}

          <button type="button" className="btn-danger full-width" onClick={startRecording}>
            <Video size={15} /> Bắt đầu quay bài giảng
          </button>

          {recordedUrl && (
            <a
              href={recordedUrl}
              download={`PiNote-BaiGiang-${new Date().toISOString().slice(0, 10)}.webm`}
              className="btn-primary full-width"
              style={{ textDecoration: 'none', justifyContent: 'center' }}
            >
              <Download size={15} /> Tải video vừa quay (.webm)
            </a>
          )}
        </div>
      ) : (
        <div className="rec-body">
          <div className="rec-live-badge">
            <span className="rec-dot" />
            <span>ĐANG QUAY — {fmtTime(seconds)}</span>
          </div>
          <button type="button" className="btn-danger full-width" onClick={stopRecording}>
            <Square size={14} /> Dừng & Lưu video
          </button>
        </div>
      )}
    </div>
  );
};
