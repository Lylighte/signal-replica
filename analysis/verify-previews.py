"""Run from the project root after node analysis/preview.cjs AT EZ HD IN."""
import json, subprocess
from pathlib import Path
import cv2 as cv
import imageio_ffmpeg
import numpy as np

folder = Path('previews')
report = {}
for id in ['AT', 'EZ', 'HD', 'IN']:
    name = folder / (id+'-replica.mp4')
    source = cv.VideoCapture(id+'.mp4')
    render = cv.VideoCapture(str(name))
    assert source.isOpened() and render.isOpened(), name
    assert source.get(cv.CAP_PROP_FRAME_COUNT)==render.get(cv.CAP_PROP_FRAME_COUNT)==522
    assert source.get(cv.CAP_PROP_FPS)==render.get(cv.CAP_PROP_FPS)==30
    assert render.get(cv.CAP_PROP_FRAME_WIDTH)==960 and render.get(cv.CAP_PROP_FRAME_HEIGHT)==720
    frames = []
    errors = []
    if id=='AT':
        bar = np.full((50,1920,3),(15,18,16), np.uint8)
        for j,title in enumerate(['AT   /   ORIGINAL','AT   /   CANVAS']):
            cv.putText(bar,title,(24+960*j,32),cv.FONT_HERSHEY_DUPLEX,.65,(156,232,203),1,cv.LINE_AA)
        writer = subprocess.Popen([imageio_ffmpeg.get_ffmpeg_exe(), '-hide_banner','-loglevel','error','-y',
            '-f','rawvideo','-s','1920x770','-pix_fmt','bgr24','-r','30','-i','pipe:0','-i',str(name),
            '-map','0:v','-map','1:a','-c:v','libx264','-pix_fmt','yuv420p','-threads','4','-crf','16','-preset','veryfast',
            '-c:a','copy','-t','17.4','-movflags','+faststart',str(folder/'AT-comparison.mp4')],stdin=subprocess.PIPE)
    for f in range(522):
        ok,a = source.read()
        ok2,b = render.read()
        assert ok and ok2 and a.shape==b.shape==(720,960,3)
        if f>=457:assert b.max()<8
        if id=='AT':
            frame = np.vstack([bar,np.hstack([a,b])])
            cv.putText(frame,'F %03d'%f,(1812,32),cv.FONT_HERSHEY_DUPLEX,.65,(189,198,184),1,cv.LINE_AA)
            writer.stdin.write(frame.tobytes())
            if f in (32,82,120,164,240,310,390,430):
                frames.append(cv.resize(frame,(960,385),interpolation=cv.INTER_AREA))
        errors.append(np.mean(cv.absdiff(cv.cvtColor(a,cv.COLOR_BGR2GRAY),cv.cvtColor(b,cv.COLOR_BGR2GRAY))))
    source.release()
    render.release()
    if id=='AT':
        writer.stdin.close()
        assert writer.wait()==0
        cv.imwrite(str(folder/'AT-comparison.jpg'), np.vstack(frames),[cv.IMWRITE_JPEG_QUALITY,95])
    # Decode the muxed audio, asserting the duration and actual audio energy.
    raw = subprocess.check_output([imageio_ffmpeg.get_ffmpeg_exe(),'-v','error','-i',str(name),'-map','0:a:0','-ac','1','-ar','8000','-f','s16le','-'])
    assert 17.3<len(raw)/16000<17.5 and np.max(np.frombuffer(raw,dtype='<i2'))>200
    report[id]={'frames':522,'fps':30,'audio_seconds':round(len(raw)/16000,3),'grayscale_MAE_0_to_255':{
      str(i)+'-'+str(j-1):round(float(np.mean(errors[i:j])),2) for i,j in [(0,74),(74,95),(95,162),(162,171),(171,260),(260,350),(350,417),(417,457),(0,457)]}}
    print(id,report[id])
Path('analysis/preview-checks.json').write_text(json.dumps(report,indent=2))
