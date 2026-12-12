// Embed the complete upstream track for file:// playback and offline export.
import soundtrack from '../../dist/assets/audio.wav';
export function originalTrack(){
  return soundtrack.replace(/^data:[^;]+;/,'data:audio/wav;');
}
