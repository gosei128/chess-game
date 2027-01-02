-- Simon on the board. One shared rig, two independent four-second loops.
type Simon = {time:number, review:Input<boolean>, cue:Input<number>}
local V = Vector.xy
local sin,cos,pi=math.sin,math.cos,math.pi
local ink,white=0xff60043e,0xffffffff
local blue,navy=0xff3584df,0xff2372c7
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
local function cubic(v:{number}):Path
    local p=Path.new()
    p:moveTo(V(v[1],v[2]))
    for i=3,#v,6 do p:cubicTo(V(v[i],v[i+1]),V(v[i+2],v[i+3]),V(v[i+4],v[i+5])) end
    return p
end
local function shape(r:Renderer,c:number,v:{number})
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
    r:drawPath(p,Paint.with({color=c}))
end
local function line(r:Renderer,c:number,v:{number},w:number)
    stroke(r,cubic(v),c,w)
end
local function poly(r:Renderer,c:number,v:{number})
    local p=Path.new()
    p:moveTo(V(v[1],v[2]))
    for i=3,#v,2 do p:lineTo(V(v[i],v[i+1])) end
    p:close()
    r:drawPath(p,Paint.with({color=c}))
end
local function oval(r:Renderer,c:number,x:number,y:number,a:number,b:number)
    local u,h=.552285*a,.552285*b
    shape(r,c,{x-a,y, x-a,y-h,x-u,y-b,x,y-b, x+u,y-b,x+a,y-h,x+a,y,
        x+a,y+h,x+u,y+b,x,y+b, x-u,y+b,x-a,y+h,x-a,y})
end

local cream,sage=0xfffff5dc,0xff90a779
local gold,orange,lemon=0xffffc400,0xffffa509,0xffffdf54
local rose,blush=0xfffb8081,0xffff6478
local function board(r:Renderer)
    local rim={166,619, 158,630,138,630,138,664, 138,693,135,713,158,732,
        225,784,322,872,377,908, 397,925,425,925,445,909,
        520,850,612,776,666,730, 688,712,682,686,682,662, 681,629,655,619,643,611}
    shape(r,0xff718c61,rim)
    local top={166,613, 221,568,334,477,384,447, 403,436,420,436,439,449,
        516,505,609,580,661,625, 686,645,683,671,661,693,
        591,752,492,833,438,871, 421,885,400,884,382,871,
        310,815,211,735,158,692, 135,673,130,640,166,613}
    shape(r,sage,top)
    r:save()
    local clip=cubic(top)
    clip:close()
    r:clipPath(clip)
    for row=0,3 do
        for col=0,3 do
            if (row+col)%2==1 then
                local x=410+(col-row)*70
                local y=439+(col+row)*55
                poly(r,cream,{x,y,x+70,y+55,x,y+110,x-70,y+55})
            end
        end
    end
    oval(r,0x302a3b23,508,527,204,94)
    r:restore()
end

