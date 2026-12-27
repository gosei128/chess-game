local shared = require("Stage")
type Duel = shared.Duel
local pi, sin, cos = math.pi, math.sin, math.cos
local ramp, ease, out = shared.ramp, shared.ease, shared.out
local group, fade = shared.group, shared.fade
local poly, rect, oval, glow, ring = shared.poly, shared.rect, shared.oval, shared.glow, shared.ring
local spark, curve, image, init, advance = shared.spark, shared.curve, shared.image, shared.init, shared.advance
local function board(d:Duel,r:Renderer,t:number,bad:boolean)
    local ranks,tx,ty,fx,fy=shared.position(bad)
    local jump=ramp(t,.17,.51)
    local fly=ease(jump)
    local zoom=ease(ramp(t,.42,.82))*(1-out(ramp(t,2.16,2.62)))
    local u=60+zoom*226
    local angle=zoom*(if bad then -.12 else .095)
    local dx=(tx-3.5)*u
    local dy=(ty-3.5)*u
    local ox=480-(dx*cos(angle)-dy*sin(angle))+(tx-3.5)*60*(1-zoom)
    local oy=270-(dy*cos(angle)+dx*sin(angle))+(ty-3.5)*60*(1-zoom)
    rect(r,0xff0b1627,0,0,960,540)
    glow(r,0x60397893,480,260,568)
    for j=-10,10 do
        poly(r,0x063ca7bb,{480+j*105,0,530+j*105,0,270+j*105,540,220+j*105,540})
    end
    group(r,ox,oy,u,angle)
    rect(r,0xff523829,-4.08,-4.08,8.16,8.24)
    rect(r,0xffe0af70,-4.08,-4.08,8.16,8.16)
    for y=0,7 do
        for x=0,7 do
            local c=if (x+y)%2==0 then 0xfff8eccf else 0xff619685
            if x==fx and y==fy then c=0xfff1d176 end
            if x==tx and y==ty and jump>.8 then
                c=if t<2.3 then 0xfff8d271 elseif bad then 0xffeb827a else 0xff64e6bd
            end
            rect(r,c,x-4,y-4,1.002,1.002)
            local piece=string.sub(ranks[y+1],x+1,x+1)
            if piece~="." then
                local key=(if string.upper(piece)==piece then "w" else "b")..string.upper(piece)
                image(d,r,key,x-3.5,y-3.5,1.02)
            end
        end
    end
    local x=fx+(tx-fx)*fly-3.5
    local y=fy+(ty-fy)*fly-3.5
    local lift=sin(jump*pi)
    oval(r,0x293b2a26,x,y+.31,.29-lift*.09,.09)
    group(r,x,y-.62*lift,1+.12*lift,-.13*lift)
    image(d,r,"wN",0,0,1.05)
    r:restore()
    shared.badge(r,x,y,t,bad)
    r:restore()
end

