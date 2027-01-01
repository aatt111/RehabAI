import assets from '../pose/asset-config.json';
import { useEffect, useRef, useState } from 'react';
import type { usePracticeSession } from '../session/usePracticeSession';
import { presets } from '../pose/captureOptions';

type Session = ReturnType<typeof usePracticeSession>;
const names = [
  '鼻',
  '左眼内',
  '左眼',
  '左眼外',
  '右眼内',
  '右眼',
  '右眼外',
  '左耳',
  '右耳',
  '左嘴角',
  '右嘴角',
  '左肩',
  '右肩',
  '左肘',
  '右肘',
  '左腕',
  '右腕',
  '左小指',
  '右小指',
  '左食指',
  '右食指',
  '左拇指',
  '右拇指',
  '左髋',
  '右髋',
  '左膝',
  '右膝',
  '左踝',
  '右踝',
  '左脚跟',
  '右脚跟',
  '左脚尖',
  '右脚尖',
];
const stage = { ready: '起点', raising: '上抬', holding: '目标区', returning: '回落', unknown: '等待' };

export function CaptureSettings({ camera, setCamera, trial, setTrial, devices, pulling }: Session) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button className="capture-settings" onClick={() => dialog.current?.showModal()} aria-haspopup="dialog">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 7h5m4 0h9M3 17h11m4 0h3" />
          <circle cx="10" cy="7" r="2" />
          <circle cx="16" cy="17" r="2" />
        </svg>
        取景设置{trial ? (pulling ? ' · 含试拉' : ' · 含试抬') : ''}
      </button>
      <dialog ref={dialog} className="practice-details capture-config" aria-label="取景设置">
        <h2>取景设置</h2>
        <label>
          摄像头
          <select value={camera.lens} onChange={(e) => setCamera({ ...camera, lens: e.target.value })}>
            <option value="user">前置优先</option>
            <option value="environment">后置优先</option>
            {devices.map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || '镜头 ' + (i + 1)}
              </option>
            ))}
          </select>
        </label>
        <label>
          请求分辨率
          <select
            value={camera.preset}
            onChange={(e) => setCamera({ ...camera, preset: e.target.value as keyof typeof presets })}
          >
            {Object.entries(presets).map(([key, size]) => (
              <option key={key} value={key}>
                {size.length ? size.join(' × ') : '设备默认'}
              </option>
            ))}
          </select>
        </label>
        <p>
          {pulling ? '正面取景，确认头顶上方的手腕和两侧肘部入画。' : '横放手机，给两侧手臂留出空间。'}实际镜头和画幅由设备决定。首次授权后，可在准备页选择浏览器列出的镜头。
        </p>
        <label>
          <input type="checkbox" checked={trial} onChange={(e) => setTrial(e.target.checked)} />{' '}
          {pulling ? '先试拉一次，不计次数' : '先试抬一次，不计次数'}
        </label>
        <form method="dialog">
          <button>完成</button>
        </form>
      </dialog>
    </>
  );
}