-- Each piece has its origin at the contact point so a lift never moves its shadow.
local function piece(r:Renderer,kind:string,dark:boolean,x:number,y:number,s:number,angle:number?)
    local side=if dark then 0xff203341 else 0xffead6b1
    local face=if dark then 0xff354957 else 0xfffff2d5
    local mid=if dark then 0xff293b47 else 0xffe8d6b3
    local shine=if dark then 0xff4b6370 else 0xfffff5d9
    push(r,x,y,angle or 0,s,math.abs(s))
    oval(r,side,0,-13,30,18)
    poly(r,side,{-30,-22,30,-22,30,-13,-30,-13})
    oval(r,face,0,-22,30,18)
    if kind=="knight" then
        shape(r,mid,{-26,-26,-36,-58,-36,-110,-2,-110,15,-111,14,-94,35,-82,
            46,-72,38,-52,25,-57,18,-59,13,-64,9,-64,7,-50,20,-41,24,-25,
            21,-12,-19,-10,-26,-26})
        shape(r,mid,{0,-102,8,-111,15,-124,17,-113,20,-105,19,-95,18,-89})
        oval(r,side,6,-81,3.6,5)
        line(r,side,{-12,-67,-10,-59,2,-57,9,-64},3)
        shape(r,face,{-28,-83,-24,-104,-11,-108,2,-106,-9,-101,-18,-93,-28,-83})
    else
        shape(r,mid,{-21,-25,-24,-35,-12,-36,-14,-66,-6,-82,7,-82,14,-66,
            12,-33,25,-35,21,-25,14,-15,-13,-15,-21,-25})
        oval(r,face,0,-56,20,11)
        oval(r,mid,0,-62,20,11)
        if kind=="pawn" then
            oval(r,mid,0,-77,21,21)
            oval(r,shine,-7,-84,6,6)
        elseif kind=="bishop" then
            shape(r,mid,{-19,-77,-20,-94,-5,-100,0,-108,9,-96,21,-92,19,-77,16,-58,-15,-58,-19,-77})
            line(r,0xff9c9b72,{2,-82,3,-85,10,-94,13,-99},5)
            oval(r,face,0,-109,7,7)
        else
            local rook=kind=="rook"
            local h=if rook then -92 else -108
            shape(r,mid,{-17,-69,-17,-80,-27,h+20,-27,h,-16,h-14,16,h-14,27,h,
                27,h+15,17,-82,17,-69,8,-61,-8,-61,-17,-69})
            oval(r,face,0,h,27,14)
            for j=0,7 do
                local a=j*pi/4
                local px,py=22*cos(a),h+10*sin(a)
                if rook then
                    push(r,px,py,a*.14)
                    poly(r,mid,{-7,-7,7,-7,7,5,-7,5})
                    poly(r,shine,{-7,-7,4,-9,8,-5,-3,-3})
                    r:restore()
                else
                    oval(r,mid,px,py-4,7,8)
                end
            end
            if not rook then oval(r,shine,0,h-11,8,8) end
        end
    end
    r:restore()
end

local function chest(r:Renderer)
    poly(r,0xffaa6a3a,{179,440,254,393,289,452,207,487})
    poly(r,0xffce8b50,{179,437,255,393,288,442,209,486})
    poly(r,0xffa76534,{190,439,252,403,276,440,213,475})
    poly(r,0xff955329,{190,439,252,403,256,412,196,447})
    poly(r,0xffb67540,{215,478,282,442,330,478,257,539,216,511})
    poly(r,0xffdf9c59,{257,505,329,469,330,508,257,539})
    poly(r,0xff854c27,{215,477,282,444,325,472,256,505})
    piece(r,"pawn",false,268,490,.48,.62)
    piece(r,"pawn",true,278,517,.53,-.74)
    poly(r,0xffb67540,{215,477,257,505,257,539,216,511})
    poly(r,0xffd79353,{257,505,329,468,330,506,257,539})
    piece(r,"queen",true,231,525,.41,-1.86)
end

local function crown(r:Renderer,sway:number)
    pivot(r,500,282,sway)
    shape(r,orange,{406,143,403,130,437,120,453,119,468,117,462,141,468,150,
        480,149,490,149,498,149,501,140,497,114,515,118,538,121,560,121,558,136,
        558,146,556,152,555,157,564,159,574,162,582,164,587,154,585,134,601,140,
        620,147,645,164,638,179,626,215,612,262,604,281,577,320,430,300,417,262})
    shape(r,gold,{405,142,417,150,431,148,437,160,438,177,441,184,442,192,
        451,196,462,198,471,198,475,187,474,156,488,159,503,161,532,161,540,167,
        549,171,536,194,539,209,555,212,575,208,581,207,586,192,590,176,597,174,
        607,172,630,170,640,165,632,198,619,234,612,257,580,294,435,282,415,244})
    line(r,lemon,{409,141,413,129,440,125,454,123},8)
    line(r,lemon,{409,141,416,152,434,148,435,161,438,174,436,192,441,194,
        451,198,459,200,469,201},9)
    line(r,lemon,{484,164,501,166,527,167,538,171},9)
    line(r,lemon,{543,213,557,214,577,212,583,211,588,204,591,186,596,179,
        600,177,625,176,634,167,638,162,614,148,599,144},9)
    line(r,lemon,{511,121,526,121,545,126,553,128},7)
    push(r,499,237,.15)
    shape(r,0xff37d2b8,{-19,3,-23,-1,-21,-4,-16,-8,-10,-12,-3,-21,1,-21,
        6,-21,16,-8,20,-4,23,0,18,5,15,8,9,13,4,21,0,21,-4,21,-15,7,-19,3})
    r:restore()
    r:restore()
