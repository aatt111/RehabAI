import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';
import clip from './lateral-raise.mp4?url';
import Skeleton from './Skeleton';
import { duration, fps, frameAt, shotAt } from './timeline';

interface Props {
  captureLabel?: string;
  onExit: () => void;
  onCapture: () => void;
}

function clock(seconds: number) {
  return '0:' + String(Math.floor(seconds)).padStart(2, '0');
}

function play(video: HTMLVideoElement) {
  // Muted autoplay may be blocked by browser preferences. The manual play
  // button remains available. Decode/load errors are handled by onError.
  void video.play().catch(() => {});
}

export default function RaiseDemo({ onExit, onCapture, captureLabel = '开始动作捕捉' }: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [frame, setFrame] = useState(0);
  const [skeleton, setSkeleton] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [slow, setSlow] = useState(false);
  const [ended, setEnded] = useState(false);
  const [failed, setFailed] = useState(false);
  const { dual, index, cue } = shotAt(frame);

  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    const player = video.current!;
    let callback: number | undefined;
    let animation: number | undefined;
    function presented(_: number, metadata: VideoFrameCallbackMetadata) {
      if (!player.seeking) setFrame(frameAt(metadata.mediaTime));
      callback = player.requestVideoFrameCallback(presented);
    }
    function tick() {
      animation = undefined;
      if (player.paused) return;
      if (!player.seeking) setFrame(frameAt(player.currentTime));
      animation = requestAnimationFrame(tick);
    }
    function startFallback() {
      if (animation === undefined) tick();
    }
    if (typeof player.requestVideoFrameCallback === 'function') {
      callback = player.requestVideoFrameCallback(presented);
    } else {
      player.addEventListener('playing', startFallback);
    }
    function hide() { player.pause(); }
    function visibility() { if (document.hidden) hide(); }
    window.addEventListener('pagehide', hide);
    document.addEventListener('visibilitychange', visibility);
    play(player);
    return () => {
      if (callback !== undefined) player.cancelVideoFrameCallback(callback);
      if (animation !== undefined) cancelAnimationFrame(animation);
      player.removeEventListener('playing', startFallback);
      window.removeEventListener('pagehide', hide);
      document.removeEventListener('visibilitychange', visibility);
      player.pause();
    };
  }, []);

  function seek(time: number) {
    video.current!.currentTime = time;
    setFrame(frameAt(time));
    setEnded(time >= duration);
  }

  function replay() {
    const player = video.current!;
    if (failed) {
      setFailed(false);
      player.load();
    }
    seek(0);
    player.playbackRate = slow ? .5 : 1;
    play(player);
  }

  return <dialog className="raise-demo" ref={modal} aria-labelledby="raise-title"
    onCancel={event => { event.preventDefault(); onExit(); }}>
    <div className="raise-heading">
      <h2 id="raise-title">站姿双哑铃侧平举</h2>
      <small>工程演示 · 待审核</small>
      <button className="raise-skeleton-switch" aria-pressed={skeleton} disabled={failed}
        onClick={() => setSkeleton(!skeleton)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7 7h10M4 9l-2 7m18-7 2 7M6 9l2 11h8l2-11" />
          <circle cx="5" cy="7" r="2"/><circle cx="19" cy="7" r="2"/>
          <circle cx="12" cy="3" r="2"/>
        </svg>
        {skeleton ? '隐藏上肢骨架' : '显示上肢骨架'}
      </button>
      <button className="raise-close" aria-label="关闭示范" onClick={onExit}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
    </div>
    <div className="raise-stage">
      <video ref={video} src={clip} playsInline muted disablePictureInPicture
        aria-label="正面完整抬放一次，再由斜前方和侧面同步展示一次"
        onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onSeeked={e => setFrame(frameAt(e.currentTarget.currentTime))}
        onError={() => { setFailed(true); setPlaying(false); }}
        onEnded={() => { setEnded(true); setPlaying(false); setFrame(frameAt(duration)); }} />
      {failed ? <p role="alert">示范视频未能加载，请重试或退出。</p> : <>
        {dual && <div className="raise-divider" />}
        {skeleton && <Skeleton dual={dual} index={index} />}
        <span className="raise-badge">
          <b>{dual ? '02' : '01'} / 02</b>{ended ? '已完成' : cue.phase}
        </span>
        <span className="raise-mark">主要训练区域 · 三角肌中束</span>
      </>}
    </div>
    {!failed && <div className="raise-tips">
      {dual ? <>
        <p><strong>斜前方 45°</strong>{cue.oblique}</p>
        <p><strong>侧面特写</strong>{cue.side}</p>
      </> : <p><strong>正面全身</strong>{cue.front}</p>}
    </div>}
    {ended || failed ? <div key="finish" className="raise-finish">
      <button onClick={replay}>{failed ? '重试' : '重播'}</button>
      <button onClick={onExit}>退出</button>
      <button className="raise-capture" onClick={onCapture}>{captureLabel}</button>
    </div> : <div key="playback" className="raise-playback">
      <button className="raise-play" aria-label={playing ? '暂停示范' : '播放示范'} onClick={() => {
        const player = video.current!;
        if (player.paused) play(player); else player.pause();
      }}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={playing ? 'M8 6v12M16 6v12' : 'M7 5l12 7-12 7Z'} />
        </svg>
      </button>
      <span>{clock(frame / fps)}</span>
      <input type="range" aria-label="演示进度" min={0} max={duration} step={0.01}
        aria-valuetext={clock(frame / fps) + '，' + (dual ? '双机位' : '正面全身') + '，' + cue.phase}
        style={{ '--elapsed': (frame / fps / duration) * 100 + '%' } as CSSProperties}
        value={frame / fps} onChange={e => seek(e.currentTarget.valueAsNumber)} />
      <span>{clock(duration)}</span>
      <button className="raise-speed" aria-label="半速" aria-pressed={slow} onClick={() => {
        video.current!.playbackRate = slow ? 1 : .5;
        setSlow(!slow);
      }}>半速</button>
    </div>}
  </dialog>;
}
