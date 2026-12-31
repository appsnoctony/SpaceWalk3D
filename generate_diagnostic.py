"""Generate an original, synthetic textured multilayer test clip (requires ffmpeg + Pillow)."""
from PIL import Image, ImageDraw
import math, subprocess, random
from pathlib import Path
w,h=480,360
f=w/2/math.tan(math.radians(34))
rng=random.Random(55); patches=[]
for y in range(35,h-35,37):
    for x in range(35,w-35,37):
        z=4+rng.random()*4
        pattern=[240 if rng.random()>.5 else 15 for _ in range(81)]
        patches.append(((x-w/2)*z/f,(y-h/2)*z/f,z,pattern))
out=Path(__file__).resolve().parents[1]/'docs/pwa-assets/diagnostic.mp4'
cmd=['ffmpeg','-y','-v','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{w}x{h}','-r','10','-i','-','-c:v','libx264','-preset','fast','-crf','14','-pix_fmt','yuv420p','-movflags','+faststart',str(out)]
p=subprocess.Popen(cmd,stdin=subprocess.PIPE)
for i in range(50):
    im=Image.new('RGB',(w,h),(65,65,65));d=ImageDraw.Draw(im);move=i*.032
    for X,Y,z,pat in patches:
        x=round((X-move)/z*f+w/2);y=round(Y/z*f+h/2)
        for row in range(9):
            for col in range(9):
                v=pat[row*9+col];a=x-13+col*3;b=y-13+row*3
                d.rectangle((a,b,a+2,b+2),fill=(v,v,v))
    p.stdin.write(im.tobytes())
p.stdin.close()
if p.wait():raise SystemExit('FFmpeg failed')
print(out)