end

local function body(r:Renderer,s:number)
    push(r,699,480,.09*sin(2*s))
    shape(r,blue,{0,-8,42,-4,95,15,100,45,102,75,69,77,52,64,46,59,64,55,59,46,
        41,52,18,59,0,54})
    poly(r,pink,{17,9,75,30,63,52,10,39})
    r:restore()
    shape(r,blue,{494,382,655,217,802,388,730,508,770,584,642,620,597,582,
        514,551,474,457,494,382})
    shape(r,0xff1a65ba,{635,328,740,370,716,468,691,503,708,522,708,538,704,555,
        694,518,671,489,652,467,704,429,665,349,635,328})
    line(r,0xff165cb6,{708,553,718,545,729,526,732,517},4)
end

local function drop(r:Renderer,x:number,y:number,a:number,k:number)
    if k<.01 then return end
    push(r,x,y,a,k,k)
    shape(r,0xffa7e0fa,{0,0,-9,-18,-17,-39,0,-39,16,-39,11,-17,0,0})
    r:restore()
end

local function face(r:Renderer,s:number,review:boolean,look:number)
    local blink=1-.97*beat(s,4.30,4.54,4.78)
    oval(r,pink,374,371,29,32)
    shape(r,ink,{365,352,342,259,417,219,501,239,604,243,680,258,655,374,
        635,449,646,523,579,568,525,608,415,598,379,525,347,466,360,430,365,352})
    oval(r,pink,637,414,32,32)
    shape(r,ink,{617,372,642,368,631,418,626,454,624,476,599,454,593,436})
    shape(r,pink,{370,418,372,366,370,322,416,303,470,339,494,337,558,331,
        588,330,600,363,613,389,605,490,578,522,531,534,
        520,594,460,540,430,543,406,544,400,520,402,501,380,481,368,446,370,418})
    crown(r,.035*sin(2*s-.4))
    shape(r,ink,{430,298,446,245,533,268,519,323,508,374,433,345,460,311,449,314,437,307,430,298})
    line(r,0xff480331,{452,319,457,291,498,302,484,325},7)
    push(r,571,467,-.4)
    oval(r,blush,0,0,22,14)
    r:restore()
    oval(r,blush,386,417,16,14)
    line(r,rose,{497,355,495,364,496,368,500,373},5)
    if review then
        line(r,ink,{392,338,414,325,429,330,442,348},22)
        line(r,ink,{503,398,520,403,534,401,548,391},22)
        line(r,0xffe87074,{514,421,505,425,500,430,498,437,511,430,532,429,546,433},7)
        oval(r,white,405,414,35,51*blink)
        oval(r,ink,400+look*6,423,17,23*blink)
        line(r,0xffbc4961,{452,504,458,494,469,496,480,508},7)
        shape(r,ink,{425,522,460,503,476,540,530,533,508,579,431,559,425,522})
    else
        line(r,ink,{398,348,413,350,425,346,436,336},22)
        line(r,ink,{519,358,529,372,541,381,556,382},22)
        oval(r,white,416,403,31,42*blink)
        oval(r,white,519,427,38,40*blink)
        oval(r,ink,413+look*11,403+23*blink,5.5,6*blink)
        oval(r,ink,507+look*11,427+20*blink,5.5,6*blink)
        pivot(r,465,478,0,1,1+.09*sin(4*s))
        shape(r,0xff940854,{412,507,418,441,524,466,521,531,519,579,477,526,444,532,418,536,410,528,412,507})
        shape(r,0xfffc3171,{459,534,469,512,493,507,519,519,530,584,480,531,459,534})
        shape(r,white,{428,470,442,473,470,485,486,498,454,504,427,494,428,470})
        r:restore()
        drop(r,590,389+9*sin(2*s),pi,.85)
    end
    pivot(r,452,454,.035*sin(2*s+.6))
    shape(r,ink,{454,447,422,435,405,452,391,434,383,421,369,435,376,452,
        382,479,433,490,453,474,477,505,532,518,542,488,549,467,525,458,525,473,
        506,485,491,444,454,447})
    oval(r,blush,455,443,22,14)
    r:restore()
end

