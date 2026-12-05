W,H=1420,1040
def X(c): return 150+18*(c-1)
ROWY={'a':300,'b':318,'c':336,'d':354,'e':372,'f':410,'g':428,'h':446,'i':464,'j':482}
RP,RM=262,278
o=[];a=o.append
a(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="Arial, sans-serif">')
a(f'<rect width="{W}" height="{H}" fill="#f4f1ea"/>')
a('<text x="20" y="28" font-size="22" font-weight="bold">DrainGuard AI - FULL-SIZE breadboard - CURRENT STATE (matches your photos 1-3)</text>')
a('<text x="20" y="48" font-size="13" fill="#444">Your photo is this picture turned 90 degrees: photo row N = column N here (1 at left, 63 at right). Hole name = letter + number, e.g. j62. Top rails: red = 5V (+), blue = GND (-).</text>')
a('<text x="20" y="66" font-size="13" fill="#444">Holes a-e of one number are joined together, f-j of one number are joined together. Dashed-border box = Arduino pin. GREEN = already placed by you.</text>')
a('<rect x="110" y="240" width="1186" height="270" rx="8" fill="#fff" stroke="#999" stroke-width="2"/><rect x="110" y="384" width="1186" height="14" fill="#d9d9d9"/>')
a(f'<line x1="120" y1="{RP}" x2="1286" y2="{RP}" stroke="#d32f2f" stroke-width="3"/><line x1="120" y1="{RM}" x2="1286" y2="{RM}" stroke="#1976d2" stroke-width="3"/>')
a(f'<text x="118" y="{RP-4}" font-size="11" fill="#d32f2f" font-weight="bold">+ 5V rail</text><text x="118" y="{RM+14}" font-size="11" fill="#1976d2" font-weight="bold">- GND rail</text>')
for r,y in ROWY.items():
    a(f'<text x="133" y="{y+4}" font-size="11" fill="#555" font-weight="bold" text-anchor="middle">{r}</text>')
    for c in range(1,64): a(f'<circle cx="{X(c)}" cy="{y}" r="3" fill="#bbb"/>')
for c in range(1,64):
    b = c%5==0 or c==1
    a(f'<text x="{X(c)}" y="502" font-size="{9 if b else 7}" text-anchor="middle" fill="{"#222" if b else "#777"}" font-weight="{"bold" if b else "normal"}">{c}</text>')
# sensor body + pins (placed)
a(f'<rect x="89" y="380" width="320" height="142" rx="6" fill="#1976d2" opacity=".22" stroke="#0d3c7a" stroke-width="2"/><text x="249" y="470" font-size="13" fill="#0d3c7a" text-anchor="middle" font-weight="bold">HC-SR04 body (already placed)</text>')
for c,n in ((5,'GND'),(6,'ECHO'),(7,'TRIG'),(8,'VCC')):
    a(f'<circle cx="{X(c)}" cy="{ROWY["e"]}" r="5" fill="#2e7d32" stroke="#fff" stroke-width="1.5"/>')
    a(f'<text x="{X(c)}" y="{ROWY["e"]+22}" font-size="9" fill="#0d3c7a" text-anchor="middle" font-weight="bold">e{c}</text>')
# LCD (placed)
lcd=['VSS','VDD','V0','RS','RW','E','D0','D1','D2','D3','D4','D5','D6','D7','A','K']
a('<rect x="828" y="490" width="570" height="255" rx="6" fill="#2e7d32" opacity=".93" stroke="#1b5e20" stroke-width="2"/><rect x="880" y="565" width="470" height="150" fill="#9ccc65" stroke="#333"/>')
a('<text x="1115" y="640" font-size="16" text-anchor="middle" fill="#1b3a10">LCD1602 (already plugged in, row j)</text><text x="1115" y="662" font-size="12" text-anchor="middle" fill="#1b3a10">pin n sits in column 63-n  (pin 1 = j62 ... pin 16 = j47)</text>')
for n in range(1,17):
    c=63-n; x=X(c)
    a(f'<circle cx="{x}" cy="482" r="5" fill="#2e7d32" stroke="#fff" stroke-width="1.5"/>')
    a(f'<text x="{x}" y="522" font-size="9" fill="#fff" text-anchor="middle" font-weight="bold">{n}</text>')
    a(f'<text x="{x}" y="534" font-size="7" fill="#e8f5e9" text-anchor="middle">{lcd[n-1]}</text>')
    a(f'<text x="{x}" y="548" font-size="8" fill="#fff" text-anchor="middle" opacity=".8">j{c}</text>')
# wires
wires=[]  # (x, target_y, kind, color, label)
def vw(col,row,src,color):
    wires.append((X(col),ROWY[row],src,color))
RED,BLK='#d32f2f','#111'; BL='#1976d2'
# LCD
vw(62,'i','GND',BLK);vw(61,'i','5V',RED);vw(59,'i','D12',BL);vw(58,'i','GND',BLK);vw(57,'i','D11',BL)
vw(52,'i','D5',BL);vw(51,'i','D4',BL);vw(50,'i','D3',BL);vw(49,'i','D2',BL);vw(48,'i','5V',RED);vw(47,'i','GND',BLK)
# sensor
vw(5,'a','GND',BLK);vw(6,'a','D10','#00838f');vw(7,'a','D9','#7b1fa2');vw(8,'a','5V',RED)
# LEDs
for (rc,ac,kc,pin,col) in ((9,13,14,'D13','#d32f2f'),(15,19,20,'D6','#e0a800'),(21,25,26,'D7','#2e9e3a')):
    a(f'<rect x="{X(rc)}" y="{ROWY["a"]-5}" width="{X(ac)-X(rc)}" height="10" rx="3" fill="#e0c9a6" stroke="#6d4c41"/><text x="{(X(rc)+X(ac))/2}" y="{ROWY["a"]-9}" font-size="8" fill="#6d4c41" text-anchor="middle">220</text>')
    a(f'<circle cx="{(X(ac)+X(kc))/2}" cy="{ROWY["c"]}" r="11" fill="{col}" stroke="#333"/>')
    a(f'<text x="{X(ac)}" y="{ROWY["c"]+26}" font-size="8" text-anchor="middle" font-weight="bold">+ c{ac}</text><text x="{X(kc)}" y="{ROWY["c"]+26}" font-size="8" text-anchor="middle" font-weight="bold">- c{kc}</text>')
    vw(rc,'b',pin,col);vw(kc,'b','GND',BLK)
# buzzer
a(f'<circle cx="{(X(31)+X(34))/2}" cy="{ROWY["c"]}" r="14" fill="#444"/><text x="{X(31)}" y="{ROWY["c"]+26}" font-size="8" text-anchor="middle" font-weight="bold">+ c31</text><text x="{X(34)}" y="{ROWY["c"]+26}" font-size="8" text-anchor="middle" font-weight="bold">- c34</text>')
vw(31,'a','D8','#ef6c00');vw(34,'a','GND',BLK)
# pot: pin1 f27, pin2(wiper) j28, pin3 f29
a(f'<rect x="{X(27)-9}" y="{ROWY["f"]-9}" width="{X(29)-X(27)+18}" height="{ROWY["j"]-ROWY["f"]+18}" rx="5" fill="#1565c0" opacity=".35" stroke="#1565c0"/>')
for c,r,n in ((27,'f','1'),(28,'j','2'),(29,'f','3')):
    a(f'<circle cx="{X(c)}" cy="{ROWY[r]}" r="5" fill="#1565c0" stroke="#fff" stroke-width="1.5"/><text x="{X(c)}" y="{ROWY[r]-8 if r=="f" else ROWY[r]+16}" font-size="9" fill="#0d3c7a" text-anchor="middle" font-weight="bold">{n} {r}{c}</text>')
a(f'<text x="{X(28)}" y="{ROWY["h"]+4}" font-size="10" fill="#0d3c7a" text-anchor="middle" font-weight="bold">10K POT</text>')
vw(27,'g','5V',RED);vw(29,'g','GND',BLK)
a(f'<path d="M{X(28)},{ROWY["f"]} C{X(28)},388 {X(60)},388 {X(60)},{ROWY["f"]}" fill="none" stroke="#f9a825" stroke-width="2.6"/><text x="{X(28)+16}" y="{ROWY["h"]+22}" font-size="10" fill="#b57f00" text-anchor="start" font-weight="bold">wiper jumper f28 -> V0 f60</text>')
for x in (X(28),X(60)): a(f'<circle cx="{x}" cy="{ROWY["f"]}" r="4.5" fill="#fff" stroke="#f9a825" stroke-width="2"/>')
# Arduino
a('<rect x="110" y="66" width="1186" height="26" rx="4" fill="#0d47a1" opacity=".0"/>')
a('<text x="118" y="86" font-size="12" fill="#0d47a1" font-weight="bold" opacity="0">ARDUINO UNO</text>')
a('<rect x="85" y="96" width="30" height="20" rx="3" fill="#fff" stroke="#d32f2f" stroke-width="2"/><text x="100" y="110" font-size="10" text-anchor="middle" font-weight="bold">5V</text><line x1="100" y1="116" x2="100" y2="262" stroke="#d32f2f" stroke-width="2.5"/><line x1="100" y1="262" x2="124" y2="262" stroke="#d32f2f" stroke-width="2.5"/>')
a('<rect x="125" y="96" width="30" height="20" rx="3" fill="#fff" stroke="#111" stroke-width="2"/><text x="140" y="110" font-size="10" text-anchor="middle" font-weight="bold">GND</text><line x1="140" y1="116" x2="140" y2="278" stroke="#111" stroke-width="2.5"/>')
# boxes for signal pins (greedy levels)
sig=sorted([w for w in wires if w[2] not in('5V','GND')],key=lambda w:w[0])
lev=[96,120,144,168];last={}
for x,y,src,col in sig:
    for L in lev:
        if x-last.get(L,-999)>=36: break
    last[L]=x
    a(f'<line x1="{x}" y1="{L+20}" x2="{x}" y2="{y}" stroke="{col}" stroke-width="2.5" stroke-linecap="round"/><rect x="{x-15}" y="{L}" width="30" height="20" rx="3" fill="#fff" stroke="{col}" stroke-width="2"/><text x="{x}" y="{L+14}" font-size="10" text-anchor="middle" font-weight="bold">{src}</text>')
    a(f'<circle cx="{x}" cy="{y}" r="4.5" fill="#fff" stroke="{col}" stroke-width="2"/>')
for x,y,src,col in wires:
    if src in('5V','GND'):
        ry=RP if src=='5V' else RM
        a(f'<line x1="{x}" y1="{ry}" x2="{x}" y2="{y}" stroke="{col}" stroke-width="2.5" stroke-linecap="round"/><circle cx="{x}" cy="{ry}" r="4" fill="{col}"/><circle cx="{x}" cy="{y}" r="4.5" fill="#fff" stroke="{col}" stroke-width="2"/>')
# text
L=[('DONE (your photos)',1),
('LCD plugged in j47-j62: pin 1 VSS = j62 ... pin 16 K = j47',0),
('HC-SR04 in e5-e8: GND e5, ECHO e6, TRIG e7, VCC e8',0),
('3 LEDs placed (approx): red c13/c14, yellow c19/c20, green c25/c26',0),
('',0),('TO DO - plug-in order (hole : wire goes to)',1),
('1. Arduino 5V -> + rail, Arduino GND -> - rail',0),
('2. LCD power: i62 VSS->GND, i61 VDD->5V, i58 RW->GND, i48 A->5V, i47 K->GND',0),
('3. LCD signals: i59 RS->D12, i57 E->D11, i52 D4->D5, i51 D5->D4, i50 D6->D3, i49 D7->D2',0),
('   (j56-j53 = D0-D3: leave empty)',0),
('4. Pot: pin1 f27, pin2 (wiper) j28, pin3 f29. g27->5V, g29->GND, f28 -> jumper to f60 (LCD V0; f28 is joined to the wiper pin j28)',0),
('5. Sensor wires (row a): a5->GND, a6->D10, a7->D9, a8->5V',0),
('6. LEDs: 220 ohm in row a: red a9-a13, yellow a15-a19, green a21-a25',0),
('   Arduino wires in row b: b9->D13, b15->D6, b21->D7;  GND wires b14, b20, b26',0),
('   (long leg = +; drawn at c13/c19/c25 - flip if your long leg is on the other side)',0),
('7. Active buzzer: + c31, - c34.  Wires a31->D8, a34->GND rail',0)]
y=770
for t,b in L:
    if t=='': y+=8; continue
    a(f'<text x="20" y="{y}" font-size="{14 if b else 12}" font-weight="{"bold" if b else "normal"}">{t}</text>'); y+=17 if not b else 20
a('</svg>')
open('E:/GTA6/drainguard_big_breadboard.svg','w').write('\n'.join(o))
