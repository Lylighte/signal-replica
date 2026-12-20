// Run in the project root with @napi-rs/canvas installed.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const render = require('./geometry/check-core.cjs');
const sample = (f,id,config) => Buffer.from(render(f,id,config).data());
const checks=[];
function check(name,ok) {assert.ok(ok,name);checks.push(name);}
const origin=sample(120,'AT');
check('Custom left label',!origin.equals(sample(120,'AT',{leftText:'重新开始'})));
check('Independent custom digit',!origin.equals(sample(120,'AT',{mainText:'82'})));
check('Flash control',sample(74,'EZ')[0]>sample(74,'EZ',{flash:0})[0]+80);
check('Glitch control',!sample(164,'AT').equals(sample(164,'AT',{glitch:0})));
check('Exposure control',!sample(290,'IN').equals(sample(290,'IN',{trail:0})));
check('Custom sequence',!sample(240,'HD').equals(sample(240,'HD',{rollText:'你好, SIGNAL'})));
check('Black ending',!sample(457,'EZ').some((v,i)=>i%4!==3&&v>0));
for(let n=1;n<=8;n++){
 const xs=require('../dist/selection.js').positions(n);
 assert.equal(xs.length,n);assert(xs.every((x,i)=>x>=120 && x<=840 && (!i||x>xs[i-1])));
}
for(const id of ['AT','EZ','HD','IN']){
 const a=sample(79,id);
 sample(79,id,{mainText:'42',glow:20});
 sample(78,id);
 check(id+' repeatable tear on seek',a.equals(sample(79,id)));
}
check('Restored after seeks and edits',origin.equals(sample(120,'AT')));
const result={checks,passed:true};
if(require.main===module)fs.writeFileSync('analysis/offline-results.json',JSON.stringify(result,null,2));
console.log(result);