local function sleeve(r:Renderer,x:number,y:number,left:boolean)
    if left then
        line(r,navy,{461,446,422,445,x+52,y-67,x,y},105)
        line(r,blue,{461,431,425,428,x+47,y-74,x,y-11},104)
    else
        line(r,navy,{633,427,687,502,644,584,x,y},118)
        line(r,blue,{637,421,685,481,648,576,x,y-9},121)
    end
end

local function hand(r:Renderer,x:number,y:number,left:boolean,open:number)
    if not left then
        push(r,x,y)
        shape(r,pink,{-35,-34,2,-45,40,-33,44,-4,47,12,40,31,28,40,
            14,56,7,40,10,34,-1,54,-17,42,-11,29,-22,45,-36,33,-27,17,
            -22,8,-10,-6,-10,-12,-21,-18,-31,8,-42,4,-56,-3,-37,-19,-36,-21,
            -61,-24,-49,-35,-35,-34})
        line(r,rose,{11,34,15,27,18,21,21,20},3)
        line(r,rose,{-10,29,-7,23,-4,18,0,15},3)
        line(r,rose,{-37,-20,-30,-24,-23,-27,-15,-26},3)
        r:restore()
        return
    end
    push(r,x,y,.28)
    shape(r,pink,{-58,27,-35,-4,-46,-37,-5,-46,44,-57,64,-7,53,14,48,25,36,21,32,-6,
        10,-14,-3,16,-13,31,-20,42,-33,33,-34,28,-55,52,-71,41,-58,27})
    line(r,pink,{-31,3,-38,18,-29,31,-14,32},22)
    line(r,rose,{-32,5,-34,14,-31,24,-28,26},3)
    line(r,pink,{-12,2,-17,19,-9,29,10-open*9,33},24)
    line(r,rose,{-14,4,-17,20,-10,26,-6,28},3)
    r:restore()
end

-- Lift first, travel horizontally, then land. Fingers settle a beat after the foot.
local function arrange(r:Renderer,t:number,s:number)
    local a=key(t,{0,0,.14,0,.72,1,1.92,1,2.55,0,4,0})
    local b=key(t,{0,0,1,0,1.57,1,2.9,1,3.5,0,4,0})
    local u=beat(t,.04,.39,.81)+beat(t,1.82,2.22,2.64)
    local v=beat(t,.88,1.25,1.66)+beat(t,2.79,3.18,3.62)
    local x,y=338-65*a,664-54*a
    local xx,yy=554+65*b,724-55*b
    local lift,high=u*42,v*39
    local tilt=-.14+.23*a+.06*sin(2*pi*a)
    local hx,hy=x+108*sin(tilt)-19,y-111*math.cos(tilt)-lift
    local gx,gy=xx+35,yy-86-high
    sleeve(r,hx+14,hy-15,true)
    sleeve(r,gx+8,gy-11,false)
    local look=key(t,{0,-1,.57,-1,.85,1,1.5,1,1.78,-1,2.42,-1,2.75,1,3.45,1,3.83,-1})
    push(r,look*9,5*sin(2*s)-8*(u+v))
    pivot(r,509,412,.045*look+.023*sin(4*s))
    face(r,s,false,look)
    r:restore()
    r:restore()
    for i=0,3 do
        local f=(t+i*.51)%1
        local right=i>=2
        local dir=if right then 1 else -1
        local row=i%2
        drop(r,(if right then 666 else 334)+dir*32*f,311+row*42-19*f+(if right then -31 else 0),
            dir*(1.04+.44*row),math.max(0,sin(pi*f))*(1+row*.22))
    end
    oval(r,0x28273320,x+3,y+4,28-8*u,14-4*u)
    oval(r,0x28273320,xx+3,yy+4,28-8*v,14-4*v)
    piece(r,"queen",false,x,y-lift,.99,tilt)
    piece(r,"knight",true,xx,yy-high,-1,0)
    hand(r,hx,hy,true,1-u)
    hand(r,gx,gy,false,1-v)
end

local function arrow(r:Renderer,t:number)
    local progress=key(t,{0,1,.38,1,.64,0,1.18,0,2.27,1,4,1})
    for i=0,4 do
        local a=i/5
        local b=a+.11
        local k=ease((progress-a)*8)
        if k>.01 then
            local x,y=375+79*a,620-14*sin(pi*a)
            local xx,yy=375+79*b,620-14*sin(pi*b)
            line(r,cream,{x,y,x,y,xx,yy,xx,yy},5*k)
        end
    end
    if progress>.91 then
        line(r,cream,{441,621,446,621,451,621,455,621,455,617,454,614,453,611},5)
    end
