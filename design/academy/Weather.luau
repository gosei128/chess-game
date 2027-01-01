-- One 1200 x 820 chapter of journey.svg. Each cycle is exactly eight seconds.
-- chapter = 0 previews the whole trip. Set 1..4 to isolate a chapter.
type Weather = {time:number, chapter:Input<number>, cue:Input<number>, matte:Input<boolean>}
local V = Vector.xy
local sin, cos, tau = math.sin, math.cos, math.pi*2
local white = 0xffffffff
local function push(r:Renderer,x:number,y:number,a:number,sx:number,sy:number)
    r:save()
    r:transform(Mat2D.values(sx*cos(a),sx*sin(a),-sy*sin(a),sy*cos(a),x,y))
end
local function fade(c:number,t:number):number
    return c%16777216 + math.round(255*math.clamp(t,0,1))*16777216
end
local function ramp(u:number):number
    return math.clamp(math.min(u,1-u)*6,0,1)
end
local function curve(v:{number}):Path
    local p=Path.new()
    p:moveTo(V(v[1],v[2]))
    for i=3,#v,6 do p:cubicTo(V(v[i],v[i+1]),V(v[i+2],v[i+3]),V(v[i+4],v[i+5])) end
    return p
end
local function line(r:Renderer,c:number,w:number,v:{number})
    r:drawPath(curve(v),Paint.with({style="stroke",color=c,thickness=w,cap="round",join="round"}))
end
local function fill(r:Renderer,c:number,p:Path)
    p:close()
    r:drawPath(p,Paint.with({color=c}))
end
local function poly(r:Renderer,c:number,v:{number})
    local p=Path.new()
    p:moveTo(V(v[1],v[2]))
    for i=3,#v,2 do p:lineTo(V(v[i],v[i+1])) end
    fill(r,c,p)
end
local function oval(r:Renderer,c:number,x:number,y:number,w:number,h:number)
    local a,b=w*.5523,h*.5523
    fill(r,c,curve({x-w,y,x-w,y-b,x-a,y-h,x,y-h,x+a,y-h,x+w,y-b,x+w,y,
        x+w,y+b,x+a,y+h,x,y+h,x-a,y+h,x-w,y+b,x-w,y}))
end
local function spark(r:Renderer,x:number,y:number,s:number,c:number)
    if s<.5 then return end
    push(r,x,y,0,s,s)
    fill(r,c,curve({0,-1,.12,-.17,.16,-.13,.82,0,.16,.13,.12,.17,0,1,
        -.12,.17,-.16,.13,-.82,0,-.16,-.13,-.12,-.17,0,-1}))
    r:restore()
end

local function butterfly(r:Renderer,x:number,y:number,q:number,color:number,scale:number)
    -- A hovering figure eight. The forewings close more quickly than the hindwings.
    local s=tau*q
    local flap=.5+.5*cos(24*s+sin(4*s))
    local lift=32*sin(2*s)+10*sin(5*s)
    local cx=x+64*sin(s)+10*sin(3*s)
    oval(r,0x33466139,cx,y+57,scale*(10+lift*.07),3)
    push(r,cx,y+lift+2*flap,-.27*cos(s)+.1*sin(2*s),scale,scale)
    for side=-1,1,2 do
        push(r,0,0,0,side*(.15+.85*flap),1)
        fill(r,0xff31275d,curve({0,0,3,-16,24,-22,20,-10,18,-4,15,-1,12,1,19,13,4,18,0,0}))
        fill(r,color,curve({2,0,5,-10,19,-18,17,-10,15,-4,9,-2,2,0}))
        oval(r,color,8,6,4,4)
        oval(r,white,13,-8,2.1,2.1)
        r:restore()
    end
    oval(r,0xff31275d,0,0,2.4,8)
    r:restore()
