// Offline QA preview. Uses exactly the browser's frame functions, with a
// software Canvas implementation to allow deterministic full-length checks.
const {once}=require('node:events');
const {spawn,execFileSync}=require('node:child_process');
const fs=require('node:fs');
const render=require('./geometry/check-core.cjs');
const ffmpeg=process.env.FFMPEG||execFileSync('python',['-c','import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())'],{encoding:'utf8'}).trim();
async function writePreview(id) {
  if(!['AT','EZ','HD','IN'].includes(id))throw new Error('Unknown preset');
  const file='previews/'+id+'-replica.mp4';
  fs.mkdirSync('previews',{recursive:true});
  const encoder=spawn(ffmpeg,['-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgba','-s','960x720','-r','30','-i','pipe:0',
    '-i','dist/assets/audio.wav','-map','0:v','-map','1:a','-c:v','libx264','-preset','veryfast','-crf','15','-pix_fmt','yuv420p','-c:a','aac','-t','17.4','-movflags','+faststart',file],
    {stdio:['pipe','ignore','inherit'],windowsHide:true});
  const finish=once(encoder,'exit');
  for(let i=0;i<522;i++){
    const canvas=render(i,id);
    if(!encoder.stdin.write(canvas.data()))await once(encoder.stdin,'drain');
  }
  encoder.stdin.end();
  if((await finish)[0]!==0)throw new Error('Encoding failed');
  console.log(file);
}
(async()=>{for(const id of process.argv.slice(2))await writePreview(id);})().catch(e=>{console.error(e);process.exitCode=1;});