end

local function reviewPose(r:Renderer,t:number,s:number)
    local scan=key(t,{0,0,.62,-1,1.12,-1,2.28,1,2.92,1,3.64,0,4,0})
    local dx,dy=18*scan,7*sin(2*s)
    local tilt=.10*sin(s)
    local cx,cy=400+dx,418+dy
    local hx,hy=cx-98*cos(tilt)-95*sin(tilt),cy-98*sin(tilt)+95*cos(tilt)
    sleeve(r,hx+12,hy-9,true)
    push(r,8+dx*.48,dy*.46)
    pivot(r,492,416,.028*scan)
    face(r,s,true,scan)
    r:restore()
    r:restore()
    -- Chin supported by the near hand, with the index finger following the beard.
    push(r,0,dy*.38)
    shape(r,navy,{498,550,579,527,666,593,675,570,681,678,595,659,518,635,495,625,488,576,498,550})
    shape(r,blue,{508,556,563,528,606,575,667,559,663,683,599,658,518,632,502,614,494,569,508,556})
    line(r,0xff1865b9,{516,553,554,552,589,559,611,573},5)
    shape(r,pink,{492,539,487,510,532,493,525,533,523,546,545,573,525,601,
        515,628,438,609,451,580,446,575,442,569,450,559,403,548,413,518,443,525,
        461,530,478,541,492,539})
    line(r,rose,{490,536,490,518,509,506,520,515},4)
    r:restore()

    -- Loupe. The iris moves relative to the rim, with the highlight on the glass.
    push(r,cx,cy,tilt)
    line(r,orange,{-47,45,-62,62,-88,87,-110,110},25)
    line(r,0xffd68d00,{-57,57,-65,65,-82,82,-108,108},29)
    oval(r,0xfffda705,3,1,70,68)
    oval(r,gold,0,0,68,68)
    oval(r,0xffe8f9fb,0,0,55,55)
    shape(r,0xfff3ccd2,{-54,-6,-48,-34,-36,-45,-17,-51,-39,-30,-27,21,-9,54,-34,49,-59,31,-54,-6})
    local blink=1-.97*beat(s,4.30,4.54,4.78)
    push(r,6+scan*12,11+6*cos(2*s),-tilt,1,blink)
    oval(r,0xff4c6374,0,0,19,25)
    oval(r,white,-10,-12,7,9)
    r:restore()
    line(r,0xbbffffff,{-46,-15,-42,-29,-34,-36,-19,-42},8)
    line(r,lemon,{-49,-39,-24,-72,19,-73,44,-47},5)
    push(r,-96,95,-.04)
    shape(r,pink,{-38,10,-44,-14,-14,-43,0,-39,13,-34,37,-14,38,-3,42,8,37,15,29,19,
        28,28,22,33,12,33,2,54,-36,38,-38,10})
    line(r,rose,{8,-12,11,-5,20,2,30,4},4)
    line(r,rose,{-11,9,-5,18,5,24,14,24},4)
    r:restore()
    r:restore()
end

local function scene(r:Renderer,t:number,review:boolean)
    local s=t*pi/2
    push(r,-100,-84)
    chest(r)
    board(r)
    body(r,s)
    if review then
        arrow(r,t)
        piece(r,"knight",true,205,676,1)
        piece(r,"queen",true,340,676,.95)
        reviewPose(r,t,s)
    else
        piece(r,"rook",true,204,679,1)
        arrange(r,t,s)
    end
    piece(r,"pawn",true,479,679,.85)
    piece(r,"pawn",false,266,734,.85)
    piece(r,"bishop",false,411,737,.98)
    piece(r,"pawn",true,338,788,.91)
    piece(r,"pawn",false,486,787,.85)
    piece(r,"rook",false,411,854,1)
    r:restore()
end

local function draw(self:Simon,r:Renderer)
    local t=if self.cue>=0 then self.cue%4 else self.time
    scene(r,t,self.review)
end
local function advance(self:Simon,dt:number):boolean
    self.time=(self.time+dt)%4
    return true
end
return function():Node<Simon>
    return {time=0,review=false,cue=-1,draw=draw,advance=advance}
end

