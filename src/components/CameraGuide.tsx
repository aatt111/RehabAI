/** A framing guide, shown only while the camera is off. */
export default function CameraGuide() {
  return <svg className="camera-guide" viewBox="0 0 340 300" aria-hidden="true">
    <g fill="none" stroke="#9bd6c7" strokeWidth="1.6" strokeLinecap="round">
      <path opacity=".65" d="M24 69V46q0-7 7-7h24m230 0h24q7 0 7 7v23M24 226v23q0 7 7 7h24m230 0h24q7 0 7-7v-23"/>
      <path opacity=".2" strokeDasharray="4 6" d="M24 118h292M170 12v269M24 234h292"/>
    </g>
    <g>
      <path d="M143 60c0-19 10-30 27-30s27 11 27 30c0 15-6 24-13 30v8l30 10q11 4 15 20l10 44 7 47q2 13-8 15-9 1-12-11l-11-45-9-29-3 46 6 65h-78l6-65-3-46-9 29-11 45q-3 12-12 11-10-2-8-15l7-47 10-44q4-16 15-20l30-10v-8c-7-6-13-15-13-30Z"
        fill="#a6ceca" fillOpacity=".14" stroke="#a6ceca" strokeOpacity=".45" strokeWidth="1.5"/>
      <g strokeLinejoin="round" strokeLinecap="round" fill="none">
        <path d="M124 118h92M124 118l20 114h52l20-114" stroke="#95bdb7" strokeWidth="3"/>
        <path d="M124 118l-11 55-10 51M216 118l11 55 10 51" stroke="#78f1c7" strokeWidth="5"/>
        <path d="M86 212q-41-32-42-83M254 212q41-32 42-83" stroke="#78f1c7" strokeWidth="2.5" strokeDasharray="5 6"/>
        <path d="M34 139l10-12 10 11M286 138l10-11 10 12" stroke="#78f1c7" strokeWidth="3"/>
      </g>
      {[[103,224],[113,173],[124,118],[144,232],[196,232],[216,118],[227,173],[237,224]].map(([x,y]) =>
        <circle key={x} cx={x} cy={y} r="5" fill={y === 232 ? '#b6d6d2' : '#78f1c7'} stroke="#1c423e" strokeWidth="2" />)}
    </g>
  </svg>;
}