function Report({ metrics, pulling }: Pick<Session, 'metrics' | 'pulling'>) {
  const [s, refresh] = useState(metrics.snapshot);
  useEffect(() => {
    const id = window.setInterval(() => refresh(metrics.snapshot()), 500);
    return () => window.clearInterval(id);
  }, [metrics]);
  const percent = (n: number) => (s.frames ? ((100 * n) / s.frames).toFixed(1) + '%' : '—');
  return (
    <>
      <p>
        Full · {assets.modelVersion} · Vision {assets.visionVersion}
      </p>
      <p>{s.camera}</p>
      <dl>
        <div>
          <dt>人体</dt>
          <dd>{s.current.person}</dd>
        </div>
        <div>
          <dt>画内可见点 ≥ 0.5</dt>
          <dd>{s.current.valid} / 33</dd>
        </div>
        <div>
          <dt>运动骨架</dt>
          <dd>{s.current.skeleton}</dd>
        </div>
        <div>
          <dt>肌群</dt>
          <dd>{s.current.muscles}</dd>
        </div>
        <div>
          <dt>计数</dt>
          <dd>{s.current.counting}</dd>
        </div>
        <div>
          <dt>检测器自动恢复</dt>
          <dd>{s.restarts} 次</dd>
        </div>
      </dl>
      <p>最近未显示原因 · {s.lastLoss}</p>
      <p>
        首捕 / 最近恢复（含离画） ·{' '}
        {[s.firstMs, s.reacquireMs].map((n) => (n === undefined ? '—' : Math.round(n) + ' ms')).join(' / ')}
      </p>
      <dl>
        {['肩', '肘', '腕', '髋'].map((part, i) => (
          <div key={part}>
            <dt>{part}可见度 · 左 / 右</dt>
            <dd>
              {s.current.joints
                .slice(i * 2, i * 2 + 2)
                .map((v) => v?.toFixed(2) ?? '—')
                .join(' / ')}
            </dd>
          </div>
        ))}
        <div>
          <dt>视频呈现帧率</dt>
          <dd>{s.inputFps === undefined ? '—' : s.inputFps.toFixed(1) + ' FPS'}</dd>
        </div>
      </dl>
      <dl>
        <div>
          <dt>实际输入</dt>
          <dd>
            {s.width} × {s.height}
          </dd>
        </div>
        <div>
          <dt>有效推理</dt>
          <dd>{s.fps.toFixed(1)} FPS</dd>
        </div>
        <div>
          <dt>平均 / P95 毫秒</dt>
          <dd>
            {s.mean.toFixed(1)} / {s.p95.toFixed(1)}
          </dd>
        </div>
        <div>
          <dt>暂存 / 恢复</dt>
          <dd>
            {s.breaks} / {s.resumes}
          </dd>
        </div>
        <div>
          <dt>处理帧数</dt>
          <dd>{s.frames}</dd>
        </div>
        <div>
          <dt>跟踪提示</dt>
          <dd>{s.prompts}</dd>
        </div>
      </dl>
      <small>当前连接 · 延迟取最近 240 帧 · 仅在本机内存中统计</small>
      <h3>取消原因</h3>
      {s.reasons.length
        ? s.reasons.map(([why, n]) => (
            <p key={why}>
              {why} × {n}
            </p>
          ))
        : '暂无取消'}
      <details>
        <summary>画面受限原因</summary>
        {s.quality.map(([why, n]) => (
          <p key={why}>
            {why} × {n}
          </p>
        ))}
      </details>
      <details>
        <summary>动作阶段用时</summary>
        {s.phases.map((p, i) => (
          <p key={i}>
            第 {p.rep} 次 · {pulling && p.stage === 'raising' ? '下拉' : pulling && p.stage === 'returning' ? '还原' : stage[p.stage]} · {(p.ms / 1000).toFixed(2)} 秒
          </p>
        ))}
      </details>
      <details>
        <summary>33 点统计</summary>
        <table>
          <thead>
            <tr>
              <th>部位</th>
              <th>丢失或低可见</th>
              <th>出画</th>
              <th>异常</th>
            </tr>
          </thead>
          <tbody>
            {s.points.map((p, i) => (
              <tr key={i}>
                <td>
                  {i} {names[i]}
                </td>
                <td>{percent(p.missing)}</td>
                <td>{percent(p.out)}</td>
                <td>{percent(p.invalid)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}

export function CaptureDiagnostics({ metrics, pulling }: Pick<Session, 'metrics' | 'pulling'>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="practice-diagnostics"
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        诊断
      </button>
      <dialog
        ref={dialog}
        className="practice-details diagnostics"
        onClose={() => setOpen(false)}
        aria-label="跟踪诊断"
      >
        <form method="dialog">
          <h2>跟踪诊断</h2>
          <button>关闭</button>
        </form>
        {open && <Report metrics={metrics} pulling={pulling} />}
      </dialog>
    </>
  );
}
