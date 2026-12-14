"""Recipes for the fire and thunder in public/sounds/trail (the rest are recordings, see CREDITS.txt). Writes sounds/*.json in the current folder; then, per file:
plinkfx level X.json --target -20 (loops), -17 (fire-land), -13 (storm-land), and plinkfx render X.json --rate 24000 -o X.wav"""
import json,random,os
os.makedirs('sounds',exist_ok=True)
H=dict(a=.02,h=3.48,d=0)
def save(n,o): json.dump(o,open(f'sounds/{n}.json','w'),indent=1)
r=random.Random(7)
# FIRE: low roar + a breathing mid band + irregular crackle and a few woody pops
L=[dict(wave='brown',lp=420,drive=.8,gain=.9,**H),dict(wave='pink',bp=650,q=.8,gain=.55,**H),dict(wave='noise',hp=2500,lp=7000,gain=.05,**H)]
for at in (.1,.95,1.7,2.45): L.append(dict(wave='pink',bp=500,bpTo=950,q=1.1,at=at,a=.28,h=.05,d=.5,shape=1.5,gain=.75))
t=.05
while t<3.4 and len(L)<28:
    L.append(dict(wave='noise',bp=round(r.uniform(1700,6200)),q=1.6,at=round(t,3),a=.001,d=round(r.uniform(.005,.022),3),shape=-5,gain=round(r.uniform(.5,1.9),2)))
    t+=r.choice([.06,.1,.16,.22,.3])*r.uniform(.7,1.3)
for at in (.42,1.31,2.07,2.9): L.append(dict(wave='modal',freq=r.randint(380,620),modes=[1,2.32,4.25,6.63],at=at,a=.001,d=.05,shape=-6,gain=.8))
save('fire-loop',dict(loop=True,vary=0,layers=L))
save('fire-land',dict(verb=[.25,.12],layers=[dict(wave='pink',bp=350,bpTo=1500,q=.9,a=.05,h=.03,d=.42,shape=2,drive=1,gain=1.3),dict(wave='brown',lp=900,lpTo=200,a=.01,d=.45,shape=2,drive=1),dict(wave='noise',hp=3500,a=.04,d=.16,shape=3,gain=.18)]
 +[dict(wave='noise',bp=r.randint(2000,5500),q=1.6,at=.1+i*.055,a=.001,d=.014,shape=-5,gain=1.2) for i in range(6)]))
B=lambda **k:dict(wave='brown',**k)
def rolls(ts,g,lp): return [B(lp=lp,at=t,a=.015,d=.5,shape=-3,gain=round(g*(.82**i),2),drive=1) for i,t in enumerate(ts)]
# STORM LANDING: a loud crack, then a rolling rumble
crack=lambda g,hp=1200:[dict(wave='noise',hp=hp,lp=9000,a=.001,d=.07,shape=-5,drive=2,gain=g),dict(wave='noise',bp=1800,q=.7,at=.035,a=.001,d=.12,shape=-5,drive=2,gain=g*.8),dict(wave='pink',bp=900,q=.6,at=.08,a=.001,d=.22,shape=-4,drive=2,gain=g)]
body=lambda g:[B(lp=1500,lpTo=160,a=.003,h=.12,d=1.5,shape=-3,drive=2,gain=g),dict(wave='sine',freq=75,to=32,a=.004,d=.9,shape=-3,drive=1.5,gain=.8*g)]
save('storm-land',dict(verb=[.8,.28],layers=crack(1.1)+body(1.4)+rolls([.28,.5,.78,1.1],.8,500)))
