-- Both treatments share the board move and release beat with Volt.
local stage = require("Stage")
local group,fade,rect,poly=stage.group,stage.fade,stage.rect,stage.poly
local curve,oval,glow,spark=stage.curve,stage.oval,stage.glow,stage.spark
local ramp,ease,out=stage.ramp,stage.ease,stage.out
local sin,cos,pi=math.sin,math.cos,math.pi
local V=Vector.xy
local white=0xfffffcf6
local ink=0xff171334
local function stroke(r:Renderer, col:number, w:number, coords:{number})
    local p=Path.new()
    p:moveTo(V(coords[1],coords[2]))
    for i=3,#coords,2 do p:lineTo(V(coords[i],coords[i+1])) end
    r:drawPath(p,Paint.with({style="stroke",thickness=w,cap="round",join="round",color=col}))
end

local function arc(r:Renderer,c:number,points:{number},size:number)
    stroke(r,c%0x1000000+0x36000000,size*4,points)
    stroke(r,c,size*1.75,points)
    stroke(r,white,size*.55,points)
end

local function streaks(r:Renderer,t:number,level:number)
    fade(r,level)
    for i=1,35 do
        local y=(i*157)%680-68
        local x=1130-(i*241+t*(1400+170*(i%7)))%1650
        local l=140+i%5*80
        poly(r,if i%3==0 then 0x72eeedff else 0x3ab2adff,{x,y,x+l,y-l*.109,x+l*.7,y+1+i%6-l*.077})
    end
    r:restore()
end