end
local function meadow(r:Renderer,q:number)
    -- Wind carries seed puffs across the flowers, then they settle.
    for i=1,21 do
        local u=(q+i*.381)%1
        local x=22+i*137%995+138*u
        local y=347+i*103%293-86*u+14*sin(tau*(2*u+i*.15))
        oval(r,fade(0xfffff8b9,.93*ramp(u)),x,y,2+i%3,2+i%3)
    end
    for i=1,3 do
        local u=(q+.06)%1
        local x=52+1080*u-i*27
        local y=116+76*sin(tau*u+.26)+i*15
        local tip=10*cos(tau*(u*10+.3*i))-5
        line(r,fade(0xff386e8c,ramp(u)),3,{x-14,y+tip,x-8,y+tip-3,x-3,y-3,x,y,
            x+3,y-3,x+8,y+tip-3,x+14,y+tip})
    end
    butterfly(r,257,461,q,0xffff9140,1.02)
    butterfly(r,851,474,q+.31,0xff72c4ff,1.13)
    butterfly(r,498,349,.5-q,0xffffcd3c,.72)
end

local function brook(r:Renderer,q:number)
    -- Current lines sit in the same local grid as the river in journey.svg.
    -- Move a short highlight along each curve, leaving the bridge clear.
    push(r,0,0,0,1200/1376,820/728)
    local bends={
        {473,257,422,280,475,292}, {459,269,437,278,456,286},
        {483,385,429,409,423,446}, {499,406,458,431,496,468},
        {444,461,451,497,522,509}, {492,473,519,499,585,503},
        {584,518,650,531,665,569}, {538,536,619,556,579,608},
        {635,576,668,586,703,579}
    }
    for i,v in bends do
        local u=(q*3+i*.381)%1
        local path:{number}={}
        for j=0,3 do
            local t=.69*u+.10*j
            local a,b,c=(1-t)^2,2*t*(1-t),t*t
            table.insert(path,a*v[1]+b*v[3]+c*v[5])
            table.insert(path,a*v[2]+b*v[4]+c*v[6])
        end
        line(r,fade(white,.58*ramp(u)),2.5,path)
    end
    r:restore()
end
local function forest(r:Renderer,q:number)
    brook(r,q)
    local colors={0xffc84720,0xffffda46,0xffe56725,0xffb23a26}
    for i=1,15 do
        local u=(q*(1+i%2)+i*.618)%1
        local x=28+i*153%973+119*u+27*sin(tau*(u*2+i*.56))
        local y=160+i*67%194+u*279+7*sin(5*tau*u)
        local s=(.42+i%5*.08)*ramp(u)
        if s>.01 then
            push(r,x,y,.8+1.2*sin(3*tau*u),s,s*(.62+.37*cos(4*tau*u)))
            fill(r,colors[1+i%4],curve({-13,0,-5,-11,5,-7,13,0,1,8,-4,11,-13,0}))
            line(r,0xff9c421e,1.65,{-14,2,-9,0,-4,1,5,-1})
            r:restore()
        end
    end
    spark(r,906,285,17*math.max(0,cos(tau*(q-.2)))^24,white)
    spark(r,1018,307,12*math.max(0,cos(tau*(q-.26)))^24,white)
    spark(r,213,292,11*math.max(0,cos(tau*(q-.71)))^22,white)
end

local function flag(r:Renderer,x:number,y:number,scale:number,t:number)
    -- Cloth is pinned to the pole. The tip lags the leading edge.
    local a,b=7*sin(t),9*sin(t-1.9)
    push(r,x,y,0,scale,scale)
    fill(r,0xfff14d4d,curve({3,-99,28,-110+a,42,-109+b,70,-98+b,
        60,-89+b,54,-77+b,53,-63+b,32,-74+a,20,-65+a,3,-60}))
    fill(r,0xffd63543,curve({3,-65,20,-71+a,32,-80+a,55,-69+b,
        54,-66+b,54,-64+b,53,-63+b,32,-74+a,20,-65+a,3,-60}))
    push(r,0,.54*a,.035*sin(t),1,1)
    poly(r,0xffffed9c,{12,-88,22,-82,30,-94,38,-82,48,-88,43,-73,17,-73})
    r:restore()
    r:restore()
