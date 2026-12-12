#!/usr/bin/env bash
# Renders a soft, procedural "film" with ffmpeg (no third-party media needed).
#   scripts/render-look.sh <aurora|golden|neon|ocean|ember|bokeh> <out.mp4> [seconds]
set -euo pipefail
look="$1"; out="$2"; secs="${3:-15}"

# Shared finish: upscale the low-res render, soften, vignette, a touch of film grain.
FIN='scale=1280:720:flags=bicubic,gblur=sigma=1.5,vignette=PI/4.5,noise=alls=5:allf=t'
SRC='color=black:s=640x360:r=24'

# Plasma field v(X,Y,T) → palette blend s∈[0,1] between two colors.
duo() { # r1 g1 b1  r2 g2 b2  scale
  local v="st(0,sin(X/(41*$7)+T*0.5)+sin(Y/(29*$7)-T*0.4)+sin((X+Y)/(53*$7)+T*0.3)+sin(hypot(X-320,Y-180)/(27*$7)-T*0.6));st(1,0.5+0.5*sin(ld(0)*1.1))"
  echo "$SRC,geq=r='$v;clip($1+($4-$1)*ld(1),0,255)':g='$v;clip($2+($5-$2)*ld(1),0,255)':b='$v;clip($3+($6-$3)*ld(1),0,255)',$FIN"
}

case "$look" in
  neon)   filter="$(duo 40 8 90 255 60 150 1.2)" ;;
  ocean)  filter="$(duo 2 14 40 30 200 210 1.6)" ;;
  ember)  filter="$(duo 12 2 4 255 120 40 1.4)" ;;
  golden) filter="gradients=s=1280x720:r=24:speed=0.03:c0=0xff9a3d:c1=0xff4f7b:c2=0x6a2c91:c3=0x1b0c33:nb_colors=4,gblur=sigma=2,vignette=PI/4.5,noise=alls=5:allf=t" ;;
  aurora)
    a="st(0,sin(X/70+sin(Y/90+T*0.4)*2+T*0.3)*0.5+0.5);st(1,pow(ld(0),3)*clip(1.2-Y/300,0,1))"
    filter="$SRC,geq=r='$a;clip(4+90*ld(1)*(0.5+0.5*sin(X/200+T)),0,255)':g='$a;clip(10+230*ld(1),0,255)':b='$a;clip(25+170*ld(1),0,255)',$FIN" ;;
  bokeh)
    b=""
    for k in 0 1 2 3 4 5 6 7; do
      r=$((18 + (k * 7) % 25))
      b="$b+exp(-(pow(X-(320+260*sin(T*0.21+$k*2.1)),2)+pow(Y-(180+150*cos(T*0.17+$k*1.3)),2))/(2*$r*$r))"
    done
    b="st(0,0$b)"
    filter="$SRC,geq=r='$b;clip(6+250*ld(0)+10*Y/360,0,255)':g='$b;clip(10+170*ld(0),0,255)':b='$b;clip(28+70*ld(0)+20*(1-Y/360),0,255)',$FIN" ;;
  *) echo "unknown look: $look" >&2; exit 1 ;;
esac

ffmpeg -nostdin -loglevel error -y -f lavfi -i "$filter" -t "$secs" -pix_fmt yuv420p -c:v libx264 -preset veryfast -crf 20 -movflags +faststart "$out"