-- The mane is drawn from independent flexible brush strokes. Wind travels
-- from root to tip with a phase offset between neighbouring locks.
local function ink(r:Renderer,t:number,bad:boolean,c:number)
    local night=0xff09141f
    local shade=if bad then 0xff45182b else 0xff0f414d
    local fog=if bad then 0xff974335 else 0xff237980
    local endBeat=ease(ramp(t,1.51,2.18))
    local enter=out(ramp(t,.71,1.24))
    rect(r,night,0,0,960,540)
    glow(r,fog,233,249,660)
    local moon=196+37*enter+4*t
    oval(r,c,253,263,moon,moon)
    oval(r,if bad then 0xffff9775 else 0xffe6fff4,251,254,moon-8,moon-8)
    for i=1,20 do
        local y=80+(i*71)%340
        local x=(i*141+t*(6+i%3*8))%500-128
        oval(r,0x1123313e,x,y,24+i*4,.8+i%4)
    end
    for j=1,3 do
        local col=if j==1 then fog elseif j==2 then shade else night
        for i=-2,10 do
            local x=i*138+j*31-t*13*j
            local y=269+j*56+55*sin(i*12.13+j*9)
            poly(r,col,{x-202,552,x-130,y+120,x-81,y+69,x-53,y+65,x,y,x+24,y+17,x+33,y+12,x+100,y+89,x+226,552})
        end
    end
    for j=1,6 do
        local x=436+j*58+31*t
        local y=79+32*sin(j*7)+6*j
        local w=8+sin(t*6+j)*7
        curve(r,0xc40a1626,{x-22,y-w,x-13,y-w,x-3,y-6,x,y,x+6,y-9,x+16,y-w-2,x+24,y-w-2,x+14,y-w+2,x+3,y-1,x,y+6,x-2,y-1,x-10,y-w+2,x-22,y-w})
    end
    -- Retreat into the frame, then rear or bow, around the base of the neck.
    local lean=if bad then -.185*endBeat else .071*endBeat
    group(r,321-52*(1-enter),508+(if bad then endBeat*47 else -endBeat*22),.98+.38*(1-enter)+.038*sin(t*4),lean)
    group(r,-306,-508,1)
    for j=1,16 do
        local phase=t*6.4-j*.67
        local y=98+j*14
        local x=252+j*4
        local tail=487+j*9+sin(phase)*41
        local fall=sin(phase-1)*46+endBeat*(if bad then 135 else -58)
        local dye=if j%5==0 then fog elseif j%3==0 then shade else night
        curve(r,dye,{x,y,x+135,y-87,tail-146,y+fall+76,tail,y-65+fall,tail-90,y+107+fall,x+85,y+31,x-18,y+137})
        curve(r,if j%3==0 then c else night,{x,y,x+133,y-43,tail-119,y+97+fall,tail+31,y-60+fall,tail-72,y+105+fall,x+111,y-8,x,y+30})
    end
    for j=1,7 do
        local y=80+j*24
        local w=43*sin(t*6-j*.73)
        curve(r,if j%2==0 then shade else c,{300,y,422,y-37,498,y+102+w,690-j*12,y+w,507,y+109+w,450,y-14,300,y+10})
    end
    -- Long muscular neck, crest and swept ear.
    curve(r,night,{216,120,313,9,404,107,421,248,439,368,361,394,519,577,394,594,210,601,83,554,110,433,234,400,207,273})
    curve(r,shade,{286,116,430,117,321,396,432,485,264,395,393,207,286,116})
    curve(r,fog,{342,159,398,254,314,358,413,431,341,411,354,223,342,159})
    curve(r,c,{137,509,188,390,295,422,319,276,314,410,192,447,137,509})
    curve(r,shade,{242,402,303,372,330,335,328,278,363,434,214,429,178,532,190,474,210,446,242,402})
    group(r,257,221,(1+.018*sin(t*6)),(if bad then -.36 else .19)*endBeat-.12*enter+.06)
    group(r,-257,-221,1)
    curve(r,night,{189,151,151,121,177,72,144,41,199,56,208,109,223,140})
    curve(r,night,{187,124,225,93,294,74,326,153,356,251,301,289,239,308,183,316,176,277,129,332,111,349,120,375,72,366,50,357,21,341,32,303,38,282,65,269,103,227,138,184,141,150,187,124})
    curve(r,night,{227,135,216,91,252,88,253,28,287,66,264,101,268,135})
    curve(r,fog,{241,117,239,91,256,80,256,48,270,78,252,111,241,117})
    curve(r,shade,{225,126,273,116,333,157,294,228,265,193,268,152,225,126})
    curve(r,fog,{249,137,280,135,297,166,302,197,290,170,276,153,249,137})
    curve(r,shade,{76,278,138,226,140,165,202,150,155,178,171,211,76,278})
    curve(r,c,{29,319,35,274,103,248,147,164,121,238,55,276,29,319})
    curve(r,c,{55,346,91,364,109,321,129,315,109,329,96,365,55,346})
    curve(r,shade,{199,264,243,289,288,236,273,211,324,251,242,319,199,264})
    curve(r,fog,{46,309,54,289,81,291,72,303,68,308,63,297,46,309})
    curve(r,c,{143,220,161,198,169,210,205,186,191,212,172,222,143,220})
    oval(r,0xfffcfee9,170,211,4,4)
    curve(r,night,{259,100,157,32,137,174,32,133,109,184,160,129,176,130,121,152,124,187,44,211,152,204,132,160,259,100})
    curve(r,shade,{220,103,157,85,131,157,47,140,108,173,164,110,220,103})
    curve(r,c,{221,107,169,99,157,155,108,160,141,146,185,89,221,107})
    local flash=sin(pi*ramp(t,1.09,1.57))
    fade(r,flash)
    glow(r,c,171,210,42)
    poly(r,0xfff8ffff,{-44,242,171,207,295,186,174,213})
    spark(r,0xffffffff,171,210,28)
    r:restore()
    r:restore()
    r:restore()
    r:restore()
    r:restore()
    for i=1,43 do
        local x=(i*229+t*147)%1050-80
        local y=39+(i*67+sin(t*4+i)*24)%470
        local s=(i%6)*.72+1.2
        group(r,x,y,1,t*2+i)
        oval(r,if i%3==0 then c else 0x99416271,0,0,s*1.9,s*.59)
        r:restore()
    end
