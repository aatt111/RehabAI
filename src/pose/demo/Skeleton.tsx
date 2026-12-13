import tracks from './tracks.json';

// Blender projections in the original 1080 × 1350 viewport. Point order is
// 11, 12, 13, 14, 15, 16, 23, 24. These are never live PoseFrames.
const links = [[0, 2], [2, 4], [1, 3], [3, 5], [0, 1], [0, 6], [1, 7], [6, 7]];

function Armature({ points, offset }: { points: number[][]; offset: number }) {
  return <g transform={`translate(${offset} 0)`}>
    {links.map(([a, b]) => <line key={a + '-' + b}
      x1={points[a][0]} y1={points[a][1]} x2={points[b][0]} y2={points[b][1]}
      stroke="#62e3c2" strokeWidth="7" strokeLinecap="round" />)}
    {points.map(([x, y], i) =>
      <circle key={i} cx={x} cy={y} r="11" fill={i % 2 ? '#ffb87d' : '#5be6c0'} />)}
  </g>;
}

export default function Skeleton({ dual, index }: { dual: boolean; index: number }) {
  return <svg className="raise-skeleton" viewBox="0 0 2160 1350" aria-label="示范人物肩肘腕和髋部骨架" role="img">
    {dual ? <>
      <Armature points={tracks.oblique[index]} offset={0} />
      <Armature points={tracks.side[index]} offset={1080} />
    </> : <Armature points={tracks.front[index]} offset={540} />}
  </svg>;
}
