-- Two three-second cuts per artboard. A frame is evaluated from time alone so
-- stepping the CLI and playing in the native preview produce the same poses.
export type Duel = {look: Input<number>, time: number, images: {[string]: Image}, sampler: ImageSampler}
local sin, cos = math.sin, math.cos
local vec = Vector.xy
local function ramp(t:number,a:number,b:number):number
    return math.clamp((t-a)/(b-a),0,1)
end
local function ease(n:number):number return n*n*(3-2*n) end
local function out(n:number):number return 1-(1-n)^3 end
local function group(r:Renderer,x:number,y:number,s:number,angle:number?,height:number?)
    r:save()
    local a = angle or 0
    local h = height or s
    r:transform(Mat2D.values(s*cos(a),s*sin(a),-h*sin(a),h*cos(a),x,y))
end
local function fade(r: Renderer,alpha:number)
    r:save()
    r:modulateOpacity(math.clamp(alpha,0,1))
end
local function paint(r: Renderer,p:Path,c:number)
    r:drawPath(p,Paint.with({color=c}))
end
local function poly(r: Renderer,c:number,xy:{number})
    local p=Path.new()
    p:moveTo(vec(xy[1],xy[2]))
    for j=3,#xy,2 do p:lineTo(vec(xy[j],xy[j+1])) end
    p:close()
    paint(r,p,c)
end
local function rect(r:Renderer,c:number,x:number,y:number,w:number,h:number)
    poly(r,c,{x,y,x+w,y,x+w,y+h,x,y+h})
end
local function ovalPath(x:number,y:number,w:number,h:number):Path
    local p=Path.new()
    local a,b=w*.552285,h*.552285
    p:moveTo(vec(x-w,y))
    p:cubicTo(vec(x-w,y-b),vec(x-a,y-h),vec(x,y-h))
    p:cubicTo(vec(x+a,y-h),vec(x+w,y-b),vec(x+w,y))
    p:cubicTo(vec(x+w,y+b),vec(x+a,y+h),vec(x,y+h))
    p:cubicTo(vec(x-a,y+h),vec(x-w,y+b),vec(x-w,y))
    p:close()
    return p
end
local function oval(r:Renderer,c:number,x:number,y:number,w:number,h:number)
    paint(r,ovalPath(x,y,w,h),c)
end
local function glow(r:Renderer,c:number,x:number,y:number,radius:number)
    local g=Gradient.radial(vec(x,y),radius,{{position=0,color=c},{position=1,color=c%0x1000000}})
    r:drawPath(ovalPath(x,y,radius,radius),Paint.with({gradient=g}))
end
local function ring(r:Renderer,c:number,x:number,y:number,w:number,h:number,thickness:number)
    r:drawPath(ovalPath(x,y,w,h),Paint.with({style="stroke",color=c,thickness=thickness}))
end
local function spark(r:Renderer,c:number,x:number,y:number,s:number)
    poly(r,c,{x,y-s,x+.16*s,y-.15*s,x+s*.74,y,x+s*.16,y+.14*s,x,y+s,x-s*.16,y+.14*s,x-s*.74,y,x-s*.16,y-.15*s})
end
-- A chain of cubic curves, starting at the first coordinate pair.
local function curve(r:Renderer,c:number,v:{number})
    local p=Path.new()
    p:moveTo(vec(v[1],v[2]))
    for j=3,#v,6 do
        p:cubicTo(vec(v[j],v[j+1]),vec(v[j+2],v[j+3]),vec(v[j+4],v[j+5]))
    end
    p:close()
    paint(r,p,c)
end
local function image(d:Duel,r:Renderer,key:string,x:number,y:number,width:number)
    local im=d.images[key]
    local k=width/im.width
    group(r,x-width*.5,y-im.height*k*.5,k)
    r:drawImage(im,d.sampler,"srcOver",1)
    r:restore()
end
local function init(d:Duel,ctx:Context):boolean
    for _,key in {"wN","wK","wP","wR","wQ","bK","bP","bR","bQ","bB","Brilliant","Blunder","Nf7","Nd4"} do
        local im=ctx:image(key)
        if not im then
            print("Missing art",key)
            return false
        end
        d.images[key]=im
    end
    return true
end
local function advance(d:Duel, dt:number):boolean
    d.time=(d.time+dt)%6
    return true
end
local function position(bad:boolean)
    local ranks=if bad then {"r....rk.","ppp..ppp","...b....","........",".......q","........","PPP..PPP","R..Q.RK."}
        else {".....r.k","pp....pp","...p....","........","..Q.....","........","Pq...PPP","......K."}
    local tx,ty=if bad then 3 else 5, if bad then 4 else 1
    local fx,fy=if bad then 5 else 4, if bad then 5 else 3
    return ranks, tx, ty, fx, fy
end
local function badge(r:Renderer,x:number,y:number,t:number,bad:boolean)
    if t>2.42 then
        local s=out(ramp(t,2.42,2.61))
        local c=if bad then 0xffff676b else 0xff34e9cc
        group(r,x+.39,y-.37,s*.24)
        oval(r,0xff152637,0,.07,1.05,1.05)
        oval(r,c,0,0,1,1)
        for j=-1,1,2 do
            local a=j*.265
            if bad then
                curve(r,0xff172037,{a-.22,-.31,a-.20,-.79,a+.41,-.63,a+.2,-.22,a+.12,-.1,a+.07,-.1,a+.06,.1,a-.26,.16,a-.03,-.17,a+.06,-.3,a+.1,-.44,a-.08,-.46,a-.1,-.3})
            else
                poly(r,0xff172037,{a-.11,-.58,a+.18,-.58,a+.045,.14,a-.165,.14})
            end
            oval(r,0xff172037,a-(if bad then 0 else .09),.38,.135,.135)
        end
        r:restore()
    end
end
return {
    position=position, badge=badge,
    ramp=ramp, ease=ease, out=out, group=group, fade=fade,
    poly=poly, rect=rect, oval=oval, glow=glow, ring=ring,
    spark=spark, curve=curve, image=image, init=init, advance=advance
}