end

local function pop(r:Renderer,t:number,bad:boolean,c:number)
    local ink=0xff321937
    local cream=0xfffff2d6
    local pink=if bad then 0xffed4756 else 0xff9861ff
    local fringe=if bad then 0xffffae75 else 0xffffb4ed
    local shadow=if bad then 0xffa12957 else 0xff623aa5
    local bg=if bad then 0xffff9375 else 0xff67e8df
    local charge=out(ramp(t,.7,1.14))
    local hit=ease(ramp(t,1.21,1.4))
    local after=sin(ramp(t,1.37,2.21)*pi)
    rect(r,shadow,0,0,960,540)
    group(r,248,300,1,t*.19)
    for i=1,24 do
        group(r,0,0,1,i*pi/12)
        poly(r,0x2cffffff,{0,0,1010,-74,1010,75})
        r:restore()
    end
    r:restore()
    for i=0,21 do
        for j=0,5 do
            local a=(i*28+12*t)%620-42
            oval(r,0x3affffed,a,j*26,9-j*1.4,9-j*1.4)
            oval(r,0x27ffffff,a+327,540-j*26,9-j*1.4,9-j*1.4)
        end
    end
    -- Alternating uneven points give the impact a comic-book silhouette.
    local pts:{number}={}
    for i=1,38 do
        local a=i*pi/19+t*.08
        local s=(if i%2==1 then 306 else 212)+sin(i*14)*24
        table.insert(pts,252+cos(a)*s)
        table.insert(pts,294+sin(a)*s)
    end
    poly(r,bg,pts)
    local wave=sin((t-1.15)*12)
    local bounce=math.exp(-3*math.max(t-1.13,0))*wave
    local y=306+330*(1-charge)+bounce*32+(if bad then 31*hit else -28*after)
    local sy=1-.07*bounce
    group(r,232,y,1+.05*bounce,if bad then -.15*hit else .11*wave,sy)
    -- Tail of mane and its trailing locks.
    for j=0,3 do
        local x=133+14*sin(t*9-j*.6)
        local v=-58+54*j
        oval(r,ink,x,v,65,57)
        oval(r,shadow,x,v,59,51)
        oval(r,pink,x-3,v-13,54,36)
    end
    curve(r,ink,{-70,382,-100,230,-65,94,-28,47,55,18,100,39,127,85,146,119,104,144,208,379})
    curve(r,cream,{-62,380,-91,218,-53,105,-22,57,45,28,96,50,113,88,133,117,103,152,197,379})
    curve(r,0xffe5af95,{-10,352,94,240,85,153,75,61,139,65,100,160,189,380})
    curve(r,ink,{-98,-94,-145,-145,-115,-217,-92,-215,-75,-215,-30,-179,-30,-115})
    curve(r,cream,{-87,-100,-133,-156,-105,-208,-92,-204,-68,-192,-49,-166,-42,-116})
    oval(r,ink,-8,-18,154,149)
    oval(r,cream,-8,-18,145,140)
    oval(r,0xfffffbeb,-13,-24,134,127)
    -- Cheeks, muzzle and a little smile or gasp.
    oval(r,ink,-97,61,112,78)
    oval(r,cream,-97,58,105,72)
    oval(r,0xffffd7bd,-111,64,90,58)
    oval(r,0xffc47a76,-165,43,6,10)
    oval(r,0xffc47a76,-131,39,6,9)
    oval(r,0xffffa6a2,41,60,34,15)
    for i=0,2 do poly(r,0xfffc807f,{20+i*14,66,27+i*14,53,30+i*14,53,25+i*14,66}) end
    if bad then
        oval(r,ink,-114,94,19,21)
        oval(r,0xfff25f77,-115,104,13,8)
    else
        curve(r,ink,{-159,78,-145,96,-109,103,-69,68,-82,114,-137,145,-159,78})
        curve(r,0xfffe716b,{-142,103,-125,93,-109,95,-103,101,-118,118,-136,109,-142,103})
    end
    group(r,0,0,1,0,1-.92*math.exp(-700*(t-1.1)^2))
    for j=0,1 do
        local x=-119+j*117
        local y0=-20-j*3
        group(r,x,y0,if j==0 then .62 else 1)
        if bad and hit>.4 then
            oval(r,ink,0,0,42,49)
            oval(r,0xffffffff,0,1,35,41)
            oval(r,ink,6*sin(25*t),1,12,17)
            oval(r,0xffffffff,-1,-7,4,5)
            oval(r,0xff7ddfff,6,42,24,7)
            oval(r,0xff8ceaff,21,43+after*34,8,13)
        else
            oval(r,ink,0,0,41,50)
            oval(r,shadow,-2,17,32,28)
            oval(r,pink,-3,28,24,14)
            oval(r,0xffffffff,-15,-19,11,13)
            spark(r,0xffffeb70,10,4,28*hit)
            oval(r,0xffffffff,-12,27,6,5)
        end
        r:restore()
    end
    r:restore()
    -- Big ears move on an offset from the head.
    group(r,77,-110,1,.1*wave+(if bad then hit*.75 else 0))
    curve(r,ink,{-38,0,-59,-50,-3,-124,32,-116,61,-105,51,-19,25,15})
    curve(r,cream,{-29,4,-49,-43,5,-113,27,-105,52,-88,38,-12,17,11})
    curve(r,0xfff59a9d,{-14,-7,-26,-30,5,-95,20,-84,31,-57,28,-18,12,-7})
    r:restore()
    curve(r,ink,{-155,-93,-185,-190,-25,-250,83,-132,138,-49,57,-78,20,-111,-20,-40,-71,-61,-70,-86,-94,-65,-136,-61,-155,-93})
    curve(r,pink,{-147,-96,-155,-179,-29,-236,78,-126,117,-62,54,-93,14,-126,-16,-59,-64,-71,-57,-107,-96,-73,-131,-76,-147,-96})
    curve(r,fringe,{-145,-115,-138,-164,-40,-214,34,-151,-65,-179,-83,-109,-145,-115})
    oval(r,ink,101,-69,36,37)
    oval(r,0xffffc537,101,-70,30,30)
    spark(r,0xfffff1b9,101,-70,27)
    curve(r,ink,{-42,139,62,157,90,123,134,105,140,139,146,157,147,169,80,220,13,203,-59,182})
    curve(r,shadow,{-37,148,54,165,91,138,128,119,132,135,137,151,137,165,71,204,15,194,-49,176})
    oval(r,ink,40,177,35,34)
    oval(r,0xffffc446,40,176,29,28)
    spark(r,0xffffffcf,40,175,25)
    r:restore()
    for j=1,13 do
        local x=(j*127+20*t)%910
        local yy=(j*247+48*t)%506
        if x>425 or yy<95 then spark(r,if j%2==1 then 0xffffe47b else 0xffffffff,x,yy,8+8*sin(t*8+j)) end
    end
