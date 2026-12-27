local ultimates = require("Ultimates")
local shared = require("Stage")
type Duel = shared.Duel
local pi, sin, cos = math.pi, math.sin, math.cos
local ramp, ease, out = shared.ramp, shared.ease, shared.out
local group, fade = shared.group, shared.fade
local poly, rect, oval, glow, ring = shared.poly, shared.rect, shared.oval, shared.glow, shared.ring
local spark, curve, image, init, advance = shared.spark, shared.curve, shared.image, shared.init, shared.advance

-- Each effect lives in the knight's coordinate system. One unit spans a tile.
local function wind(r:Renderer,t:number,bad:boolean,c:number,front:boolean)
    local release=out(ramp(t,1.35,2.07))
    local turn=t*(if bad then -5 else 5)+release*2.6
    local radius=.33+.15*ease(ramp(t,.91,1.4))+release*(if bad then -.22 else .39)
    local drop=if bad then release*.22 else -release*.21
    -- Split the ribbon at its crossings with the plane of the knight.
    for k=0,1 do
        local band=Path.new()
        local edge=Path.new()
        local left=0
        local function point(u:number,sign:number):Vector
            local a=turn+u*5.6+k*pi
            local x=cos(a)*radius
            local y=.28-u*.44-sin(a)*.087-x*.18+drop+k*.12
            local w=sin(pi*u)^2*(if k==1 then .012 else .024)
            return Vector.xy(x,y+sign*w)
        end
        -- Cut at the exact half-turn rather than the nearest sampled vertex.
        while left<1 do
            local phase=turn+left*5.6+k*pi
            local right=math.min(1,left+((math.floor(phase/pi+.00001)+1)*pi-phase)/5.6)
            if (sin(turn+(left+right)*2.8+k*pi)>0)==front then
                edge:moveTo(point(left,-1))
                band:moveTo(point(left,-1))
                for j=1,42 do
                    local v=point(left+(right-left)*j/42,-1)
                    edge:lineTo(v)
                    band:lineTo(v)
                end
                for j=42,0,-1 do band:lineTo(point(left+(right-left)*j/42,1)) end
                band:close()
            end
            left=right
        end
        r:drawPath(band,Paint.with({color=if k==0 then c else 0x89ecfffa}))
        r:drawPath(edge,Paint.with({color=0xeeffffff,style="stroke",thickness=.003}))
    end
    for j=1,9 do
        local a=turn*.76+j*2.4
        if (sin(a)>0)==front then
            local x=(radius+.068+j%3*.08)*cos(a)
            local y=.20-(j*23%10)*.051+drop-.10*sin(a)-x*.18
            group(r,x,y,.63+j%4*.19,a*1.5)
            curve(r,if j%3==0 then 0xfffff6be else c,{-.045,0,-.014,-.03,.017,-.018,.05,.005,.024,.006,.005,.036,-.045,0})
            poly(r,0xaaffffff,{-.042,0,.043,.005,-.01,.007})
            r:restore()
        end
    end
end

-- Small irregular branches propagate from the point of contact.
local function bolt(r:Renderer,x:number,y:number,dx:number,dy:number,seed:number,c:number,size:number)
    local p=Path.new()
    p:moveTo(Vector.xy(x,y))
    for n=1,12 do
        local u=(n+sin(n*pi/12)*.34*sin(n*11.14))/12
        local j=sin(u*pi)*(.052*sin(n*8.42+seed*.25)+.038*cos(n*17.1+seed)+.018*sin(n*3.6))
        local xx,yy=x+dx*u+dy*j,y+dy*u-dx*j
        p:lineTo(Vector.xy(xx,yy))
        if n==6 and size>.8 then
            local f=sin(seed*.1)*1.7
            p:lineTo(Vector.xy(xx+dx*.06+dy*.083*f,yy+dy*.06-dx*.083*f))
            p:lineTo(Vector.xy(xx+dx*.19+dy*.12*f,yy+dy*.19-dx*.12*f))
            p:moveTo(Vector.xy(xx,yy))
        end
    end
    spark(r,0xfff5faff,x+dx,y+dy,size*.018)
    for j=1,3 do
        local w=if j==1 then .032 elseif j==2 then .012 else .0038
        fade(r,if j==1 then .21 else .98)
        r:drawPath(p,Paint.with({color=if j==3 then 0xffffffff else c,style="stroke",thickness=size*w,join="round"}))
        r:restore()
    end
