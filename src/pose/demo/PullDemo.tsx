import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { pullDuration, pullSequence, pullSteps } from './pullSequence';
import { PullFigure } from './PullFigure';
import { BackView } from './BackView';
import './pull.css';

function Lesson({ onCapture, captureLabel = '开始动作捕捉' }: { onCapture: () => void; captureLabel?: string }) {
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const [slow, setSlow] = useState(false);
  const [joints, setJoints] = useState(true);
  const { depth, step } = pullSequence(time);
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now(), dt = Math.min(100, now - last);
      last = now;
      if (!document.hidden) setTime(t => (t + dt * (slow ? .5 : 1)) % pullDuration);
    }, 1000 / 30);
    return () => window.clearInterval(id);
  }, [playing, slow]);
  return <>
    <header><h2>颈前高位下拉</h2><form method="dialog"><button>关闭</button></form></header>
    <div className="pull-screen">
      <PullFigure depth={depth} joints={joints}/>
      <BackView levels={[depth, depth]} />
      <span>正面 · 动作示意</span>
    </div>
    <div className="pull-play">
      <button onClick={() => setPlaying(!playing)}>{playing ? '暂停' : '播放'}</button>
      <input type="range" aria-label="演示进度" min={0} max={pullDuration} value={Math.floor(time)}
        onChange={e => { setTime(e.currentTarget.valueAsNumber); setPlaying(false); }} />
      <button aria-pressed={slow} onClick={() => setSlow(!slow)}>半速</button>
      <button aria-pressed={joints} onClick={() => setJoints(!joints)}>骨架</button>
    </div>
    <div className="pull-steps" aria-label="分步查看">
      {pullSteps.map((item,i) => <button key={item.at} aria-pressed={step === i}
        onClick={() => { setPlaying(false); setTime(item.at); }}>{item.title}</button>)}
    </div>
    <p>{pullSteps[step].text}</p>
    <small>背部颜色随动作变化，仅示意肌群位置。前置镜头无法判断横杆与胸部的距离。</small>
    <button className="pull-begin" onClick={onCapture}>{captureLabel}</button>
  </>;
}

export function PullDemoButton({ onCapture, captureLabel = '开始动作捕捉' }: { onCapture: () => void; captureLabel?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    if (!open) return;
    const modal = dialog.current!;
    modal.showModal();
    return () => modal.close();
  }, [open]);
  return <>
    <button className="pull-demo-entry" aria-haspopup="dialog" onClick={() => setOpen(true)}>查看动作示范</button>
    {open && createPortal(
      <dialog className="pull-lesson" aria-label="高位下拉分步示范" ref={dialog}
        onClose={e => { if (!e.currentTarget.open) setOpen(false); }}>
        <Lesson captureLabel={captureLabel} onCapture={() => { setOpen(false); onCapture(); }} />
      </dialog>, document.body)}
  </>;
}
