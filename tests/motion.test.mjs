import test from 'node:test';
import {execFileSync} from 'node:child_process';

// Each script owns its own Canvas globals and font registry.
for(const name of ['check-settings','motion-study/check-motion','motion-study/check-digits',
  'motion-study/check-shutter','render-offline']){
  test('Calibrated motion / '+name,()=>{
    execFileSync(process.execPath,['analysis/'+name+'.cjs'],{stdio:'pipe'});
  });
}