end

local function porcelain(d:Duel,r:Renderer,t:number,bad:boolean,c:number)
    local center=274
    local enter=out(ramp(t,.68,1.28))
    local hit=ease(ramp(t,1.42,1.98))
    local hue=if bad then 0xff982a4a else 0xff086484
    rect(r,0xff091329,0,0,960,540)
    glow(r,hue,295,298,564)
    glow(r,c,center,290,237)
    for j=1,4 do
        local radius=163+((j*60+50*t)%206)
        ring(r,0x3dfff0bf,center,268,radius,radius,1)
    end
    -- Two halves of the orbit occlude each other across the piece.
    for side=0,1 do
        for i=0,13 do
            local a=2*pi*i/14+t*2.35
            if (sin(a)>0)==(side==1) then
                local f=if bad then hit*hit else 0
                local x=center+(224+f*140)*cos(a)
                local y=258+97*sin(a)-81*cos(a)+f*(93+150*sin(i))
                local w=10+7*sin(a)
                group(r,x,y,w,a+f*3)
                poly(r,0xffffdf8f,{0,-1.65,.75,0,0,1.65,-.75,0})
                poly(r,0xffb47032,{0,-1.65,.75,0,0,1.65})
                poly(r,0xfffff7da,{0,-1.65,0,.3,-.75,0})
                r:restore()
            end
        end
        if side==0 then
            local y=267+sin(t*5)*12+(if bad then hit*31 else -hit*19)
            group(r,center,y,1,(if bad then -.22*hit else .05*hit)-.2*(1-enter))
            image(d,r,"wN",0,0,505+202*(1-enter))
            r:restore()
        end
    end
    if not bad then
        local x=center-18
        local y=267+sin(t*5)*12-hit*19-71
        local w=sin(ramp(t,1.05,1.94)*pi)
        glow(r,0xffffca47,x,y,55*w+.01)
        spark(r,0xffffffff,x,y,32*w)
        poly(r,0xdfffffff,{x-207*w,y,x,y-2*w,x+177*w,y,x,y+2*w})
    end
