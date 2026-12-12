import EZ from '../../assets/EZ.m4a';
import HD from '../../assets/HD.m4a';
import IN from '../../assets/IN.m4a';
import AT from '../../assets/AT.m4a';
const tracks=Object.fromEntries(Object.entries({EZ,HD,IN,AT}).map(([k,v])=>[k,v.replace('application/octet-stream','audio/mp4')]));
export function originalTrack(options,selectedId){
  const option=options.find(o=>o.id===selectedId)??options[0];
  const preset=window.SignalStudioMotion.sourceFor(option);
  return tracks[preset];
}
