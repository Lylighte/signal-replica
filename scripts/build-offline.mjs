// Bundle the deployed entry point without rewriting any application modules.
import {build} from 'esbuild';
import {mkdir,readFile,writeFile,readdir,copyFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const src=path.join(root,'dist');
const out=path.join(root,'offline');
await mkdir(path.join(out,'assets'),{recursive:true});
const read=name=>readFile(path.join(src,name),'utf8');
const templates={};
for(const file of await readdir(path.join(src,'community-templates'))){
  if(file.endsWith('.json'))templates[file]=JSON.parse(await read('community-templates/'+file));
}
const audio=await readFile(path.join(src,'assets','audio.wav'));
await build({
  entryPoints:[path.join(src,'studio.js')],outfile:path.join(out,'studio.js'),
  bundle:true,format:'iife',target:'es2022',charset:'utf8',
  define:{
    'import.meta.url':'document.baseURI',
    SIGNAL_TEMPLATES:JSON.stringify(templates),
    SIGNAL_AUDIO:JSON.stringify('data:audio/wav;base64,'+audio.toString('base64'))
  }
});
const html=await read('index.html');
const entry='<script type="module" src="studio.js"></script>';
if(!html.includes(entry))throw new Error('Cannot locate the Studio module entry.');
await writeFile(path.join(out,'index.html'),html.replace(entry,'<script src="studio.js"></script>'));
for(const file of ['styles.css','layout.css','assets/Saira-variable.ttf','assets/Saira-ExtraBold.ttf','assets/Saira-Light.ttf','assets/OFL.txt']){
  await copyFile(path.join(src,file),path.join(out,file));
}
await copyFile(path.join(root,'LICENSE'),path.join(out,'LICENSE'));
await copyFile(path.join(src,'vendor','MPL-2.0.txt'),path.join(out,'MPL-2.0.txt'));
console.log('Offline Studio ready in offline/index.html');
