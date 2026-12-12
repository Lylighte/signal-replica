// The project and audio clocks stay in seconds. Only preview sampling
// and stepping use this local preference. Export has its own frame rate.
const fpsField=$('preview-fps'), frameField=$('preview-frame');
const fpsKey='signal.preview-fps';
let previewFps=30, lastPreviewIndex=-1;
try {
  const saved=Number(localStorage.getItem(fpsKey));
  if(Number.isInteger(saved)&&saved>=1&&saved<=165)previewFps=saved;
} catch {}
fpsField.value=String(previewFps);
function lastFrameIndex(){
  return Math.max(0,Math.ceil(projectDuration()*previewFps-1e-7)-1);
}
function previewIndex(){
  return clamp(Math.floor(state.time*previewFps+1e-7),0,lastFrameIndex());
}
function syncFrameNumber(){
  lastPreviewIndex=previewIndex();
  if(document.activeElement!==frameField)frameField.value=String(lastPreviewIndex).padStart(4,'0');
}
function seekPreviewFrame(index){
  seek(clamp(index,0,lastFrameIndex())/previewFps);
}
fpsField.onchange=()=>{
  const n=fpsField.valueAsNumber;
  if(Number.isFinite(n))previewFps=clamp(Math.round(n),1,165);
  fpsField.value=String(previewFps);
  try {localStorage.setItem(fpsKey,String(previewFps));} catch {}
  draw();
};
frameField.onfocus=()=>{if(state.playing)pause();frameField.select();};
frameField.onchange=()=>{
  const value=frameField.value.trim();
  if(/^\d+$/.test(value))seekPreviewFrame(Number(value));
  frameField.value=String(previewIndex()).padStart(4,'0');
};
for(const field of [frameField,fpsField]){
  field.onkeydown=e=>{
    if(e.key==='Enter'){e.preventDefault();field.blur();}
    if(e.key==='Escape'){
      field.value=field===fpsField?String(previewFps):String(previewIndex()).padStart(4,'0');
      field.blur();
    }
  };
}
$('timeline').addEventListener('keydown',e=>{
  if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
  e.preventDefault();
  seekPreviewFrame(previewIndex()+(e.key==='ArrowRight'?1:-1));
});