-- Draw the portrait around the eye. The initial push-in and the recoil
-- therefore preserve the gaze even while the horse rears or ducks.
local function anime(r:Renderer,t:number,bad:boolean)
    local power=if bad then 0xffff536e else 0xffb496ff
    local mid=if bad then 0xffb82f55 else 0xff6e51da
    local dark=if bad then 0xff641e47 else 0xff37287c
    local accent=if bad then 0xffffbc8a else 0xff84efff
    local shell=if bad then 0xffdec0d2 else 0xffcccef8
    local shade=if bad then 0xffa9678e else 0xff8484cc
    local windup=ease(ramp(t,.79,1.27))
    local surge=out(ramp(t,1.26,1.55))
    local fadeout=ease(ramp(t,1.72,2.18))
    local recoil=sin(pi*ramp(t,1.29,1.66))
    local sc=1.86+.92*windup-1.83*surge+.036*fadeout-.14*(if bad then ease(ramp(t,1.31,1.77)) else 0)
    local strike=if bad then 0 else surge
    local sink=if bad then ease(ramp(t,1.31,1.77)) else 0
    rect(r,0xff0b0c26,0,0,960,540)
    glow(r,mid,430,237,590)
    glow(r,power,341,240,295+94*surge)
    streaks(r,t,.6)
    for i=0,1 do
        local f=i*715
        local w=31*sin(t*22+i)
        arc(r,power,{f-93,560,f+46+w,342,f+21,344,f+102,198+w,f+94,214+w,f+181,-30},3)
    end
    group(r,505-82*windup-127*strike+54*recoil+68*sink,264-38*surge+33*sink-12*strike,sc,
        -.14+.095*windup+.14*strike-.161*sink)
    -- Secondary motion travels through the mane rather than moving every lock in sync.
    for j=7,0,-1 do
        local phase=8.6*t-j*.91
        local w=42*sin(phase)
        local h=38*sin(phase+1.6)
        local endY=w+85*sink-48*surge
        group(r,69+j*11,-92+j*54,1,.10*sin(phase*.8))
        curve(r,ink,{0,-24,166,-91+w,232,74+h,609,endY-68,395,56+w,312,85,241,70,409,108,475,67,566,58,406,167,131,189,-12,46})
        curve(r,if j%2==1 then dark else mid,{4,-17,181,-87+w,186,81+h,570,endY-54,310,84,247,76,103,30,167,111,288,121,445,92,234,166,124,140,-10,18})
        curve(r,power,{8,-7,126,-88+w,275,114+h,558,endY-49,310,96,202,4,8,-7})
        curve(r,accent,{104,-21,203,-12,277,66+h,581,endY-75,335,60+h,212,1,104,-21})
        r:restore()
    end
    -- Neck and chest.
    curve(r,ink,{5,15,105,-166,259,34,248,168,244,259,351,351,477,426,352,450,66,445,-77,438,-8,278,119,197,5,15})
    curve(r,shell,{14,32,153,-125,230,42,239,174,246,269,333,347,453,428,307,441,65,437,-58,432,47,231,128,195,14,32})
    curve(r,shade,{66,279,157,167,139,66,101,17,273,39,172,224,311,332,203,306,198,214,198,166,170,277,86,260,39,376})
    curve(r,white,{-42,420,1,254,151,231,112,56,192,193,49,271,-42,420})
    curve(r,ink,{28,279,169,285,244,216,267,194,267,238,302,265,322,302,234,361,99,339,-25,363})
    curve(r,mid,{27,298,153,293,220,259,266,222,245,265,121,324,27,298})
    -- Ears and the profile of the face.
    group(r,0,0,1,.1*windup-.12*sink)
    curve(r,ink,{-40,-76,-93,-140,-54,-162,-97,-213,-11,-202,8,-123,15,-64})
    curve(r,shell,{-35,-91,-73,-154,-56,-170,-82,-201,-16,-178,-12,-121,5,-76})
    curve(r,ink,{-49,-75,14,-142,134,-121,164,-55,184,-4,171,59,125,102,86,141,20,95,-72,132,-146,154,-153,222,-224,194,-262,175,-288,132,-263,107,-229,74,-118,66,-86,-16,-72,-51,-67,-59,-49,-75})
    curve(r,shell,{-44,-72,15,-132,129,-110,157,-49,181,19,148,59,121,93,70,135,-10,86,-88,128,-150,160,-169,211,-220,185,-263,160,-273,129,-256,112,-217,84,-118,71,-78,-13,-65,-44,-58,-60,-44,-72})
    curve(r,white,{-229,100,-144,76,-98,47,-64,-22,-11,-98,78,-105,149,-31,108,-38,110,-6,155,20,152,71,82,101,48,71,-18,63,-78,96,-151,115,-183,121,-180,142,-200,124,-218,110,-234,123,-229,100})
    curve(r,shade,{-221,176,-175,182,-153,140,-83,120,6,79,70,127,149,61,126,130,-17,99,-73,126,-154,157,-172,202,-221,176})
    curve(r,ink,{-243,131,-233,108,-211,109,-204,124,-221,117,-212,133,-243,131})
    curve(r,ink,{-255,151,-221,183,-196,151,-168,149,-209,169,-220,192,-255,151})
    curve(r,shade,{-89,60,-72,37,-49,20,-23,22,-29,28,-38,36,-44,44,1,45,52,16,81,-5,49,43,2,61,-23,57,6,53,25,45,34,36,12,48,-30,56,-56,50,-49,38,-65,48,-89,60})
    -- Ear, windswept fringe and two-tone locks.
    curve(r,ink,{60,-72,65,-145,154,-163,162,-205,195,-134,145,-76,98,-51})
    curve(r,white,{68,-81,90,-145,148,-142,159,-186,177,-131,143,-88,98,-66})
    curve(r,mid,{86,-78,117,-128,138,-119,156,-160,144,-111,128,-96,86,-78})
    curve(r,ink,{108,-73,27,-187,-79,-51,-181,-61,-139,-39,-100,-37,-70,-42,-132,-23,-140,25,-213,33,-87,56,-61,-20,32,-37,49,-30,64,-19,72,-22,42,-43,95,-70,108,-73})
    curve(r,mid,{87,-76,2,-159,-89,-41,-166,-57,-83,-28,-43,-80,11,-75,-90,-56,-114,21,-191,32,-90,34,-57,-37,60,-48})
    curve(r,power,{-174,27,-88,17,-72,-62,62,-66,-63,-50,-71,8,-174,27})
    curve(r,accent,{-136,-53,-46,-49,-2,-140,75,-93,5,-127,-48,-42,-136,-53})
    -- A separate lock lifts away from the brow just before release.
    group(r,72,-86,1,-.11+.11*sin(t*8))
    curve(r,ink,{0,0,-92,-86,-140,61,-237,5,-193,96,-97,12,-65,21,-117,28,-132,98,-177,109,-77,111,-87,35,0,0})
    curve(r,mid,{-9,2,-91,-68,-155,57,-221,20,-146,87,-110,-1,-9,2})
    curve(r,power,{-8,2,-97,-48,-158,64,-215,27,-144,74,-106,-24,-8,2})
    curve(r,power,{-31,14,-121,40,-90,71,-156,99,-80,85,-91,42,-31,14})
    r:restore()
    -- Arrow-shaped lid, iris and moving reflection.
    local shut=if bad then sink else 0
    local lid=.035+.965*ease(ramp(t,1.03,1.20))*(1-.96*shut)
    group(r,0,0,1,0,lid)
    curve(r,ink,{-53,16,-27,-9,19,-24,72,-36,38,-24,36,36,-53,16})
    curve(r,0xffefefff,{-43,14,-26,2,37,-25,49,-22,26,11,17,25,-43,14})
    oval(r,ink,0,0,19,16)
    oval(r,mid,0,1,15,13)
    oval(r,accent,0,4,13,10)
    oval(r,ink,0,0,4,12)
    oval(r,white,-6,-6,5,4)
    r:restore()
    curve(r,ink,{-54,14,-29,-12,43,-30,87,-37,28,-23,-3,-9,-54,14})
    curve(r,shade,{-26,-16,-5,-29,42,-39,72,-42,18,-31,-4,-25,-26,-16})
    local flash=sin(pi*ramp(t,1.12,1.83))
    if flash>0 then
        fade(r,flash)
        glow(r,accent,0,0,47)
        spark(r,white,0,0,26)
        poly(r,white,{-490,53,0,-3,290,-31,0,2})
        r:restore()
    end
    r:restore()
    r:restore()
    fade(r,sin(pi*ramp(t,1.23,2.13)))
    if bad then
        arc(r,power,{818,0,699,145,738,131,644,271,685,263,597,562},5)
        arc(r,accent,{644,271,593,236,569,263,521,215},2)
    else
        arc(r,accent,{-20,362,121,316,115,331,283,278,248,310,426,246,392,262,640,199,621,213,980,95},5)
        arc(r,power,{615,208,764,195,746,213,863,211,1010,166},2)
    end
    r:restore()
    streaks(r,t,recoil*.66)
    rect(r,0xff08091a,0,0,960,35)
    rect(r,0xff08091a,0,505,960,35)
