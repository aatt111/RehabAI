import { useRef } from 'react';
import { modes, preset, sides, type Settings, type LiveMetrics } from './geometry';
import './studio.css';
const icons = [
  'M4 5h16v14H4ZM9 9l7 3-7 3Z',
  'M4 17l4-9 8 2 4 7M8 8v10h8v-8',
  'M3 17c5-1 2-8 6-10l3 3 3-3c4 2 1 9 6 10M7 16l3-4m7 4-3-4',
  'M12 4v16M4 8q4-4 8 0 4-4 8 0M4 12q4-4 8 0 4-4 8 0M5 16q3-3 7 0 4-3 7 0',
  'M2 13h5l3-8 4 14 3-9 2 3h3',
];
const toggles = {
  bones: '骨架',
  muscles: '肌群',
  deep: '胸廓与手臂解剖',
  angles: '关节角度',
  trail: '手腕轨迹',
  graph: '实时曲线',
};
export function Layers({ settings, set }: { settings: Settings; set: (s: Settings) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <div className="anatomy-tools" aria-label="视觉模式">
      {modes.map((name, i) => {
        const standard = preset(i);
        const matched = Object.keys(toggles).every(
          (k) => settings[k as keyof Settings] === standard[k as keyof Settings],
        );
        return (
          <button key={name} aria-pressed={matched} onClick={() => set(preset(i, settings.opacity))}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={icons[i]} />
            </svg>
            {name}
          </button>
        );
      })}
      <button className="layer-config" aria-label="图层设置" onClick={() => dialog.current?.showModal()}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 7h5m4 0h9M3 17h11m4 0h3" />
          <circle cx="10" cy="7" r="2" />
          <circle cx="16" cy="17" r="2" />
        </svg>
      </button>
      <dialog ref={dialog} className="layer-dialog practice-details" aria-label="自定义图层">
        <form method="dialog">
          <h2>自定义图层</h2>
          <button>完成</button>
        </form>
        {(Object.keys(toggles) as Array<keyof typeof toggles>).map((k) => (
          <label key={k}>
            {toggles[k]}
            <input
              type="checkbox"
              checked={settings[k]}
              onChange={(e) => {
                const next = { ...settings, [k]: e.target.checked };
                if (k === 'deep' && next.deep) next.muscles = true;
                if (k === 'muscles' && !next.muscles) next.deep = false;
                set(next);
              }}
            />
          </label>
        ))}
        <label>
          肌群透明度
          <input
            aria-label="肌群透明度"
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={settings.opacity}
            onChange={(e) => set({ ...settings, opacity: e.target.valueAsNumber })}
          />
        </label>
        <p>橙色标注三角肌中束。颜色随阶段轻微变化，仅作教学示意，不代表肌电、力量或负荷。</p>
      </dialog>
    </div>
  );
}

function Plot({ visual }: { visual?: LiveMetrics }) {
  const samples = visual?.series ?? [],
    now = samples.at(-1)?.t ?? 0;
  const max = samples.some((s) => s.v.some((a) => a !== null && a > 120)) ? 180 : 120;
  return (
    <section className="motion-plot">
      <header>
        <b>肩角趋势</b>
        <small>最近 8 秒</small>
        <span>左肩</span>
        <span>右肩</span>
      </header>
      <svg viewBox="0 0 330 104" role="img" aria-label="左右肩投影角度变化">
        {[0, max / 2, max].map((v) => (
          <g key={v}>
            <text x="1" y={97 - (v * 84) / max}>
              {v}°
            </text>
            <path d={'M34 ' + (94 - (v * 84) / max) + ' H328'} stroke="#b6e1da35" strokeDasharray="3 4" />
          </g>
        ))}
        {sides.map((color, i) => {
          let move = true;
          const y = (a: number) => 94 - (a * 84) / max;
          const d = samples
            .map(({ t, v }) => {
              const value = v[i];
              if (value === null) {
                move = true;
                return '';
              }
              const cmd = move ? 'M' : 'L';
              move = false;
              return cmd + (328 - ((now - t) * 294) / 8000).toFixed(1) + ' ' + y(value).toFixed(1);
            })
            .join(' ');
          const last = samples.at(-1)?.v[i];
          return (
            <g key={color}>
              <path
                d={d}
                fill="none"
                stroke={color}
                strokeWidth={i ? 1.8 : 3.2}
                strokeDasharray={i ? '5 3' : undefined}
                strokeLinejoin="round"
              />
              {last != null && <circle cx={328} cy={y(last)} r={i ? 2 : 3.4} fill={color} />}
            </g>
          );
        })}
      </svg>
    </section>
  );
}
const degrees = (n?: number | null) => (n == null ? '—' : Math.round(n) + '°');
const seconds = (n?: number | null) => (n == null ? '—' : (n / 1000).toFixed(2) + ' s');
export function Analysis({
  visual,
  graph,
  mirror,
}: {
  visual?: LiveMetrics;
  graph: boolean;
  mirror: boolean;
}) {
  const signed = (a?: number | null) => degrees(a == null ? a : a * (mirror ? -1 : 1));
  return (
    <div className="motion-analysis">
      {graph && <Plot visual={visual} />}
      <details
        open={
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(min-width:900px) and (min-height:740px)').matches
        }
      >
        <summary>投影角度与节奏</summary>
        <dl>
          {[
            ['左肘', degrees(visual?.elbow[0])],
            ['右肘', degrees(visual?.elbow[1])],
            ['肩角差', degrees(visual?.difference)],
            ['肩线倾斜', signed(visual?.tilt)],
            ['躯干倾斜', signed(visual?.lean)],
            ['上抬', seconds(visual?.rise)],
            ['下放', seconds(visual?.lower)],
            ['上次周期', seconds(visual?.cycle)],
          ].map(([key, v]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <small>二维投影 · 正值表示肩线向右下倾或髋中心偏右。阶段用时包含暂存等待。</small>
      </details>
    </div>
  );
}
