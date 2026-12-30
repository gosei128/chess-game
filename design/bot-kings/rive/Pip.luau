-- Pip presents a chess king. Coordinates use a 400-unit square.
type Bot = {time:number, backdrop:Input<boolean>}
local V = Vector.xy
local sin, cos, pi = math.sin, math.cos, math.pi
local ink, white = 0xff21142d, 0xfffffdfa
local hair, dark = 0xff493041, 0xff301d35
local skin, shade, blush = 0xffffa778, 0xffe37056, 0xffff786d
local pink, rose, gold, amber = 0xffff83bb, 0xffe33a80, 0xffffd73c, 0xfff48b18
local function group(r:Renderer,x:number,y:number,s:number,a:number?,sy:number?)
    local angle, h = a or 0, sy or s
    r:save()
    r:transform(Mat2D.values(s*cos(angle),s*sin(angle),-h*sin(angle),h*cos(angle),x,y))
end
local function paint(r:Renderer,p:Path,c:number,w:number?)
    r:drawPath(p,Paint.with({color=c}))
    if w then
        r:drawPath(p,Paint.with({style="stroke",join="round",cap="round",color=ink,thickness=w}))
    end
end
local function polygon(v:{number}):Path
    local p=Path.new()
    p:moveTo(V(v[1],v[2]))
    for i=3,#v,2 do p:lineTo(V(v[i],v[i+1])) end
    p:close()
    return p
end
local function poly(r:Renderer,c:number,v:{number},w:number?)
    paint(r,polygon(v),c,w)
end
local function spline(v:{number}):Path
    local p=Path.new()
    p:moveTo(V(v[1],v[2]))
    for i=3,#v,6 do p:cubicTo(V(v[i],v[i+1]),V(v[i+2],v[i+3]),V(v[i+4],v[i+5])) end
    return p
end
local function curve(r:Renderer,c:number,v:{number},w:number?)
    local p=spline(v)
    p:close()
    paint(r,p,c,w)
end
local function line(r:Renderer,c:number,v:{number},w:number)
    r:drawPath(spline(v),Paint.with({color=c,style="stroke",cap="round",join="round",thickness=w}))
end
local function oval(r:Renderer,c:number,x:number,y:number,a:number,b:number,w:number?)
    local u,h=.552285*a,.552285*b
    curve(r,c,{x-a,y, x-a,y-h,x-u,y-b,x,y-b, x+u,y-b,x+a,y-h,x+a,y,
        x+a,y+h,x+u,y+b,x,y+b, x-u,y+b,x-a,y+h,x-a,y},w)
end
local function star(r:Renderer,x:number,y:number,s:number,c:number)
    if s<.1 then return end
    group(r,x,y,s)
    curve(r,c,{0,-1, .08,-.31,.15,-.12,.8,0, .15,.12,.08,.31,0,1,
        -.08,.31,-.15,.12,-.8,0, -.15,-.12,-.08,-.31,0,-1})
    r:restore()
end
local function pulse(t:number,start:number,duration:number):number
    local u=math.clamp((t-start)/duration,0,1)
    return sin(pi*u)^2
end


local function sky(r:Renderer,a:number)
    poly(r,0xff5551da,{0,0,400,0,400,400,0,400})
    group(r,189,203,1,.048*sin(a))
    for j=0,13 do
        local angle=j*pi/7
        poly(r,0xff696af5,{0,0,320*cos(angle),320*sin(angle),320*cos(angle+.21),320*sin(angle+.21)})
    end
    r:restore()
    star(r,36,61,15+4*sin(2*a),white)
    star(r,57,41,7+3*cos(2*a),gold)
    star(r,329,78,19+5*sin(3*a),gold)
    star(r,357,98,8+3*cos(2*a),white)
    star(r,22,238,12+5*cos(3*a),white)
    star(r,350,356,16+5*sin(2*a),white)
    oval(r,0xff3933ac,179,373,108,12)
end

