// Posterior schematic over a training top. This is not a segmentation mask or an EMG reading.
export function BackView({ levels }: { levels: (number | null)[] }) {
  return <div className="pull-back-view">
    <svg className="pull-back" viewBox="0 0 144 132" role="img" aria-label="背阔肌位置示意">
      <path d="M60 7H84V22L116 33Q124 36 130 61L114 70L107 61L98 97L101 123H43L46 97L37 61L30 70L14 61Q20 36 28 33L60 22Z"
        fill="#344f58" stroke="#6e929a" strokeWidth="1.6"/>
      <path d="M60 22Q72 30 84 22M72 29V117M42 112Q72 123 102 112" stroke="#a7c9cb" opacity=".56" fill="none"/>
      {levels.map((level, i) => <g key={i} transform={i ? 'translate(144 0) scale(-1 1)' : undefined}>
        <path d="M59 23L32 36Q44 36 52 54L69 63V29Z" fill="#55747b"/>
        <path d="M37 48Q49 61 68 65L68 110Q44 93 43 72Z" stroke="#88e5cf" strokeWidth="1.3"
          fill="#52e7bf" fillOpacity={level == null ? .07 : .24 + .75 * level}/>
        <path d="M42 56L64 100M49 61L65 90M56 64L65 78" fill="none" stroke="#d5fff0" opacity=".48"/>
      </g>)}
    </svg>
    <small>背阔肌示意</small>
  </div>;
}
