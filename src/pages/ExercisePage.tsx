import { Link } from 'react-router-dom';
import { exercises } from '../config';

export default function ExercisePage() {
  return <><h1>练习选择</h1><p>示例练习尚未审核，不作为正式康复指导。</p>
    {exercises.map(exercise => <section className="card" key={exercise.id}>
      <span className="badge">来源审核：{exercise.reviewStatus === 'pending' ? '待审核' : '已审核'}</span>
      <h2>{exercise.name}</h2><p>{exercise.description}</p><p>机位提示尚待专业审核与设备验证。</p>
      <Link className="button" to={`/session/${exercise.id}`}>查看练习框架</Link>
    </section>)}
  </>;
}
