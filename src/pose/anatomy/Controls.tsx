import { profiles, defaultStyle } from './muscleDynamics';
import { useRef } from 'react';
import { defaultRegions, modes, preset, sides, type Settings, type LiveMetrics } from './geometry';
import './studio.css';
const icons = [
  'M4 5h16v14H4ZM9 9l7 3-7 3Z',
  'M4 17l4-9 8 2 4 7M8 8v10h8v-8',
  'M3 17c5-1 2-8 6-10l3 3 3-3c4 2 1 9 6 10M7 16l3-4m7 4-3-4',
  'M12 4v16M4 8q4-4 8 0 4-4 8 0M4 12q4-4 8 0 4-4 8 0M5 16q3-3 7 0 4-3 7 0',
  'M2 13h5l3-8 4 14 3-9 2 3h3',
];
const toggles = {
  bones: '运动关键点骨架',
  muscles: '肌肉组织',
  deep: '解剖骨骼',
  angles: '关节角度',
  trail: '手腕轨迹',
  graph: '实时曲线',
};
const regional = {
  cap: '肩部肌群',
  upper: '上臂肌群',
  lower: '前臂肌群',
  chest: '胸部肌群',
  girdle: '肩带及深层肌群',
};
const fields = {
  shoulder: '肩部强度',
  arm: '手臂强度',
  torso: '胸廓强度',
  softness: '边缘柔化',
  bulge: '肌腹隆起',
  fibers: '纤维清晰度',
  color: '颜色强调',
  relief: '立体光影',
} as const;
const keys = Object.keys(fields) as Array<keyof typeof fields>;
export function Layers({ settings, set, pulling = false }: { pulling?: boolean; settings: Settings; set: (s: Settings) => void }) {
  const { style } = settings;
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <div className="anatomy-tools" aria-label="视觉模式">
      {modes.map((name, i) => {
        const standard = preset(i);
        const matched = Object.keys(toggles).every(
          (k) => settings[k as keyof Settings] === standard[k as keyof Settings],
        );
        return (
          <button
            key={name}
            aria-pressed={matched}
            onClick={() =>
              set({
                ...preset(i, settings.opacity),
                style: settings.style,
                regions: settings.regions,
                adapt: settings.adapt,
              })
            }
          >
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
        <h3 className="profile-title">肌肉预设</h3>{' '}
        <div className="muscle-styles" aria-label="肌肉预设">
          {Object.entries(profiles).filter(([name]) => name !== (pulling ? '侧平举重点' : '下拉重点')).map(([name, values]) => (
            <button
              key={name}
              aria-pressed={style.dynamic && keys.every((key) => style[key] === values[key])}
              onClick={() =>
                set({
                  ...settings,
                  muscles: true,
                  regions: defaultRegions,
                  style: { ...values, dynamic: true },
                })
              }
            >
              {name}
            </button>
          ))}
        </div>
        <div className="visual-switches">
          {' '}
          {(Object.keys(toggles) as Array<keyof typeof toggles>).map((k) => (
            <label key={k}>
              {toggles[k]}
              <input
                type="checkbox"
                checked={settings[k]}
                onChange={(e) => {
                  const next = { ...settings, [k]: e.target.checked };
                  set(next);
                }}
              />
            </label>
          ))}
        </div>{' '}
        <details className="muscle-regions">
          <summary>显示区域</summary>
          {(Object.keys(regional) as Array<keyof typeof regional>).map((key) => (
            <label key={key}>
              {regional[key]}
              <input
                type="checkbox"
                checked={settings.regions[key]}
                onChange={(e) =>
                  set({
                    ...settings,
                    muscles: e.target.checked || settings.muscles,
                    regions: { ...settings.regions, [key]: e.target.checked },
                  })
                }
              />
            </label>
          ))}
          <p>区域仅控制肌肉。肩胛与深层结构为正面投影示意。</p>
        </details>
        <details className="muscle-options">
          <summary>肌肉显示设置</summary>
          <label>
            根据衣物明暗调整肩部
            <input
              type="checkbox"
              checked={settings.adapt}
              onChange={(e) => set({ ...settings, adapt: e.target.checked })}
            />
          </label>
          <label>
            动态肌肉形变
            <input
              type="checkbox"
              checked={style.dynamic}
              onChange={(e) => set({ ...settings, style: { ...style, dynamic: e.target.checked } })}
            />
          </label>
          <label>
            解剖层不透明度
            <input
              aria-label="解剖层不透明度"
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={settings.opacity}
              onChange={(e) => set({ ...settings, opacity: e.target.valueAsNumber })}
            />
          </label>
          {keys.map((key) => (
            <label key={key}>
              {fields[key]}
              <input
                type="range"
                aria-label={fields[key]}
                min={0}
                max={1}
                step={0.01}
                value={style[key]}
                disabled={!style.dynamic && key === 'bulge'}
                onChange={(e) => set({ ...settings, style: { ...style, [key]: e.target.valueAsNumber } })}
              />
            </label>
          ))}
          <button
            className="muscle-reset"
            onClick={() =>
              set({
                ...settings,
                muscles: true,
                style: pulling ? { ...profiles.下拉重点, dynamic: true } : defaultStyle,
                regions: defaultRegions,
                adapt: true,
                opacity: preset(2).opacity,
              })
            }
          >
            恢复默认设置
          </button>
        </details>
        <p>肌肉形态与颜色根据动作姿态模拟，仅供运动教学参考。</p>
      </dialog>
    </div>
  );
}

type CountingZones = { target: number; descent: number; ready: number };

function Plot({ visual, countingZones, pulling }: { pulling: boolean; visual?: LiveMetrics; countingZones?: CountingZones }) {
  const samples = visual?.series ?? [],
    now = samples.at(-1)?.t ?? 0;
  const max = samples.some((s) => s.v.some((a) => a !== null && a > 120)) ? 180 : 120;
  const y = (angle: number) => 94 - (angle * 84) / max;
  return (
    <section className="motion-plot">
      <header>
        <b>{pulling ? '屈肘趋势' : '肩角趋势'}</b>
        <small>最近 8 秒</small>
        <span>{pulling ? '左肘' : '左肩'}</span>
        <span>{pulling ? '右肘' : '右肩'}</span>
      </header>
      <svg viewBox="0 0 330 104" role="img" aria-label={pulling ? '左右肘屈角变化' : '左右肩投影角度变化'}>
        {countingZones && <>
          <desc>{pulling
            ? `肘屈角至少 ${countingZones.target} 度且双腕和双肘下移到位后进入下拉区。双腕回升并且肘屈角减小，或降至 ${countingZones.descent} 度，进入还原。双臂回到 ${countingZones.ready} 度以内并回到上方起点计次。`
            : `计次目标区从 ${countingZones.target} 度开始，降到 ${countingZones.descent} 度进入放下阶段，双臂回到 ${countingZones.ready} 度以内完成计次。`}</desc>
          <rect className="motion-count-zone" x="34" y={y(max)} width="294" height={y(countingZones.target) - y(max)} />
          <rect className="motion-ready-zone" x="34" y={y(countingZones.ready)} width="294" height={y(0) - y(countingZones.ready)} />
        </>}
        {[0, max / 2, max].map((v) => (
          <g key={v}>
            <text x="1" y={y(v) + 3}>
              {v}°
            </text>
            <path d={'M34 ' + y(v) + ' H328'} stroke="#b6e1da35" strokeDasharray="3 4" />
          </g>
        ))}
        {countingZones && (['target', 'descent', 'ready'] as const).map(line =>
          <line key={line} className={`motion-zone-line motion-${line}-line`}
            x1="34" x2="328" y1={y(countingZones[line])} y2={y(countingZones[line])} />)}
        {sides.map((color, i) => {
          let move = true;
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
      {countingZones && <ul className="motion-zone-key" aria-label="计次角度参考">
        <li className="motion-target-key">计次目标 ≥ {countingZones.target}°</li>
        <li className="motion-descent-key">{pulling ? '还原参考' : '进入放下'} ≤ {countingZones.descent}°</li>
        <li className="motion-ready-key">回到起点 ≤ {Number(countingZones.ready.toFixed(1))}°</li>
      </ul>}
    </section>
  );
}
const degrees = (n?: number | null) => (n == null ? '—' : Math.round(n) + '°');
const seconds = (n?: number | null) => (n == null ? '—' : (n / 1000).toFixed(2) + ' s');
export function Analysis({
  visual,
  graph,
  mirror,
  countingZones,
  pulling = false,
}: {
  pulling?: boolean;
  visual?: LiveMetrics;
  graph: boolean;
  mirror: boolean;
  countingZones?: CountingZones;
}) {
  const signed = (a?: number | null) => degrees(a == null ? a : a * (mirror ? -1 : 1));
  return (
    <div className="motion-analysis">
      {graph && <Plot pulling={pulling} visual={visual} countingZones={countingZones} />}
      <details
        open={
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(min-width:900px) and (min-height:740px)').matches
        }
      >
        <summary>投影角度与节奏</summary>
        <dl>
          {[
            [pulling ? '左肘内角' : '左肘', degrees(visual?.elbow[0])],
            [pulling ? '右肘内角' : '右肘', degrees(visual?.elbow[1])],
            [pulling ? '屈肘角差' : '肩角差', degrees(visual?.difference)],
            ['肩线倾斜', signed(visual?.tilt)],
            ['躯干倾斜', signed(visual?.lean)],
            [pulling ? '下拉' : '上抬', seconds(visual?.rise)],
            [pulling ? '还原' : '下放', seconds(visual?.lower)],
            ['上次周期', seconds(visual?.cycle)],
          ].map(([key, v]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {pulling && <small>肘屈角 = 180° − 肘内角。计次还需双腕下降和双肘下移。双腕回升且肘屈角减小时，可能提前识别还原阶段。</small>}
        <small>二维投影 · 正值表示肩线向右下倾或髋中心偏右。阶段用时包含暂存等待。</small>
      </details>
    </div>
  );
}
