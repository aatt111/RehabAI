import { useId } from 'react';
import { pullPose } from './pullSequence';

export function PullFigure({ depth, joints = false }: { depth: number; joints?: boolean }) {
  const uid = useId();
  const { shoulder: s, elbow: e, wrist: w } = pullPose(depth);
  return <svg className="pull-figure" viewBox="0 0 480 420" fill="none" stroke="none" aria-hidden="true">
    <defs>
      <linearGradient id={uid} x2="0.9" y2="1">
        <stop stopColor="#53d7bd" /><stop offset="1" stopColor="#147775" />
      </linearGradient>
      <linearGradient id={uid + 'rail'}>
        <stop stopColor="#406065"/><stop offset=".5" stopColor="#92adad"/><stop offset="1" stopColor="#284348"/>
      </linearGradient>
    </defs>
    <g strokeLinecap="round" strokeLinejoin="round">
      <path d="M50 411V45Q50 19 76 19H404Q430 19 430 45V411" stroke="#47666c" strokeWidth="16" />
      <path d="M48 411V45Q48 16 76 16H404Q428 16 428 45V411" stroke="#68878a" strokeWidth="3" />
      <path d="M60 251H420M61 330H420" stroke="#587177" strokeWidth="8" opacity=".35" />
      <path d="M240 365V426" stroke={'url(#' + uid + 'rail)'} strokeWidth="30"/>
      <rect x="153" y="352" width="174" height="24" rx="11" fill="#071b20" stroke="#547477" strokeWidth="2"/>
      <path d="M211 335L175 365L172 429M269 335L305 365L308 429" stroke="#10272e" strokeWidth="54"/>
      <path d="M211 335L175 365L172 429M269 335L305 365L308 429" stroke="#375158" strokeWidth="49"/>
      <path d="M194 313L286 313L297 350Q240 369 183 350Z" fill="#263e48"/>
      <path d="M240 159V201" stroke="#b77755" strokeWidth="30"/>
      <path d="M187 196Q199 191 222 185Q240 205 258 185L293 196L281 272L287 325Q242 337 193 325L199 272Z" fill={'url(#' + uid + ')'} />
      <path d="M218 188Q240 212 262 188M198 258L213 280L208 327M282 258L267 280L272 327" stroke="#095857" strokeWidth="5"/>
      <path d="M224 258Q247 265 266 253M217 299L247 304" stroke="#87ddc6" opacity=".42" strokeWidth="3"/>
      <ellipse cx="240" cy="148" rx="26" ry="34" fill="#dba07b"/>
      <path d="M214 147C201 117 227 105 249 111Q275 115 266 148L258 130Q241 135 222 129Z" fill="#12282d"/>
      <path d="M225 146h4m22 0h4M234 166Q240 168 246 166" stroke="#704739" strokeWidth="3"/>
      {[1, -1].map(sign => <g key={sign} transform={sign === -1 ? 'translate(480 0) scale(-1 1)' : undefined}>
        <path d={`M${s.x} ${s.y}L${e.x} ${e.y}`} stroke="#ce916b" strokeWidth="29"/>
        <path d={`M${s.x} ${s.y}L${s.x + .43*(e.x-s.x)} ${s.y + .43*(e.y-s.y)}`} stroke="#209a8b" strokeWidth="36"/>
        <path d={`M${e.x} ${e.y}L${w.x} ${w.y}`} stroke="#e2a781" strokeWidth="23"/>
        <path d={`M${e.x} ${e.y}L${w.x} ${w.y}`} stroke="#f5c099" strokeWidth="8" opacity=".38"/>
        <path d={`M${w.x} ${w.y}L${w.x + .17*(e.x-w.x)} ${w.y + .17*(e.y-w.y)}`} stroke="#193739" strokeWidth="24"/>
      </g>)}
      <rect x="143" y="324" width="194" height="30" rx="15" fill="#10272e" stroke="#638183" strokeWidth="2"/>
      <path d="M157 331H321" stroke="#34505a" strokeWidth="5"/>
      <circle cx="240" cy="19" r="15" fill="#193438" stroke="#85a9a9" strokeWidth="4"/>
      <path d={`M240 19V${w.y-15}`} stroke="#a6bdc0" strokeWidth="3"/>
      <g transform={`translate(240 ${w.y})`}>
        <path d="M-16 0L0-18L16 0" stroke="#acc0c1" strokeWidth="5"/>
        <path d="M-145 13L-115 0H115L145 13" stroke="#bacdcd" strokeWidth="10"/>
        <path d="M-145 13L-115 0H-85M85 0H115L145 13" stroke="#101f28" strokeWidth="14"/>
        {[-104,104].map(x => <rect key={x} x={x-13} y="-11" width="26" height="22" rx="8" fill="#ebb28b"/>)}
      </g>
      {joints && [1,-1].map(sign => <g key={sign} transform={sign === -1 ? 'translate(480 0) scale(-1 1)' : undefined}
        stroke={sign === 1 ? '#96ffe5' : '#ffc18e'} strokeWidth="3">
        <path d={`M240 202H287L${e.x} ${e.y}L${w.x} ${w.y}`} />
        {[s,e,w].map((p,i) => <circle key={i} cx={p.x} cy={p.y} r="5" fill="#123439"/>)}
      </g>)}
    </g>
  </svg>;
}
