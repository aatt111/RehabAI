// Synthetic fixture only. See docs/practice-review.md.
import { log } from 'node:console';
import assert from 'node:assert/strict';
const mean = a => a.reduce((x,y) => x+y,0)/a.length;
const low = (old, value, alpha) => old + alpha*(value-old);
for (const fps of [10,20,30]) {
  const dt = 1/fps;
  const alpha = hz => 1/(1+1/(2*Math.PI*hz*dt));
  for (const method of ['raw','fixed55ms','adaptive','oneEuro']) {
    let last = 20, y = 20, velocity = 0, crossing;
    const idle = [], errors = [];
    for (let i=0; i<=4*fps; i++) {
      const t = i*dt;
      const ref = 20+70*Math.max(0,Math.min(1,t-2));
      const x = ref+2*Math.sin(2*Math.PI*3*t)+Math.sin(2*Math.PI*1.3*t);
      velocity = low(velocity,(x-last)/dt,alpha(1));
      const weight = {raw:1, fixed55ms:1-Math.exp(-dt/.055),
        adaptive:Math.abs(x-y)>5 ? .8 : .25, oneEuro:alpha(1+.04*Math.abs(velocity))}[method];
      y = low(y,x,weight);
      last = x;
      if (t>=.5 && t<2) idle.push(y);
      errors.push(Math.abs(y-ref));
      if (y>=55) crossing ??= t;
    }
    const sd = Math.sqrt(mean(idle.map(v => (v-mean(idle))**2)));
    assert.ok(Number.isFinite(sd) && crossing !== undefined);
    log(fps,method,sd.toFixed(3),mean(errors).toFixed(3),Math.round((crossing-2.5)*1000));
  }
}