end
local function peaks(r:Renderer,q:number)
    local s=q*tau
    flag(r,28,391,.93,s*5)
    flag(r,260,336,.91,s*5+1.1)
    flag(r,702,602,.79,s*5+2.9)
    flag(r,980,380,.86,s*5+3.8)
    for i=1,86 do
        local u=(q*(1+i%2)+i*.618)%1
        local x=(i*431+48*sin(i*71)+104*u+16*sin(tau*(2*u+i*.32)))%1200
        local y=60+615*u
        local size=1.5+i%4*.87
        local alpha=ramp(u)*math.min(1,x/20,(1200-x)/20)
        oval(r,fade(white,alpha*.86),x,y,size,size)
    end
    for i=0,3 do
        spark(r,({72,379,839,1105})[i+1],({303,532,468,278})[i+1],
            15*math.max(0,cos(s+i*1.7))^20,white)
    end
end

local function streak(r:Renderer,q:number,x:number,y:number)
    if q>=.18 then return end
    local u=q/.18
    local k=ramp(u)
    push(r,x-320*u,y+162*u,-.47,k,k)
    for i=1,8 do
        line(r,fade(0xffffecab,.075),10-i,{0,0,27,0,60,0,20*i,0})
    end
    spark(r,0,0,13,white)
    r:restore()
end
local function night(r:Renderer,q:number)
    streak(r,(q+.035)%1,1000,49)
    streak(r,(q+.58)%1,480,48)
    for i=1,48 do
        local x=41+i*167%1119
        local y=60+i*77%284
        local light=math.max(0,sin(tau*(q*(1+i%3)+i*.71)))^8
        spark(r,x,y,1+light*(6+i%6),0xfffff8c1)
    end
    -- Trace the two arms of the fork, then the skewer.
    local u=(q+.25)%1
    local a=math.clamp(u*4,0,1)
    local b=math.clamp((u-.33)*4,0,1)
    spark(r,231-111*a,227-119*a,16*ramp(a),white)
    spark(r,231+98*a,227-129*a,16*ramp(a),white)
    spark(r,621+245*b,252-61*b,16*ramp(b),white)
    for i=1,23 do
        local t=tau*(q+i*.713)
        local x=44+i*241%1110+28*sin(t)
        local y=371+i*85%292+23*cos(2*t)
        local glow=.5+.5*sin(t*3)
        oval(r,fade(0xffffcc50,glow*.22),x,y,10,10)
        oval(r,fade(0xffffe98a,glow*.6),x,y,6,6)
        oval(r,fade(white,glow),x,y,3,3)
    end
end

local function scene(r:Renderer,n:number,q:number)
    if n==1 then meadow(r,q)
    elseif n==2 then forest(r,q)
    elseif n==3 then peaks(r,q)
    else night(r,q) end
end
local function draw(self:Weather,r:Renderer)
    local t=if self.cue>=0 then self.cue else self.time
    local n=if self.chapter==0 then math.floor(t/8)%4+1 else self.chapter
    local q=(t%8)/8
    if self.matte then
        -- Offline export renders the same instant on black and white to recover
        -- antialiased transparency for the browser, including translucent glows.
        for i=0,1 do
            push(r,0,656*i,0,.8,.8)
            poly(r,if i==0 then 0xff000000 else white,{0,0,1200,0,1200,820,0,820})
            scene(r,n,q)
            r:restore()
        end
    else
        scene(r,n,q)
    end
end
local function advance(self:Weather,dt:number):boolean
    self.time=(self.time+dt)%32
    return true
end
return function():Node<Weather>
    return {time=0,chapter=0,cue=-1,matte=false,draw=draw,advance=advance}
end