end
local function split(r:Renderer,t:number,col:number)
    local a=out(ramp(t,1.42,1.77))
    if a<=0 then return end
    group(r,260,243,a)
    for i=1,8 do
        group(r,0,0,1,i*.787)
        local p=38+sin(i*72)*32
        poly(r,col,{0,0,51,11,112,-9,170,p,250,p-30,378,p-17,256,p-26,169,p+4,114,-4,50,16})
        poly(r,col,{167,p,189,p+53,245,p+86,190,p+49})
        r:restore()
    end
    r:restore()
end
local function title(d:Duel,r:Renderer,t:number,bad:boolean,c:number)
    local reveal=out(ramp(t,1.01,1.33))
    local shake=if bad then sin(t*84)*sin(pi*ramp(t,1.42,1.74))*5 else 0
    local h=if bad then 1 else -1
    group(r,704+(1-reveal)*480+shake,270+shake,1+.025*sin(t*4),h*.04)
    local w=if d.look==2 then 412 else 441
    local word=if bad then "Blunder" else "Brilliant"
    local label=if bad then "Nd4" else "Nf7"
    local brush=if d.look==1 then 0xee071420 else 0xca0a1126
    poly(r,brush,{-231,-38,151,-71,311,-71,177,-53,311,-47,303,38,-224,59,-192,46,-257,48,-220,30})
    poly(r,c,{-256,60,209,42,253,45,-234,65})
    fade(r,.7)
    r:modulateColor(0xff1b2340)
    image(d,r,word,1,4,w)
    r:restore()
    image(d,r,word,0,-3,w)
    group(r,0,92,1)
    rect(r,c,-108,-21,216,42)
    r:modulateColor(0xff12182c)
    image(d,r,label,0,0,163)
    r:restore()
    spark(r,c,-135,90,12)
    spark(r,c,135,90,12)
    r:restore()
end
local function draw(d:Duel,r:Renderer)
    local bad=d.time>=3
    local t=d.time%3
    local c=if bad then 0xffff7867 elseif d.look==2 then 0xffffdb73 else 0xff70f8de
    local cut=ease(ramp(t,.648,.81))*(1-ease(ramp(t,2.17,2.36)))
    if cut<1 then board(d,r,t,bad) end
    if cut>0 then
        fade(r,cut)
        if d.look==1 then ink(r,t,bad,c)
        elseif d.look==2 then pop(r,t,bad,c)
        else porcelain(d,r,t,bad,c) end
        if bad and d.look==1 then split(r,t,0xbaffd6cb) end
        if bad and d.look==3 then
            local shock=out(ramp(t,1.45,2.11))
            fade(r,sin(pi*shock))
            for j=1,4 do ring(r,c,274,475,shock*(182+52*j),shock*34+j*6,5-j) end
            r:restore()
        end
        for i=1,42 do
            local a=i*2.4
            local s=(i*89+t*(if bad then -135 else 126))%315+156
            local x=254+s*cos(a)
            local y=254+s*sin(a)
            group(r,x,y,1,a)
            if d.look==3 or i%5==0 then
                spark(r,if i%2==0 then c else 0xfffceac7,0,0,4+(i%12)*.89)
            else
                poly(r,0x66ffffff,{0,0,570,-6-i%17,570,4})
            end
            r:restore()
        end
        title(d,r,t,bad,c)
        local bar=if d.look==2 then 0 else cut*30
        rect(r,0xff050c19,0,0,960,bar)
        rect(r,0xff050c19,0,540-bar,960,bar)
        r:restore()
    end
    for j=1,2 do
        local q=ramp(t,if j==1 then .53 else 2.07,if j==1 then .92 else 2.48)
        if q>0 and q<1 then
            group(r,-440+q*1870,270,1,if bad then -.31 else .27)
            poly(r,c,{-140,-680,192,-680,96,620,-34,627})
            poly(r,0xfff6fff4,{-43,-630,137,-620,79,690,-97,690})
            poly(r,c,{-187,520,-183,-548,-151,339})
            r:restore()
        end
    end
end

return function(): Node<Duel>
    return {look=1,time=0,images={},sampler=ImageSampler("clamp","clamp","bilinear"),init=init,advance=advance,draw=draw}
end