end
local function thunder(r:Renderer,t:number,bad:boolean,c:number,front:boolean)
    local tick=t*15
    local hit=ramp(t,1.25,1.46)
    if not front then
        local pulse=.55+.45*sin(23*t)
        local height=if bad and t>1.43 then .65 else -.89
        glow(r,c,.04,.14,.32+pulse*.13)
        bolt(r,.04,.28,.22+sin(tick)*.2,height,tick,c,.44+.67*hit+pulse*.33)
        if t<1.37 then bolt(r,.03,.17,-.70,height*.48,tick+9,c,.65) end
    elseif hit>0 then
        local s=out(hit)
        if bad then
            bolt(r,.19,.35,-.52,-.47*s,tick,c,.84)
            bolt(r,.2,.35,.67*s,.18,tick+4,c,.81)
        else
            bolt(r,-.044,-.137,-1.14*s,-.19,tick,c,1.05)
            bolt(r,.23,.32,1.13*s,-.33,tick+1,c,.88)
        end
    end
end

local function crystal(r:Renderer,x:number,y:number,angle:number,length:number,c:number,bad:boolean)
    if length<.003 then return end
    group(r,x,y,length,angle)
    local mid=if bad then 0xffd5506d else 0xff238dd7
    local shade=if bad then 0xff85294e else 0xff23528d
    poly(r,shade,{0,0,-.151,-.61,-.11,-.81,.02,-1,.16,-.72,.115,-.34})
    poly(r,c,{0,0,-.151,-.61,-.11,-.81,.02,-1,-.026,-.66})
    poly(r,mid,{-.026,-.66,.16,-.72,.115,-.34,0,0})
    poly(r,0xffe6faff,{-.151,-.61,-.11,-.81,.02,-1,-.026,-.66})
    poly(r,0xfffaffff,{-.026,-.66,-.012,-.62,0,0})
    poly(r,0xaeeeffff,{.02,-1,.16,-.72,-.026,-.66})
    r:restore()
end
local function ice(r:Renderer,t:number,bad:boolean,c:number,front:boolean)
    local fall=ease(ramp(t,1.42,1.99))
    for j=-1,1,2 do
        for n=1,3 do
            if (n==3)==front then
                local delay=.94+n*.1+j*.024
                local grow=out(ramp(t,delay,delay+.35))
                local base=if n==1 then .22 elseif n==2 then .36 else .29
                local height=if n==1 then .63 elseif n==2 then .47 else .24
                local angle=j*(n*.27+.07)
                if bad then angle+=j*fall*.99 end
                crystal(r,j*base,.41+(n-2)*.05,angle,height*grow*(1-fall*(if bad then .62 else .23)),c,bad)
            end
        end
    end
    if not front then
        for j=1,12 do
            local a=j*2.4
            local rise=out(ramp(t,1.22+j*.01,1.94))
            local x=cos(a)*(.27+.52*rise)
            local y=.32-rise*(.53+.36*sin(j*43))+(if bad then .66*fall else 0)
            crystal(r,x,y,a+t*2.2,.04+.04*(j%3),c,bad)
        end
    end
end