local function body(r:Renderer)
    -- Little rounded tee, with both sleeves behind the hands.
    curve(r,rose,{53,319,63,276,112,254,171,256,236,251,260,278,303,299,
        314,306,309,343,285,351,273,354,262,349,251,344,
        254,364,248,373,226,374,196,377,146,377,119,373,
        99,371,97,359,99,345,81,360,57,343,53,319},9)
    curve(r,pink,{60,311,98,261,217,241,294,302,292,319,278,332,264,330,
        250,328,241,318,234,313,237,331,236,351,224,355,
        190,364,142,358,120,356,104,355,115,328,106,311,94,324,77,330,60,311})
    line(r,ink,{97,346,105,338,107,330,108,319},7)
    line(r,ink,{253,348,247,341,245,329,245,324},7)
    oval(r,rose,168,280,55,33,6)
    oval(r,shade,168,279,42,24,5)
    -- Four checker squares on the chest.
    for i=0,1 do
        for j=0,1 do
            local x,y=155+15*i,323+15*j
            poly(r,if i==j then ink else white,{x,y,x+15,y,x+15,y+15,x,y+15})
        end
    end
end

local function thumb(r:Renderer,lift:number)
    group(r,71,306-9*lift,1,-.12-.14*lift)
    curve(r,shade,{-39,-7,-41,-24,-29,-28,-23,-36,-20,-45,-25,-62,-11,-64,
        4,-68,15,-47,10,-27,32,-29,41,-18,39,0,38,28,23,42,-7,38,
        -32,35,-44,22,-39,-7},8)
    curve(r,skin,{-35,-7,-36,-24,-21,-25,-18,-37,-16,-50,-18,-59,-10,-60,
        1,-63,8,-47,5,-24,25,-25,34,-13,34,-3,
        34,12,20,24,0,23,-22,22,-37,12,-35,-7})
    line(r,ink,{15,-25,-9,-24,-11,-5,4,0},6)
    line(r,ink,{4,0,9,2,13,1,17,1},6)
    r:restore()
end

local function king(r:Renderer,glint:number)
    -- A wide cross and a single flared foot keep the silhouette readable.
    poly(r,gold,{-10,-129,10,-129,10,-117,22,-117,22,-100,10,-100,10,-82,
        -10,-82,-10,-100,-22,-100,-22,-117,-10,-117},7)
    curve(r,amber,{-35,-82,-39,-95,-31,-98,-19,-96,-6,-94,6,-94,19,-96,
        31,-98,39,-95,35,-82,33,-73,23,-65,19,-58,
        13,-43,27,-31,35,-20,26,-12,-26,-12,-35,-20,-23,-35,-13,-41,-19,-58,
        -23,-65,-33,-73,-35,-82},8)
    curve(r,gold,{-31,-84,-34,-96,-17,-88,2,-90,9,-90,17,-91,23,-92,
        20,-79,6,-68,4,-59,1,-49,8,-34,19,-25,-1,-24,-17,-23,-27,-24,
        -14,-40,-8,-48,-16,-62,-20,-68,-29,-75,-31,-84})
    line(r,white,{-22,-84,-22,-81,-20,-78,-17,-75},5)
    line(r,ink,{-22,-58,-9,-56,9,-56,22,-58},11)
    line(r,gold,{-22,-59,-9,-57,9,-57,22,-59},5)
    curve(r,amber,{-42,-12,-41,-25,-32,-27,-23,-27,1,-27,11,-27,25,-27,
        35,-27,43,-24,43,-11,43,-1,38,1,31,1,5,1,-10,1,-31,1,
        -39,1,-43,-3,-42,-12},8)
    curve(r,gold,{-38,-10,-37,-23,-30,-23,-17,-23,0,-23,15,-23,25,-23,
        25,-12,16,-9,5,-9,-12,-9,-22,-9,-38,-10})
    line(r,white,{-28,-16,-26,-17,-23,-17,-20,-17},4)
    star(r,26,-90,23*glint,white)
end

local function present(r:Renderer,lift:number)
    group(r,321,296-33*lift,1,.055-.10*lift)
    curve(r,shade,{-41,-8,-58,-14,-59,-39,-73,-38,-91,-38,-87,-12,-79,4,
        -74,27,-54,42,-27,41,9,41,31,34,40,16,55,-11,39,-18,18,-14},8)
    curve(r,skin,{-72,-4,-83,-16,-82,-33,-73,-34,-65,-36,-61,-5,-43,-4,
        -28,1,27,-12,35,-9,46,-6,38,10,22,17,1,27,-49,35,-72,-4})
    king(r,lift)
    -- Thumb wraps over the edge of the pedestal.
    curve(r,skin,{-57,7,-62,-9,-43,-27,-27,-22,-13,-19,-15,-6,-24,4,-33,14,-53,18,-57,7},7)
    r:restore()