end
local function star(r:Renderer,c:number,x:number,y:number,s:number,a:number)
    local points:{number}={}
    for j=0,9 do
        local angle=a+pi*j/5
        local w=if j%2==0 then s else s*.52
        table.insert(points,x+sin(angle)*w)
        table.insert(points,y-cos(angle)*w)
    end
    poly(r,c,points)
end

local function pony(r:Renderer,t:number,bad:boolean)
    local jam=if bad then 0xffea5d56 else 0xff8651de
    local shade=if bad then 0xffc8324c else 0xff582bb0
    local tuft=if bad then 0xffffab53 else 0xffc29aff
    local gold=0xffffd655
    local cream=0xfffff5d8
    local blush=0xffffb69c
    local chomp=ease(ramp(t,.91,1.23))
    local launch=out(ramp(t,1.24,1.53))
    local spring=sin(pi*ramp(t,1.22,1.82))
    local fizzle=if bad then ease(ramp(t,1.45,1.8)) else 0
    local hop=sin(pi*ramp(t,1.22,2.28))
    local bounce=19*sin(17*t+1.6)
    rect(r,if bad then 0xffe27165 else 0xff6a59dc,0,0,960,540)
    glow(r,tuft,466,245,558)
    group(r,480,264,1,t*.3)
    for j=1,15 do
        group(r,0,0,1,j*2*pi/15)
        poly(r,0x26fff4d7,{0,0,677,-69,677,67})
        r:restore()
    end
    r:restore()
    local flash=sin(pi*ramp(t,1.23,1.94))
    fade(r,flash)
    for j=-1,1,2 do
        group(r,480,288,j*launch,0,launch)
        poly(r,ink,{85,-40,395,-135,343,-60,566,-119,271,45,297,-21,99,81})
        poly(r,gold,{95,-33,374,-120,322,-48,519,-98,284,25,310,-35,112,65})
        poly(r,white,{137,-30,349,-101,314,-49,331,-84})
        r:restore()
    end
    r:restore()
    -- The body compresses before take-off. The wings, ears and hooves
    -- react a fraction of a beat later than the center of mass.
    local load=chomp*(1-launch)
    local y=273+load*56-32*hop+fizzle*73+bounce*.46
    local sx=.94+.112*load-.073*spring
    local sy=.94-.22*load+.09*spring-.18*fizzle
    local size=1+.28*(1-out(ramp(t,.77,1.14)))
    group(r,480+16*sin(t*10),y,sx*size,.075*sin(10*t)-.14*fizzle,sy*size)
    for j=-1,1,2 do
        group(r,69*j,78,j*(.72+.33*launch),.21*j*sin(21*t)-.48*j*spring,1)
        curve(r,ink,{0,2,104,-3,137,-83,188,-80,230,-77,202,-22,170,0,207,-12,211,31,149,51,190,59,144,112,50,85,3,75,0,18,0,2})
        curve(r,cream,{12,13,101,-1,154,-73,188,-71,219,-63,170,-8,122,14,210,-16,189,35,90,51,184,37,142,104,46,74})
        curve(r,0xfffccf96,{33,58,97,81,146,58,141,57,142,79,76,93,33,58})
        r:restore()
    end
    oval(r,ink,0,119,111,113)
    oval(r,cream,0,117,102,106)
    oval(r,0xfff3c494,0,122,98,70)
    for j=-1,1,2 do
        group(r,j*81,156-32*spring,1,-j*(.28+spring*.41))
        oval(r,ink,0,0,44,64)
        oval(r,cream,0,-3,36,54)
        oval(r,ink,0,36,44,37)
        oval(r,shade,0,34,36,29)
        oval(r,tuft,-9,26,13,6)
        r:restore()
    end
    oval(r,ink,0,117,39,40)
    oval(r,0xffef8835,0,117,33,34)
    oval(r,gold,0,113,33,29)
    star(r,white,0,114,26,t*.2)
    -- Swing the ears back on a failed charge.
    group(r,-8,-11+6*sin(14*t),1,.06*sin(t*13))
    for j=-1,1,2 do
        group(r,102*j,-94,j,.35*j*sin(9*t)+.84*j*fizzle,1)
        curve(r,ink,{-57,9,-51,-59,23,-124,61,-119,91,-114,80,-25,35,29})
        curve(r,cream,{-46,6,-39,-53,21,-114,57,-109,79,-101,66,-27,26,22})
        curve(r,blush,{-20,0,-15,-37,30,-86,47,-81,61,-70,45,-18,18,17})
        r:restore()
    end
    oval(r,ink,0,-18,164,143)
    oval(r,0xffffd6a5,0,-18,155,134)
    oval(r,cream,0,-27,152,121)
    for j=-1,1,2 do
        oval(r,0xffffa596,111*j,46,24,12)
        local xx=j*76
        if load>.5 then
            stroke(r,ink,10,{xx+j*18,-18,xx-j*12,-4,xx+j*18,10})
        elseif bad and t>=1.41 then
            group(r,xx,-6,1,t*7)
            local p=Path.new()
            p:moveTo(V(0,0))
            for n=1,49 do
                local a=n*.287
                p:lineTo(V(n*.63*cos(a),n*.63*sin(a)))
            end
            r:drawPath(p,Paint.with({style="stroke",color=ink,thickness=8,cap="round"}))
            r:restore()
        else
            oval(r,ink,xx,-6,33,44)
            oval(r,shade,xx,5,26,25)
            oval(r,tuft,xx,17,17,11)
            oval(r,white,xx-9,-24,10,10)
            star(r,gold,xx+4,-3,24*launch,t*.43)
        end
    end
    oval(r,ink,0,65,90,61)
    oval(r,0xffffbd99,0,64,82,53)
    oval(r,0xffffdcc0,0,55,80,44)
    for j=-1,1,2 do oval(r,0xffb8685d,j*26,45,6,9) end
    if bad and launch>.5 then
        oval(r,ink,0,82,14,17)
        oval(r,0xfff16e78,0,91,8,6)
    elseif launch>.45 then
        curve(r,ink,{-40,68,-20,82,20,82,40,68,22,116,-22,116,-40,68})
        oval(r,0xffff757b,0,95,16,6)
    else
        curve(r,ink,{-23,75,-7,83,8,83,23,75,19,93,-19,93,-23,75})
    end
    -- Forelock carries the lightning emblem throughout the move.
    group(r,0,-107,1,.075*sin(t*15))
    oval(r,ink,-45,-5,87,57)
    oval(r,ink,48,-2,86,61)
    oval(r,ink,6,-33,84,56)
    oval(r,jam,-44,-8,80,51)
    oval(r,jam,48,-5,78,56)
    oval(r,jam,6,-36,77,48)
    oval(r,tuft,-22,-57,30,12)
    oval(r,tuft,-85,-33,14,7)
    group(r,0,9,1+spring*.18,fizzle*.47)
    poly(r,ink,{-8,-59,54,-59,14,-8,44,-8,-40,69,-19,15,-56,15})
    poly(r,gold,{-4,-52,40,-52,0,-2,27,-2,-22,44,-9,9,-42,9})
    poly(r,white,{-2,-49,29,-49,-21,-7})
    r:restore()
    r:restore()
    r:restore()
    r:restore()
    for j=0,11 do
        local a=j*pi/6+t*.6
        local x=480+(305+55*spring)*cos(a)
        local v=254+202*sin(a)+fizzle*100
        if math.abs(x-480)>215 then
            star(r,if j%3==0 then white else gold,x,v,11+13*spring+7*sin(8*t+j),a)
        end
    end
    if bad then
        fade(r,fizzle)
        for j=1,3 do
            local a=t*7+j*2*pi/3
            star(r,gold,480+142*cos(a),145+32*sin(a),29,a)
        end
        r:restore()
    end
end
local function draw(r:Renderer,t:number,bad:boolean,animeMode:boolean)
    local opacity=ease(ramp(t,.75,.89))*(1-ease(ramp(t,1.96,2.14)))
    if opacity<=0 then return end
    fade(r,opacity)
    if animeMode then anime(r,t,bad) else pony(r,t,bad) end
    r:restore()
end
return {draw=draw}

