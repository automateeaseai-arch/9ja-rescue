# Joins shots, captions, end card and music into the three upright videos.
import subprocess,sys,os
V={ # (shot, first frame, last frame, caption)
 '1_set_in_nigeria':[('falls',4,82,'a1'),('fight',10,90,'a2'),('free',12,128,'a3'),('forest',5,50,'a4')],
 '2_glider_jump':[('jump',16,51,'b1'),('jump',60,108,None),('jump',108,195,'b2'),('bike',18,85,'b3'),('mama',12,122,'b4')],
 '3_oya_stop_there':[('fight',8,46,'c1'),('fight',46,165,'c2'),('run',8,50,None),('free',14,134,'c3')]}
for name,parts in V.items():
    if len(sys.argv)>1 and name[0] not in sys.argv[1]: continue
    a=['ffmpeg','-y','-v','error']; f=[]; n=0; tot=0; k=0
    for s,i,j,c in parts:
        a+=['-framerate','30','-start_number',str(i),'-i',f'{s}/%04d.jpg']; vi=k; k+=1; d=j-i; tot+=d
        base=f'[{vi}:v]trim=end_frame={d},setpts=PTS-STARTPTS,format=yuv420p'
        if c:
            a+=['-loop','1','-framerate','30','-t',str(d/30),'-i',c+'.png']; ci=k; k+=1
            f.append(base+f'[b{n}]'); f.append(f'[{ci}:v]fade=in:st=0:d=0.2:alpha=1[c{n}]'); f.append(f'[b{n}][c{n}]overlay=shortest=1,setsar=1[p{n}]')
        else: f.append(base+f',setsar=1[p{n}]')
        n+=1
    a+=['-loop','1','-framerate','30','-t','2.8','-i','end.png']; f.append(f'[{k}:v]fade=in:st=0:d=0.25,format=yuv420p,setsar=1[p{n}]'); k+=1; n+=1
    T=tot/30+2.8
    a+=['-ss','24.0','-t',f'{T:.2f}','-i','../music/track-n.wav']
    f.append(''.join(f'[p{x}]' for x in range(n))+f'concat=n={n}:v=1:a=0[v]'); f.append(f'[{k}:a]afade=out:st={T-1.2:.2f}:d=1.2[a]')
    subprocess.run(a+['-filter_complex',';'.join(f),'-map','[v]','-map','[a]','-c:v','libx264','-crf','19','-preset','medium','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-movflags','+faststart',f'9ja_{name}.mp4'],check=True)
    print(name,round(T,1),os.path.getsize(f'9ja_{name}.mp4')//1024,'KB')
