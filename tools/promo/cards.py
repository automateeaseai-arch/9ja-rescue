# Caption strips (transparent 720x1280) and the end card
from PIL import Image, ImageDraw, ImageFont
F='/usr/share/fonts/opentype/inter/'; f=lambda n,s: ImageFont.truetype(F+n,s)
B='InterDisplay-Black.otf'; R='Inter-Bold.otf'
def cap(name, lines, y=150, size=58):
    im=Image.new('RGBA',(720,1280),(0,0,0,0)); d=ImageDraw.Draw(im)
    for ln in lines:
        gold=ln.startswith('*'); t=ln.lstrip('*'); s=size
        while d.textlength(t,font=f(B,s))>640: s-=2
        ft=f(B,s); w=d.textlength(t,font=ft); d.text(((720-w)/2,y),t,font=ft,fill='#ffd24a' if gold else 'white',stroke_width=6,stroke_fill=(10,22,14,255)); y+=int(s*1.22)
    im.save(name+'.png')
cap('a1',['This 3D game is','*set in Nigeria']); cap('a2',['The guards shout','*in Pidgin']); cap('a3',['Your mission?','*Bring them home']); cap('a4',['It plays in your','*phone browser'])
cap('b1',['POV: you jump into','*a Nigerian savanna']); cap('b2',['Fly your glider','*over the river']); cap('b3',['Then ride in','*by motorbike']); cap('b4',['Mama Bisi','*is waiting for you'])
cap('c1',['“Oya, stop there!”','*Me:']); cap('c2',['3 guards. 1 of you.','*Oya now!']); cap('c3',['Tunde the corper','*is going home'])
im=Image.new('RGB',(720,1280),'#0d2418'); bg=Image.open('/home/user/9ja-rescue/public/ui/share-card.jpg'); d=ImageDraw.Draw(im)
for y in range(1280):
    k=y/1280; d.line([(0,y),(720,y)],fill=(int(16+20*k),int(52-18*k),int(34-14*k)))
lg=Image.open('/home/user/9ja-rescue/public/ui/logo.webp').convert('RGBA'); w=600; lg=lg.resize((w,int(w*lg.height/lg.width))); im.paste(lg,(60,300),lg); y=300+lg.height+60
for t,s,c in [('Play free now',60,'white'),('9jarescue.app',84,'#ffd24a'),('In your phone browser. No app store.',34,'#d9e6dc')]:
    ft=f(B if s>40 else R,s); d.text(((720-d.textlength(t,font=ft))/2,y),t,font=ft,fill=c); y+=int(s*1.5)
im.save('end.png')