local function draw(d:Duel,r:Renderer)
    local bad=d.time>=3
    local t=d.time%3
    local ranks,tx,ty,fx,fy=shared.position(bad)
    local portrait=d.look>=4
    if portrait and t>=.89 and t<=1.96 then
        ultimates.draw(r,t,bad,d.look==4)
        return
    end
    local look=if portrait then 2 else d.look
    local c=if bad then 0xffff817c elseif look==1 then 0xff66ffcf elseif look==2 then 0xffbd93ff else 0xff7fe9ff
    local bg=if bad then 0xff4d1526 elseif look==1 then 0xff054745 elseif look==2 then 0xff291756 else 0xff063259
    local element=if look==1 then wind elseif look==2 then thunder else ice
    local jump=ramp(t,.12,.43)
    local move=ease(jump)
    local lift=sin(pi*jump)
    local returnHome=ease(ramp(t,1.97,2.52))
    local track=ease(ramp(t,.27,.91))*(1-returnHome)
    local charge=ease(ramp(t,.83,1.29))
    local blast=out(ramp(t,1.29,1.69))
    local energy=if portrait then 0 else charge*(1-ease(ramp(t,1.81,2.20)))
    local back=if bad then ease(ramp(t,1.35,1.85)) else 0
    -- Wide orbit, abrupt punch-in, or a low rising dolly.
    local yaw=if look==1 then -.79+1.44*ease(ramp(t,.54,2.20))
        elseif look==2 then .21-.38*blast else -.36+.47*charge
    yaw*=track
    local close=if look==1 then 504+charge*124-216*blast
        elseif look==2 then 433+charge*484-514*blast else 427+charge*86-125*blast
    local u=60+(close-60)*track
    local tilt=1-track*(if look==3 then .81 elseif look==1 then .68 else .59)
    local sway=if look==1 then sin(t*3.3)*54 elseif look==2 then 36*charge else 0
    local mx=480+(tx-3.5)*60*(1-track)+track*sway
    local my=270+(ty-3.5)*60*(1-track)+track*(.139*(close-421)+11+back*22)
    local floorY=my+u*.37*track
    local function project(x:number,y:number):(number,number,number)
        local sx,sy=x-tx,y-ty
        local depth=sy*cos(yaw)+sx*sin(yaw)
        local scale=u/math.max(.14,1-depth*.158*track)
        return mx+(sx*cos(yaw)-sy*sin(yaw))*scale,floorY+depth*scale*tilt,scale
    end
    rect(r,0xff091526,0,0,960,540)
    glow(r,0x88307682,480,270,520)
    local function tile(x:number,y:number,size:number,color:number)
        local x1,y1=project(x,y)
        local x2,y2=project(x+size,y)
        local x3,y3=project(x+size,y+size)
        local x4,y4=project(x,y+size)
        poly(r,color,{x1,y1,x2,y2,x3,y3,x4,y4})
    end
    tile(-.575,-.575,8.15,0xffa87850)
    for j=0,7 do
        for i=0,7 do
            local shade=if (i+j)%2==0 then 0xfffff1d7 else 0xff669787
            if i==fx and j==fy then shade=0xffedcb72 end
            if i==tx and j==ty and jump>.88 then
                shade=if t<2 then 0xffffdf82 elseif bad then 0xffeb827a else 0xff64e6bd
            end
            tile(i-.5,j-.5,1.002,shade)
        end
    end
    fade(r,1-ease(ramp(track,.11,.72)))
    for j=0,7 do
        for i=0,7 do
            local piece=string.sub(ranks[j+1],i+1,i+1)
            if piece~="." then
                local key=(if string.upper(piece)==piece then "w" else "b")..string.upper(piece)
                local x,y,s=project(i,j)
                image(d,r,key,x,y-.37*s*track,s*1.02)
            end
        end
    end
    r:restore()
    local x,y,s=project(fx+(tx-fx)*move,fy+(ty-fy)*move)
    local rise=(if look==1 then .098 elseif look==3 then .015 else .050)*energy*(1-back)
    local center=y-s*(.37*track+.54*lift+rise)
    fade(r,.93*track)
    rect(r,0xff071426,0,0,960,540)
    glow(r,bg,mx,my,522)
    r:restore()
    fade(r,track)
    -- A luminous horizon leaves the receding board visible under the knight.
    glow(r,bg,x,center+40,s*.94)
    for j=1,18 do
        local a=(j*383-t*(11+j%7)*5)%966
        local b=(j*271-t*34)%560
        spark(r,0x77d9faff,a,b,1.3+j%5*.48)
    end
    r:restore()
    group(r,x,center,s)
    local floor=.37*track+rise+.38*(1-track)+.54*lift
    oval(r,0x37302730,0,floor,.245,.045)
    if energy>0 then
        fade(r,energy)
        glow(r,c,0,.04,.48)
        element(r,t,bad,c,false)
        local spread=if bad then 1-blast else blast
        fade(r,.63)
        ring(r,c,0,floor,.34+.68*spread,.047+.113*spread,.004)
        r:restore()
        r:restore()
    end
    -- Keep the in-game Porcelain model visible for the entire film.
    local roll=-.12*lift+track*(if bad then -.125*back else .026*blast)
    group(r,0,0,1+.10*lift,roll)
    image(d,r,"wN",0,0,1.04)
    -- Light catches the glazed mane, cheek and pedestal during the charge.
    if energy>0 then
        fade(r,energy*.70)
        group(r,-754*1.04/226,-379*1.04/226,1.04/226)
        curve(r,c,{781,318,822,342,795,400,811,418,804,425,792,414,793,391,795,365,807,344,781,318})
        curve(r,c,{740,383,751,383,766,378,770,369,764,389,749,394,735,396})
        curve(r,c,{737,471,771,477,796,463,802,455,809,467,785,481,737,471})
        curve(r,0xfffbffff,{797,356,796,339,787,330,780,322,795,332,800,345,797,356})
        r:restore()
        r:restore()
    end
    local eye=sin(pi*ramp(t,.96,1.69))
    if eye>.001 then
        fade(r,eye)
        glow(r,c,-.046,-.143,.124)
        oval(r,c,-.046,-.143,.022,.028)
        spark(r,0xffffffff,-.046,-.143,.067*eye)
        poly(r,0xdffffffa,{-.046-.34*eye,-.143,-.046,-.147,-.046+.35*eye,-.143,-.046,-.139})
        r:restore()
    end
    r:restore()
    if energy>0 then
        fade(r,energy)
        element(r,t,bad,c,true)
        r:restore()
    end
    shared.badge(r,0,0,t,bad)
    r:restore()
    if portrait then ultimates.draw(r,t,bad,d.look==4) end
    local hit=sin(pi*ramp(t,1.25,1.47))
    if hit>0 then
        fade(r,.26*hit)
        glow(r,c,x,center,630)
        r:restore()
    end
end

return function(): Node<Duel>
    return {look=1,time=0,images={},sampler=ImageSampler("clamp","clamp","bilinear"),init=init,advance=advance,draw=draw}
end