end

local function eye(r:Renderer,side:number,look:number,raise:number)
    local x=side*46
    oval(r,white,x,146,32,36,6)
    oval(r,ink,x+look,149,23,29)
    oval(r,0xff70404a,x+look,163,14,10)
    oval(r,white,x+look-7,136,9,10)
    oval(r,white,x+look+9,148,4,4)
    group(r,x,96-raise,side,.10*side,1)
    curve(r,hair,{-26,1,-22,-12,-2,-17,14,-12,28,-8,32,4,24,9,
        16,14,8,6,-5,9,-18,12,-29,11,-26,1},5)
    r:restore()
end

local function smile(r:Renderer,joy:number)
    group(r,0,204,1,0,1+.11*joy)
    curve(r,ink,{-72,-14,-40,-5,40,-5,72,-14,70,27,40,64,0,64,
        -40,64,-70,27,-72,-14},5)
    curve(r,0xfffc4877,{-40,43,-33,25,-10,25,0,34,10,25,33,25,40,43,23,64,-23,64,-40,43})
    -- Just two big teeth with daylight between them.
    for side=-1,1,2 do
        group(r,0,0,side,0,1)
        curve(r,white,{5,-7,19,-7,37,-9,49,-10,47,8,44,18,33,19,
            24,20,7,21,6,14,5,9,5,0,5,-7})
        r:restore()
    end
    r:restore()
    -- Rounded moustache lobes leave both corners of the grin visible.
    curve(r,hair,{-47,192,-47,175,-18,171,0,178,18,171,47,175,47,192,
        47,210,18,205,0,198,-18,205,-47,210,-47,192},6)
    oval(r,shade,0,175,16,15,4)
    oval(r,skin,-2,171,13,10)
end

local function head(r:Renderer,joy:number,look:number)
    -- A single puff on top and two round side tufts.
    oval(r,dark,-77,116,55,63,9)
    oval(r,dark,77,116,55,63,9)
    for side=-1,1,2 do
        oval(r,skin,side*117,178,25,27,8)
        oval(r,shade,side*119,178,12,13)
    end
    curve(r,shade,{-116,160,-116,80,-65,49,0,49,65,49,116,80,116,160,
        116,247,75,291,0,291,-75,291,-116,247,-116,160},9)
    curve(r,skin,{-112,159,-112,91,-77,63,-6,63,67,63,106,93,106,155,
        106,231,60,277,-12,277,-86,277,-112,221,-112,159})
    for side=-1,1,2 do
        oval(r,blush,side*85,189,18,11)
        eye(r,side,look,joy*(if side==1 then 9 else 5))
    end
    smile(r,joy)
    curve(r,hair,{-112,152,-134,142,-147,75,-94,59,-90,25,-53,9,-17,22,
        7,30,13,42,54,43,114,43,143,92,114,150,103,148,104,119,94,102,
        81,76,44,79,16,69,-26,90,-78,57,-94,104,-101,125,-98,152,-112,152},9)
    curve(r,dark,{-108,146,-122,136,-132,101,-118,82,-112,106,-100,88,-88,80,
        -65,61,-30,73,-3,60,32,44,44,60,69,61,97,62,114,87,114,121,
        102,77,50,75,15,64,-28,84,-73,56,-96,101,-105,118,-99,142,-108,146})
end

local function draw(self:Bot,r:Renderer)
    local t=self.time
    local phase=t*pi/2
    local joy=pulse(t,.60,1.16)
    local lift=math.min(1,1.26*pulse(t,.38,1.95))
    local nod=pulse(t,2.55,.57)
    local look=8*pulse(t,.32,1.42)
    group(r,0,0,2)
    if self.backdrop then sky(r,phase) end
    body(r)
    group(r,163,173+3*sin(phase*2)-9*joy+5*nod,1,-.055+.107*joy-.043*nod)
    group(r,0,-173,1)
    head(r,joy,look)
    r:restore()
    r:restore()
    present(r,lift)
    thumb(r,nod+.22*joy)
    r:restore()
end
local function advance(self:Bot,dt:number):boolean
    self.time=(self.time+dt)%4
    return true
end
return function():Node<Bot>
    return {time=0,backdrop=true,advance=advance,draw=draw}
end
