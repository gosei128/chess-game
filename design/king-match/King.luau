-- King's turn. All coordinates use the 864 x 1152 design grid.
-- Set cue to a time in seconds for a held pose. Negative plays the loop.
type King = {time:number, cue:Input<number>, backdrop:Input<boolean>, reaction:Input<number>,last:number,elapsed:number}
local V = Vector.xy
local sin,cos,pi=math.sin,math.cos,math.pi
local ink,white=0xff60043e,0xffffffff
local blue,navy,cuff=0xff3584df,0xff2372c7,0xff3482dd
local pink=0xfffa9990
local function mix(a:number,b:number,f:number):number return a+(b-a)*f end
local function ease(x:number):number
    local t=math.clamp(x,0,1)
    return t*t*(3-2*t)
end
local function fade(t:number,a:number,b:number,c:number,d:number):number
    return ease((t-a)/(b-a))*(1-ease((t-c)/(d-c)))
end
local function beat(t:number,a:number,b:number,c:number):number
    return fade(t,a,b,b,c)
end
-- Timed knots. Never extrapolate past a held facial or hand pose.
local function key(t:number,v:{number}):number
    if t<=v[1] then return v[2] end
    for i=3,#v,2 do
        if t<v[i] then
            return mix(v[i-1],v[i+1],ease((t-v[i-2])/(v[i]-v[i-2])))
        end
    end
    return v[#v]
end
local function push(r:Renderer,x:number,y:number,a:number?,sx:number?,sy:number?)
    local u,w,h=a or 0,sx or 1,sy or sx or 1
    r:save()
    r:transform(Mat2D.values(w*cos(u),w*sin(u),-h*sin(u),h*cos(u),x,y))
end
local function pivot(r:Renderer,x:number,y:number,a:number,sx:number?,sy:number?)
    push(r,x,y,a,sx,sy)
    r:transform(Mat2D.values(1,0,0,1,-x,-y))
end
local function stroke(r:Renderer,p:Path,c:number,w:number)
    r:drawPath(p,Paint.with({style="stroke",color=c,thickness=w,cap="round",join="round"}))
end
local function paint(r:Renderer,p:Path,c:number,w:number?,endcolor:number?,top:number?,bottom:number?)
    if endcolor then
        local g=Gradient.linear(V(0,top or 0),V(0,bottom or 1),{{position=0,color=c},{position=1,color=endcolor}})
        r:drawPath(p,Paint.with({gradient=g}))
    else
        r:drawPath(p,Paint.with({color=c}))
    end
    if w then stroke(r,p,ink,w) end
end
local function cubic(v:{number}):Path
    local p=Path.new()
    p:moveTo(V(v[1],v[2]))
    for i=3,#v,6 do p:cubicTo(V(v[i],v[i+1]),V(v[i+2],v[i+3]),V(v[i+4],v[i+5])) end
    return p
end
local function shape(r:Renderer,c:number,v:{number},w:number?,endcolor:number?,top:number?,bottom:number?)
    -- Rive's positive winding fill requires clockwise contours.
    local area=0
    local j=#v-1
    for i=1,#v,2 do
        area+=v[j]*v[i+1]-v[i]*v[j+1]
        j=i
    end
    local p:Path
    if area<0 then
        local rev:{number}={}
        for i=#v-1,1,-2 do
            table.insert(rev,v[i])
            table.insert(rev,v[i+1])
        end
        p=cubic(rev)
    else
        p=cubic(v)
    end
    p:close()
    paint(r,p,c,w,endcolor,top,bottom)
end
local function line(r:Renderer,c:number,v:{number},w:number)
    stroke(r,cubic(v),c,w)
end
local function poly(r:Renderer,c:number,v:{number},w:number?)
    local p=Path.new()
    p:moveTo(V(v[1],v[2]))
    for i=3,#v,2 do p:lineTo(V(v[i],v[i+1])) end
    p:close()
    paint(r,p,c,w)
end
local function oval(r:Renderer,c:number,x:number,y:number,a:number,b:number,w:number?)
    local u,h=.552285*a,.552285*b
    shape(r,c,{x-a,y, x-a,y-h,x-u,y-b,x,y-b, x+u,y-b,x+a,y-h,x+a,y,
        x+a,y+h,x+u,y+b,x,y+b, x-u,y+b,x-a,y+h,x-a,y},w)
end

local function rgb(a:number,b:number,c:number):number
    return 0xff000000+math.round(a)*65536+math.round(b)*256+math.round(c)
end
local function capsule(r:Renderer,c:number,x:number,y:number,x2:number,y2:number,w:number)
    line(r,c,{x,y,x,y,x2,y2,x2,y2},w)
end
local function tween(f:number,src:{number},dst:{number}):{number}
    local out:{number}={}
    for n=1,#src do out[n]=mix(src[n],dst[n],f) end
    return out
end
-- Time is measured in seconds. Eye contact precedes the larger hand changes.
local function pose(t:number)
    local think=fade(t,1.29,1.66,2.27,2.64)
    local laugh=fade(t,2.87,3.14,3.79,4.17)
    local ha=beat(t,2.91,3.14,3.43)+.66*beat(t,3.43,3.63,3.89)
    local giggle=beat(t,3.14,3.36,3.60)+.6*beat(t,3.62,3.81,4.10)
    local pawn=fade(t,4.63,4.99,5.59,6.03)
    local check=fade(t,6.45,6.66,7.29,7.85)
    local queen=fade(t,8.16,8.39,9.14,9.50)
    local palm=fade(t,9.94,10.31,11.10,11.53)
    local rage=fade(t,11.94,12.21,13.20,13.78)
    local mad=palm+rage
    local red=fade(t,11.99,12.69,13.12,13.88)
    local mate=fade(t,14.39,14.62,16.37,16.83)
    local shock=check+mate
    local chest=sin(2*pi*t/3.6)
    local jump=beat(t,6.49,6.69,6.96)+beat(t,14.42,14.68,15.06)+beat(t,8.21,8.4,8.73)
    local crouch=beat(t,2.67,2.87,3.12)+beat(t,6.27,6.46,6.61)+beat(t,7.99,8.17,8.31)+beat(t,11.76,11.97,12.15)+beat(t,14.10,14.4,14.56)
    local stood=fade(t,11.99,12.32,13.14,13.79)
    local shake=sin((t-12.31)*pi*8)*fade(t,12.23,12.51,12.87,13.2)
    local dy=2.5*chest+23*crouch-17*ha+7*giggle-20*jump-47*stood+9*beat(t,13.5,13.77,14.05)-23*queen-13*check-11*pawn-18*mate
    local headY=dy+1.4*chest+6*crouch-14*ha-9*jump+3*shake+8*think+21*palm+15*rage
    local tilt=-.046*think+.037*beat(t,2.7,2.95,3.21)-.029*ha-.112*pawn+.057*check-.10*queen+.054*palm+.024*shake-.043*mate
    local crown=key(t,{0,0,3,0,3.26,-12,3.45,1,3.73,-8,3.94,0,6.52,0,6.81,-17,7.12,1,7.33,0,8.32,0,8.55,-15,8.91,1,9.15,0,12.15,0,12.37,-14,12.72,0,14.55,0,14.89,-23,15.15,0,17.00,0,17.38,-10,17.55,0,18,0})
    local blink=beat(t,.78,.855,.98)+beat(t,2.35,2.44,2.57)+beat(t,4.48,4.6,4.75)+beat(t,5.73,5.87,6.03)+beat(t,6.26,6.43,6.56)+beat(t,7.42,7.58,7.76)+beat(t,8,8.15,8.28)+beat(t,9.22,9.33,9.48)+fade(t,10.12,10.29,10.97,11.27)+fade(t,12.22,12.41,13.02,13.28)+beat(t,14.13,14.31,14.47)+beat(t,17.29,17.41,17.6)
    local look=key(t,{0,0,.38,0,.51,-11,1.35,-11,1.47,11,1.91,11,2.05,-5,2.45,0,4.74,0,4.87,-10,5.80,-10,6.05,0,6.80,0,6.94,6,7.65,0,8.26,0,8.44,-7,9.32,0,14.46,0,14.68,7,15.05,0,18,0})
    local sink=ease((t-15.22)/.54)*(1-ease((t-16.68)/.76))
    local drift=beat(t,15.25,15.97,16.42)
    local talk=beat(t,4.87,5.01,5.19)+.8*beat(t,5.21,5.34,5.52)+.8*beat(t,6.82,6.95,7.19)+beat(t,12.45,12.62,12.94)+.7*beat(t,14.81,14.95,15.12)
    -- A little intake of breath, four alternating palm strokes, then a nod.
    local sec=t-18
    local eager=fade(sec,0,.32,1.54,2.06)
    local rub=fade(sec,.12,.35,1.32,1.68)
    local phase=2*pi*(2.1*sec+.45*sec*sec)
    local slide=rub*sin(phase)
    local lift=beat(sec,.13,.37,.68)
    local nod=beat(sec,1.36,1.58,1.97)
    dy+=16*beat(sec,0,.13,.32)-22*lift-7*eager+5*nod+3*rub*cos(phase)
    headY+=15*beat(sec,.01,.15,.31)-27*lift-8*eager+13*nod+4*rub*cos(phase-.48)
    crown+=-17*beat(sec,.27,.47,.67)+5*beat(sec,.48,.68,.89)-8*beat(sec,1.59,1.79,2.04)
    tilt+=.052*lift-.039*nod+.014*slide
    blink+=beat(sec,.02,.122,.223)+beat(sec,1.51,1.59,1.72)
    look+=eager*(6-10*ease((sec-.55)/.19)+4*ease((sec-1.1)/.21))
    return {t=t,think=think,laugh=laugh,ha=ha,giggle=giggle,check=check,mad=mad,rage=rage,red=red,
        eager=eager,rub=rub,slide=slide,speaking=false,roundness=0,aperture=0,
        mate=mate,shock=shock,dy=dy,headY=headY,tilt=tilt,crown=crown,chest=chest,blink=blink,look=look,
        skin=rgb(250+4*red,153-79*red,144-53*red),blush=rgb(245,105-58*red,120-46*red),
        shake=shake,stood=stood,jump=jump,crouch=crouch,queen=queen,palm=palm,pawn=pawn,sink=sink,drift=drift,talk=talk}
end
type Pose=typeof(pose(0))

local function hair(r:Renderer,a:Pose)
    local fall=ease((a.t-15.96)/.45)*(1-ease((a.t-16.68)/.76))
    push(r,33*a.drift,a.crown+830*(fall-a.sink)+50*a.drift)
    pivot(r,432,285,-a.crown*.0018+a.shake*.012-.21*a.drift)
    local p=Path.new()
    p:moveTo(V(318,286));p:lineTo(V(278,148));p:quadTo(V(273,135),V(288,130))
    p:lineTo(V(328,118));p:quadTo(V(343,114),V(347,127));p:lineTo(V(357,161))
    p:quadTo(V(377,157),V(392,156));p:lineTo(V(392,120));p:quadTo(V(392,105.5),V(407,105.5))
    p:lineTo(V(457,105.5));p:quadTo(V(472,105.5),V(472,120));p:lineTo(V(472,156))
    p:quadTo(V(487,157),V(507,161));p:lineTo(V(517,127));p:quadTo(V(521,114),V(536,118))
    p:lineTo(V(576,130));p:quadTo(V(591,135),V(586,148));p:lineTo(V(546,286))
    p:quadTo(V(426,328),V(318,286));p:close()
    paint(r,p,0xffffc303,nil,0xffffbc00,112,282)
    shape(r,0xfffda000,{310,255,383,227,479,226,554,255,550,270,542,292,537,305,
        489,314,385,317,327,305,322,291,315,270,310,255})
    pivot(r,432,189,.25*pi)
    local g=cubic({418.5,175.5,427,175.5,435,175.5,445.5,175.5,445.5,183,445.5,193,445.5,202.5,435,202.5,427,202.5,418.5,202.5});g:close();paint(r,g,0xff20d1bc);stroke(r,g,0xff20d1bc,11)
    r:restore();r:restore();r:restore()
    shape(r,ink,{256,402,230,314,307,246,381,270,400,243,452,230,483,271,
        519,260,548,274,558,289,601,297,623,340,608,402,597,402,595,405,589,405,
        574,347,536,315,478,317,429,317,421,318,389,317,331,315,290,346,275,405,
        269,403,260,402,256,402},nil,0xff590439,270,395)
    shape(r,0xff47032f,{481,272,495,268,495,268,495,268,502,285,503,301,497,318,
        482,317,476,317,465,316})
    pivot(r,432,290,.023*a.ha+.01*a.jump)
    shape(r,ink,{381,271,417,224,488,244,490,295,492,347,426,357,415,319,396,303,387,301,381,271})
    shape(r,0xff44032f,{407,318,407,292,428,280,444,287,454,291,457,304,452,313,
        448,322,440,314,443,310,452,294,419,281,415,319})
    shape(r,ink,{415,319,420,349,470,353,485,316,479,308,466,306,453,311,
        449,324,437,316,444,307,449,295,422,282,415,319})
    r:restore()
end


local function eyes(r:Renderer,a:Pose,s:number)
    local L,A,S,M,T=a.laugh,a.mad,a.shock,a.mate,a.think
    local left=s<0
    local q=a.queen
    local b=math.max(a.blink,ease(L*1.35),if left then q else 0)
    local open=1-b
    local x=432+s*(44+14*L+5*S)
    local y=463-42*L-19*S-3*T+4*A-15*q
    local w=38-12*L+4*M
    local h=40+5*T+45*a.check+57*M-10*A+50*q+42*a.eager
    local k=(if left then 1 else 0)
    local arch=(1-L-S-A)*(k+T*(.45-.65*k))+.78*L+.81*S+.25*a.pawn
    local browX=432+s*(45+12*L-2*k*(1-L)+6*A+7*S)
    -- Eyebrows lead the blink and arrive before the chin settles.
    local by=mix(446-48*k,360,L)-S*(60-34*k)-14*M+A*(7+42*k)+b*6*(1-L)-T*(13-21*k)+q*(if left then 39 else -68)+s*14*M-17*a.pawn
    local angle=s*(.32*L-.51*A+.08*S+.11*T-.42*q+.17*M)
    arch=mix(arch,.94,a.eager)
    push(r,browX+9*s*a.eager,by-(65-36*k)*a.eager,angle+.17*s*a.eager,1-.2*L,1)
    line(r,ink,{-35,12*arch,-19,-5*arch,13,-12*arch,35,8*arch},35-6*L)
    r:restore()
    local rise=b*(15-31*L-23*A-21*q)
    local top=rise*1.25
    local sideY=y+b*11*(1-L)+M*9
    local round=(43*a.check+52*M+8*T+45*q+41*a.eager)*open
    local topcurve=top-round
    local lower=top+1.33*h*open-round
    local curve=math.max(0,22-22*S-5*T-22*q)*open
    push(r,x,sideY)
    if open>.01 then
        local eye=cubic({-w,0,-w+curve,topcurve,w-curve,topcurve,w,0,w,lower,-w,lower,-w,0})
        eye:close()
        r:save()
        r:clipPath(eye)
        paint(r,eye,white)
        local d=16-3*a.check-9*M-1*A-8*q
        local py=-3+16*a.check+5*M+5*A+2*T+10*q+12*a.eager
        oval(r,0xff393537,a.look-8*s,py,d+2*a.eager,d+2*a.eager)
        if a.eager>.02 then oval(r,white,a.look-8*s-5,py-5,5*a.eager,5*a.eager) end
        r:restore()
    end
    if b>.005 then line(r,ink,{-w,0,-w*.50,top,w*.50,top,w,0},b*(10+5*L)) end
    r:restore()
end

local function mouth(r:Renderer,a:Pose)
    local l,s,m=a.laugh,a.shock,a.mate
    if a.speaking or a.eager>.002 then
        -- Keep the smile corners attached to the jaw as vowels open and round.
        local o=a.aperture
        local joy=math.max(a.eager,l)
        local pout=a.roundness
        local x=432-11*(1-joy)*(1-o)
        local y=562-20*l+5*s+6*o
        local w=(43+33*o+30*joy)*(1-.43*pout)
        local h=33*o+12*joy+7*pout
        local up=(10+7*joy-18*a.mad-12*s-12*a.pawn)*(1-pout)
        push(r,x,y)
        if h<3 then
            line(r,0xffef7976,{-w,-up,-.43*w,up,.46*w,up,w,-.7*up},11)
        else
            local p=cubic({-w,-up,-w,-h-.7*up,w,-h-.7*up,w,-up,
                w,h*1.42+up*.3,-w,h*1.42+up*.3,-w,-up})
            p:close()
            r:save();r:clipPath(p)
            paint(r,p,0xff21001a,nil,0xff360520,-h,h)
            oval(r,0xffff4584,0,h*1.21+up*.1,w*.69,h*.66)
            local teeth=-h*.39-.47*up+joy*7-pout*12
            shape(r,white,{-w,-110,-w,-110,w,-110,w,-110,w,teeth-9,.51*w,teeth+8,0,teeth+8,
                -.51*w,teeth+8,-w,teeth-9,-w,-110})
            r:restore()
        end
        r:restore()
        return
    end
    local wide=math.max(0,l-.24*a.giggle)
    local smile=math.max(0,1-fade(a.t,2.73,2.885,4.16,4.38)-s*3-a.talk*2-a.queen)
    if smile>.001 then
        local dark=rgb(231+15*a.red,111-24*a.red,106-10*a.red)
        push(r,410+22*a.mad+9*a.think,552+4*a.think+10*a.mad)
        line(r,dark,tween(a.mad+.65*a.pawn,{-25+6*a.think,-12+14*a.think,-14,4,2,14-12*a.think,26-5*a.think,11-12*a.think},
            {-34,11,-24,-8,0,-12,34,3}),11*smile)
        r:restore()
    end
    if a.talk>.01 and s<.01 then
        push(r,432,569,0,1,a.talk)
        oval(r,0xff390026,0,0,35,23)
        oval(r,white,0,-11,27,8)
        oval(r,0xffff5281,0,13,19,8)
        r:restore()
    end
    if a.queen>.01 then
        push(r,432,565,0,a.queen,a.queen)
        shape(r,white,{-39,-2,-34,-18,-2,-11,13,-16,34,-20,49,6,33,9,9,14,-48,22,-39,-2})
        r:restore()
    end
    if s>.01 then
        local h=8+17*s+25*m+12*a.talk
        push(r,432,566+22*m,s*.06,s,s)
        oval(r,0xff390026,0,0,h*.8,h)
        oval(r,white,0,-h*.61,h*.51,h*.19)
        oval(r,0xffef4376,0,h*.63,h*.43,h*.22)
        r:restore()
    end
    if l>.02 then
        -- A single mouth aperture contains both rows of teeth and the tongue.
        push(r,432,547-12*wide,0,.1+.9*l,wide)
        local p=cubic({-138,-63,-47,-71,47,-71,138,-63,164,25,120,123,0,123,-120,123,-164,25,-138,-63})
        p:close()
        r:save();r:clipPath(p)
        paint(r,p,0xff600448,nil,0xffa00665,-57,91)
        shape(r,0xffff2485,{-104,97,-93,28,-31,16,0,48,31,16,93,28,104,97,
            37,136,-37,136,-104,97})
        local function row(upper:boolean)
            
            local y=if upper then 3+16*a.giggle else 83-16*a.giggle
            local teeth=if upper then cubic({-157,-100, -68,-113,65,-113,157,-100,
                156,37,-156,37,-157,-100}) else cubic({-160,-6,-105,73,105,73,160,-6,
                164,168,-164,168,-160,-6})
            push(r,0,y-(if upper then 2.75 else 53.25))
            paint(r,teeth,white)
            r:save();r:clipPath(teeth)
            for i=-1,1 do
                local offset=if upper then 0 else 53
                capsule(r,0xffd3e5f1,82*i,offset-85,65*i,offset+85,9)
            end
            r:restore();r:restore()
        end
        row(true);row(false)
        r:restore();r:restore()
    end
end
local function head(r:Renderer,a:Pose)
    local l,s=a.laugh,a.shock
    local lip=726-34*a.giggle
    local jaw=17*s+14*a.mate+12*a.aperture
    local h=a.headY-a.dy
    push(r,0,h)
    pivot(r,432,553,a.tilt,1+.015*a.crouch,1-.017*a.crouch)
    oval(r,a.skin,259,439,38,38);oval(r,a.skin,605,439,38,38)
    shape(r,ink,tween(l,{258,387,307,358,557,358,606,387,616,427,613,538,613,609,
        613,685+jaw,540,710+jaw,432,710+jaw,324,710+jaw,251,685+jaw,251,609,251,538,248,427,258,387},
        {251,389,301,362,563,362,613,389,613,471,613,541,613,592,
        613,680,534,lip,432,lip,330,lip,251,680,251,592,251,541,251,471,251,389}),nil,0xff5b023a,485,715)
    shape(r,a.skin,tween(l,{273,400,277,321,349,298,432,300,515,298,587,321,591,400,
        591,468,601,536,537,547,527,548,503,550,432,548,361,550,337,548,327,547,263,536,273,468,273,400},
        {273,407,277,321,349,298,432,300,515,298,587,321,591,407,
        613,383,641,439,611,466,566,483,494,486,432,486,370,486,298,483,253,466,223,439,251,383,273,407}))
    hair(r,a)
    push(r,4*a.think+6*a.shake+6*a.pawn,3*a.crouch-5*a.ha+2*a.giggle-11*s-7*a.pawn+5*a.palm)
    for side=-1,1,2 do
        oval(r,a.blush,432+side*(113+25*l),501-58*l+6*s,26.5,17.5)
    end
    if l>.02 and not a.speaking then mouth(r,a) end
    for side=-1,1,2 do
        local f=math.min(1,l+.12*a.queen+.09*a.aperture+.12*a.eager)
        push(r,432,0,0,side,1)
        shape(r,ink,tween(f,{-1,492,20,496,38,504,54,510,82,520,105,522,108,556,
            88,566,55,571,22,572,13,573,5,573,-1,573},
            {-1,448,47,426,75,471,103,455,109,450,100,441,109,444,
            158,473,94,518,22,495,5,489,1,481,-1,480}))
        r:restore()
        eyes(r,a,side)
    end
    if l<=.02 or a.speaking then mouth(r,a) end
    local noseY=497-58*l+7*s
    local nr=22.6-6.4*l
    capsule(r,a.blush,432-.1-11*l,noseY,432+.1+11*l,noseY,2*nr)
    r:restore();r:restore();r:restore()
end

local function robe(r:Renderer,a:Pose)
    local f=a.laugh
    local bottom=974-.55*a.dy
    local tunic=cubic(tween(f,{251,605,251,572,613,572,613,605,613,777,613,868,613,913,
        613,934,607,937,595,942,494,bottom+10,370,bottom+10,269,942,257,937,251,934,251,913,251,868,251,777,251,605},
        {251,605,251,572,613,572,613,605,613,682,613,747,613,796,
        613,872,562,920,535,941,472,984,392,984,329,941,302,920,251,872,251,796,251,747,251,682,251,605}))
    tunic:close()
    paint(r,tunic,blue,nil,0xff3381dc,757,973)
    r:save();r:clipPath(tunic)
    for s=-1,1,2 do
        push(r,432,0,0,s,1)
        shape(r,navy,{93,854,117,852,143,846,160,842,160,855,164,896,161,901,159,912,127,919,115,921,
            103,923,95,916,95,902,94,882,93,865,93,854})
        r:restore()
    end
    poly(r,navy,{389,986,389,811,550,660,583,675,433,831,433,986})
    poly(r,navy,{296,684,330,651,433,764,399,799})
    poly(r,0xff1961af,{397,794,426,761,432,766,401,800})
    poly(r,pink,{337,662,527,662,432,766})
    r:restore()
    local band=0xff195ba9
    shape(r,band,{253,781,364,822,498,822,611,781,619,779,620,807,613,811,
        505,854,359,854,251,811,244,808,244,779,253,781})
    pivot(r,432,822,-.016*a.ha+.024*a.shake)
    shape(r,band,{410,820,393,839,380,872,376,896,374,904,380,905,401,911,407,913,410,911,411,903,413,875,421,847,430,826})
    shape(r,band,{434,828,445,850,451,887,452,909,453,920,459,918,482,911,489,909,487,903,484,892,477,867,460,836,455,826})
    shape(r,0xff2268bf,{420,807,446,806,458,806,456,824,454,845,452,851,440,851,419,851,411,852,409,834,
        407,821,405,807,420,807})
    r:restore()
end
-- Both cuffs are evaluated from the same wrist target as their corresponding hand.
local function armPose(a:Pose,s:number)
    local t=a.t
    local right=s>0
    local dt=if right then 0 else -.055
    local drop=fade(t,2.92,3.29,3.72,4.24)
    local shrug=fade(t+dt,4.71,5.13,5.47,6.07)
    local check=fade(t+dt,6.48,6.82,7.25,7.89)
    local fling=fade(t+dt,8.22,8.49,8.98,9.56)
    local palm=fade(t+dt,9.99,10.47,10.96,11.55)
    local clutch=fade(t+dt,12,12.39,13,13.73)
    local up=fade(t+dt,14.43,14.78,15.99,16.56)
    local extend=drop+shrug+check+fling+palm+clutch+up
    local x=29+150*drop+shrug*(if right then 235 else 129)+check*(if right then 29 else 133)+267*fling+palm*(if right then -29 else 45)+130*clutch+286*up
    local y=696-14*a.think-11*a.crouch+113*drop-shrug*(if right then 211 else -8)-check*(if right then 81 else 0)-46*fling-palm*(if right then 203 else -4)-262*clutch-77*up
    local sweep=beat(t+dt,9.99,10.23,10.47)+beat(t+dt,10.96,11.25,11.55)
    if right then x+=79*sweep end
    local arc=beat(t+dt,12,12.22,12.39)+beat(t+dt,13,13.36,13.73)
    x+=81*arc+4*s*a.shake
    y+=5*a.shake+8*s*up+10*s*fling-21*beat(t+dt,14.65,14.83,15.12)
    local angle=-.22+1.85*drop-shrug*(if right then 1.56 else .31)-.36*check-2.7*fling-palm*(if right then .57 else .02)-.93*clutch-2.84*up
    y+=s*20*a.slide+24*a.rub
    x+=4*a.rub
    angle+=.17*s*a.slide
    local wx=x+(51+7*drop)*cos(angle)
    local wy=y-(51+7*drop)*sin(angle)
    local ex=178-6*drop+shrug*(if right then 44 else 42)+26*check+39*fling+palm*(if right then -44 else 3)+66*clutch+35*up+27*arc
    local ey=720-10*a.think-8*drop-shrug*(if right then 108 else 11)-23*check-97*fling-palm*(if right then 64 else 0)-164*clutch-96*up
    ey+=s*11*a.slide-14*a.rub
    ex+=16*a.rub
    return {x=x,y=y,wx=wx,wy=wy,ex=ex,ey=ey,angle=angle,f=extend,drop=drop,up=up,fling=fling,clutch=clutch,palm=palm,shrug=shrug}
end
local function arm(r:Renderer,a:Pose,s:number,front:boolean)
    local u=armPose(a,s)
    push(r,432,0,0,s,1)
    if not front then
        line(r,navy,{117,637,141,635,u.ex-12,u.ey+7,u.ex,u.ey},108-19*u.drop)
    else
        local x,y=u.x,u.y
        local w=104-19*u.drop
        line(r,navy,{u.ex,u.ey,u.ex,u.ey+2,u.wx+16*cos(u.angle),u.wy-16*sin(u.angle),u.wx,u.wy},w)
        -- The palm changes direction with the sleeve. Fingers lift ahead of the wrist.
        push(r,x,y,.15*u.up-.5*u.clutch+.08*u.fling,1-.13*u.drop,1+.07*u.drop)
        local skin=a.skin
        oval(r,skin,1,0,48,40+3*u.drop)
        local fx=-14-7*(1-u.f)+s*4*(1-u.f)+12*u.up
        local fy=-59-5*s*(1-u.f)+36*ease(u.f*1.68)+6*u.drop-51*u.up+9*a.rub
        local finger=rgb(226+16*a.red,124-66*a.red,115-55*a.red)
        capsule(r,finger,fx+8,-15,fx,fy,46-10*u.f+5*u.up)
        capsule(r,skin,fx+8,-13,fx,fy,33-7*u.f+8*u.up)
        oval(r,skin,1,0,46,39)
        if u.fling>.01 then
            for i=-1,1 do
                capsule(r,skin,25*i,16,32*i,16+(47-11*math.abs(i))*u.fling,29)
            end
        end
        if u.f>.001 then
            line(r,finger,{-19,-14,-8,-22,5,-21,11,-16},6*u.f*(1-u.drop))
            line(r,finger,{-20,4,-9,-2,3,-2,10,2},6*u.f*(1-u.drop))
        end
        r:restore()
        push(r,u.wx,u.wy,-u.angle)
        local endcap=42-5*u.drop
        capsule(r,cuff,0,-endcap+10,0,endcap-10,42-6*u.drop)
        r:restore()
    end
    r:restore()
end
local function hands(r:Renderer,a:Pose)
    arm(r,a,-1,true);arm(r,a,1,true)
    local u=armPose(a,1)
    local join=(1-ease(math.max(u.f,armPose(a,-1).f)*16))*(1-a.rub)
    if a.rub>.01 then
        push(r,432,696+24*a.rub)
        local c=0xffdf786f
        line(r,c,{0,-51,3,-35,-5,5,0,24},6*a.rub)
        for s=-1,1,2 do
            push(r,0,s*20*a.slide,0,s,1)
            for j=0,1 do
                local y=-14+17*j
                line(r,c,{3,y,10,y-5,19,y-5,24,y},5*a.rub)
            end
            r:restore()
        end
        r:restore()
    end
    if join>.001 then
        push(r,432,u.y,0,join,join)
        local crease=rgb(226+16*a.red,124-66*a.red,115-55*a.red)
        capsule(r,a.skin,0,-13,0,19,36)
        line(r,crease,{15,-35,-1,-35,-10,-35,-17,-35,-42,-35,-42,-3,-17,-3,
            -7,-3,5,-3,14,-3,37,-3,37,31,14,31,7,31,-5,31,-15,31},6)
        r:restore()
    end
end

-- Play once, then hold the resting pose until the next input change.
local starts={0,1.14,2.65,4.39,6.19,7.97,9.78,11.66,14.01,18,20.1}
local function draw(self:King,r:Renderer)
    local n=math.clamp(math.round(self.reaction),0,10)
    local t=self.time
    if n>0 then
        t=starts[n]+self.elapsed
        if t>=starts[n+1] then t=0 end
    end
    if self.cue>=0 then t=self.cue%20.1 end
    -- VOICE_TIMELINE
    local a=pose(t)
    -- VOICE_POSE
    if self.backdrop then poly(r,0xff132126,{0,0,576,0,576,540,0,540}) end
    push(r,0,0,0,2/3,2/3)
    push(r,0,a.dy+830*a.sink-14*beat(t,17.29,17.48,17.78))
    arm(r,a,-1,false);arm(r,a,1,false)
    robe(r,a)
    head(r,a)
    hands(r,a)
    r:restore();r:restore()
end
local function advance(self:King,dt:number):boolean
    self.time=(self.time+dt)%20.1
    if self.last~=self.reaction then
        self.elapsed=0
        self.last=self.reaction
    else
        self.elapsed+=dt
    end
    return true
end
return function():Node<King>
    return {time=0,cue=-1,backdrop=true,reaction=0,elapsed=0,last=0,advance=advance,draw=draw}
end

