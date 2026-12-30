-- Half-body animated Plum King Chess Coach.
-- Faithful to Image 1 (glossy Plum King) + Image 2 (Duolingo Chess half-body coach on board edge).
-- Artboard: 800x520.
-- Inputs:
--   mood: 0 = Checkmate, 1 = Laugh, 2 = Idle, 3 = Talk, 4 = Smug
--   showBoard: true = half-body perched on chessboard with speech bubble (Image 2),
--              false = close-up solo showcase of the half-body rig.

type Coach = {
    time: number,
    mood: Input<number>,
    showBoard: Input<boolean>,
}

local V = Vector.xy
local sin, cos, pi, abs, clamp = math.sin, math.cos, math.pi, math.abs, math.clamp

-- Exact Image 1 Plum King palette
local INK         = 0xff1b091e
local HAIR        = 0xff4e0f4b
local HAIR_DARK   = 0xff340733
local HAIR_GLOSS  = 0xfff5c0f3
local SKIN        = 0xffffa0b5
local SKIN_SHADE  = 0xffe47893
local BLUSH       = 0xfff54c85
local NOSE        = 0xfff95a8c
local NOSE_GLOSS  = 0xffffa4c1
local BROW        = 0xff220624
local MUSTACHE    = 0xff360735
local MOUTH_BG    = 0xff540a50
local TONGUE      = 0xffff2c8b
local TONGUE_HI   = 0xffff73b6
local WHITE       = 0xffffffff
local TOOTH_DIV   = 0xff7bc8f6
local GOLD        = 0xffffcf1c
local GOLD_HI     = 0xffffe86c
local GOLD_SHADE  = 0xffe58a08
local GEM         = 0xff42f0dd
local GEM_SHADE   = 0xff17b5a8
local TUNIC       = 0xff4bb8ff
local TUNIC_SHADE = 0xff228be0
local TUNIC_GLOSS = 0xffc8ecff
local COLLAR_DARK = 0xff1f2b58

-- Image 2 Dark Chess Arena palette
local ARENA_BG    = 0xff131f24
local SQ_DARK     = 0xff1d2d34
local SQ_LIGHT    = 0xff283b44
local SQ_MATE     = 0xff625343
local BUBBLE_BG   = 0xff152228
local BUBBLE_LINE = 0xff324852
local PIECE_W     = 0xffdce8f0
local PIECE_W_SH  = 0xff9db2c2
local PIECE_B     = 0xff516672
local PIECE_B_SH  = 0xff32444f

local function xform(r: Renderer, x: number, y: number, sx: number, a: number?, sy: number?)
    local ang = a or 0
    local scaleY = sy or sx
    local c = cos(ang)
    local s = sin(ang)
    r:save()
    r:transform(Mat2D.values(sx * c, sx * s, -scaleY * s, scaleY * c, x, y))
end

local function drawFillStroke(r: Renderer, p: Path, fillCol: number?, strokeW: number?, strokeCol: number?)
    if fillCol then
        r:drawPath(p, Paint.with({ color = fillCol }))
    end
    if strokeW and strokeW > 0 then
        r:drawPath(p, Paint.with({
            style = "stroke",
            join = "round",
            cap = "round",
            color = strokeCol or INK,
            thickness = strokeW,
        }))
    end
end

local function makeSpline(v: { number }, closed: boolean): Path
    local p = Path.new()
    p:moveTo(V(v[1], v[2]))
    for i = 3, #v, 6 do
        p:cubicTo(V(v[i], v[i + 1]), V(v[i + 2], v[i + 3]), V(v[i + 4], v[i + 5]))
    end
    if closed then
        p:close()
    end
    return p
end

local function makePoly(v: { number }): Path
    local p = Path.new()
    p:moveTo(V(v[1], v[2]))
    for i = 3, #v, 2 do
        p:lineTo(V(v[i], v[i + 1]))
    end
    p:close()
    return p
end

local function makeOval(x: number, y: number, rx: number, ry: number): Path
    local kx = 0.552285 * rx
    local ky = 0.552285 * ry
    return makeSpline({
        x - rx, y,
        x - rx, y - ky, x - kx, y - ry, x, y - ry,
        x + kx, y - ry, x + rx, y - ky, x + rx, y,
        x + rx, y + ky, x + kx, y + ry, x, y + ry,
        x - kx, y + ry, x - rx, y + ky, x - rx, y,
    }, true)
end

local function makeRoundRect(x: number, y: number, w: number, h: number, rad: number): Path
    local rr = math.min(rad, w * 0.5, h * 0.5)
    local k = rr * 0.552285
    local x1, y1 = x + w, y + h
    local p = Path.new()
    p:moveTo(V(x + rr, y))
    p:lineTo(V(x1 - rr, y))
    p:cubicTo(V(x1 - rr + k, y), V(x1, y + rr - k), V(x1, y + rr))
    p:lineTo(V(x1, y1 - rr))
    p:cubicTo(V(x1, y1 - rr + k), V(x1 - rr + k, y1), V(x1 - rr, y1))
    p:lineTo(V(x + rr, y1))
    p:cubicTo(V(x + rr - k, y1), V(x, y1 - rr + k), V(x, y1 - rr))
    p:lineTo(V(x, y + rr))
    p:cubicTo(V(x, y + rr - k), V(x + rr - k, y), V(x + rr, y))
    p:close()
    return p
end

local function oval(r: Renderer, fillCol: number?, x: number, y: number, rx: number, ry: number, sw: number?, sc: number?)
    drawFillStroke(r, makeOval(x, y, rx, ry), fillCol, sw, sc)
end

local function curve(r: Renderer, fillCol: number?, v: { number }, sw: number?, sc: number?)
    drawFillStroke(r, makeSpline(v, true), fillCol, sw, sc)
end

local function strokeCurve(r: Renderer, col: number, v: { number }, sw: number)
    r:drawPath(makeSpline(v, false), Paint.with({
        style = "stroke",
        join = "round",
        cap = "round",
        color = col,
        thickness = sw,
    }))
end

local function lineSeg(r: Renderer, col: number, x1: number, y1: number, x2: number, y2: number, sw: number)
    local p = Path.new()
    p:moveTo(V(x1, y1))
    p:lineTo(V(x2, y2))
    r:drawPath(p, Paint.with({
        style = "stroke",
        join = "round",
        cap = "round",
        color = col,
        thickness = sw,
    }))
end

local function sparkle(r: Renderer, x: number, y: number, s: number, col: number, rot: number?)
    if s < 0.8 then return end
    xform(r, x, y, s, rot or 0)
    curve(r, col, {
        0, -1,  0.14, -0.32,  0.32, -0.14,  1, 0,
        0.32, 0.14,  0.14, 0.32,  0, 1,
        -0.14, 0.32,  -0.32, 0.14,  -1, 0,
        -0.32, -0.14,  -0.14, -0.32,  0, -1,
    })
    r:restore()
end

local function smoothstep(a: number, b: number, x: number): number
    local u = clamp((x - a) / (b - a), 0, 1)
    return u * u * (3 - 2 * u)
end

local function pulse(t: number, start: number, dur: number): number
    local u = clamp((t - start) / dur, 0, 1)
    local s = sin(pi * u)
    return s * s
end

-- ============================================================
-- CHARACTER PARTS (Origin 0,0 = bottom-center flush on board!)
-- ============================================================

local function drawCrown(r: Renderer, gemShine: number, popLift: number)
    -- Chunky golden 3-prong battlement rook crown with cyan diamond gem (faithful to Image 1)
    local crownPath = makeSpline({
        -38, 0,
        -42, -16,  -49, -38,  -52, -52,
        -54, -61,  -47, -67,  -36, -68,
        -26, -69,  -21, -64,  -21, -55,
        -21, -48,  -21, -46,  -15, -46,
        -11, -46,  -12, -53,  -12, -62,
        -12, -69,   -8, -72,    0, -72,
          8, -72,   12, -69,   12, -62,
         12, -53,   11, -46,   15, -46,
         21, -46,   21, -48,   21, -55,
         21, -64,   26, -69,   36, -68,
         47, -67,   54, -61,   52, -52,
         49, -38,   42, -16,   38, 0,
         20, 6,    -20, 6,    -38, 0,
    }, true)

    r:drawPath(crownPath, Paint.with({ color = GOLD }))
    r:save()
    r:clipPath(crownPath)
    -- Warm amber lower band
    curve(r, GOLD_SHADE, {
        -52, -14,  -18, -8,  18, -8,  52, -14,
         52, 14,    18, 16, -18, 16, -52, 14,
        -52, -14,
    })
    -- Soft golden top edge highlight
    curve(r, GOLD_HI, {
        -50, -63,  -22, -69,  22, -69,  50, -63,
         50, -54,   22, -59, -22, -59, -50, -54,
        -50, -63,
    })
    -- Iconic glossy white curved highlight along left prong (Image 1!)
    strokeCurve(r, WHITE, { -42, -26,  -46, -42,  -47, -55,  -38, -60 }, 6.2)
    strokeCurve(r, WHITE, { -37, -60,  -33, -60,  -30, -60,  -28, -60 }, 5.0)
    strokeCurve(r, GOLD_HI, { -5, -64,  -1, -64,  2, -64,  6, -64 }, 4.2)
    r:restore()

    drawFillStroke(r, crownPath, nil, 8.0, INK)

    -- Bright cyan-turquoise diamond gem dead-center
    local gemP = makePoly({ 0, -44,  13, -28,  0, -12,  -13, -28 })
    r:drawPath(gemP, Paint.with({ color = GEM }))
    r:drawPath(makePoly({ 0, -28,  13, -28,  0, -12,  -5, -22 }), Paint.with({ color = GEM_SHADE }))
    r:drawPath(makePoly({ -6, -29,  0, -38,  2.5, -31,  -3.5, -26 }), Paint.with({ color = WHITE }))
    drawFillStroke(r, gemP, nil, 4.6, INK)

    if gemShine > 0.1 then
        sparkle(r, 38, -60, 12 * gemShine, WHITE, 0.25 * gemShine)
        sparkle(r, -54, -36, 9 * gemShine, GOLD_HI, -0.3 * gemShine)
    end
    if popLift > 0.3 then
        local a = clamp((popLift - 0.3) / 0.7, 0, 1)
        sparkle(r, 62, -46, 10 * a, GOLD, 0.4)
        sparkle(r, -60, -64, 8 * a, WHITE, -0.2)
    end
end

local function drawTorso(r: Renderer, breath: number, shoulderLift: number)
    -- Half-body sky-blue royal tunic flush along y = 0 (Image 2 framing + Image 1 sky-blue shoulders)
    local shY = -66 - shoulderLift * 6
    local torsoPath = makeSpline({
        -88, 0,
        -90, -32,  -80, shY + 6,  -56, shY - 2,
        -32, shY - 10,  32, shY - 10,  56, shY - 2,
         80, shY + 6,   90, -32,   88, 0,
         44, 0,    -44, 0,    -88, 0,
    }, true)

    r:drawPath(torsoPath, Paint.with({ color = TUNIC }))
    r:save()
    r:clipPath(torsoPath)
    -- Lower royal blue shading along outer curves
    curve(r, TUNIC_SHADE, {
        -92, -22,  -56, -38,  -44, -10,  -48, 4,
        -66, 6,    -84, 6,    -92, 4,
        -92, -22,
    })
    curve(r, TUNIC_SHADE, {
        92, -22,  56, -38,  44, -10,  48, 4,
        66, 6,    84, 6,    92, 4,
        92, -22,
    })
    -- Cast shadow directly under beard
    oval(r, TUNIC_SHADE, 0, shY + 14, 62, 23)

    -- Royal navy-gold V-collar & subtle royal tunic trim
    local collar = makePoly({ -30, shY - 6,  30, shY - 6,  0, -18 })
    drawFillStroke(r, collar, COLLAR_DARK, 4.5, INK)
    lineSeg(r, GOLD, -28, shY - 3, -3, -20, 4.8)
    lineSeg(r, GOLD,  28, shY - 3,  3, -20, 4.8)

    -- Crisp glossy specular highlight curves on both sky-blue shoulders (exact Image 1!)
    strokeCurve(r, TUNIC_GLOSS, { -74, -16,  -73, -36,  -64, shY + 10,  -50, shY + 5 }, 7.0)
    strokeCurve(r, WHITE,       { -73, -24,  -71, -38,  -63, shY + 13,  -55, shY + 9 }, 3.4)
    strokeCurve(r, TUNIC_GLOSS, {  74, -16,   73, -36,   64, shY + 10,   50, shY + 5 }, 7.0)
    strokeCurve(r, WHITE,       {  73, -24,   71, -38,   63, shY + 13,   55, shY + 9 }, 3.4)
    r:restore()

    -- Bold dark outer contour around upper silhouette (clean flat contact along y = 0!)
    strokeCurve(r, INK, {
        -88, 0,
        -90, -32,  -80, shY + 6,  -56, shY - 2,
        -32, shY - 10,  32, shY - 10,  56, shY - 2,
         80, shY + 6,   90, -32,   88, 0,
    }, 7.8)
    lineSeg(r, INK, -88, 0, 88, 0, 5.5)

    -- Tiny gold royal medallion clasp on chest
    oval(r, GOLD, 0, -28 + breath * 1.4, 7.5, 7.5, 4.0, INK)
end

local function drawClaspedHands(r: Renderer, yOff: number, squeeze: number, tap: number)
    -- Seamless Oscar-style sleeves & clasped fingers resting cleanly along y = 0!
    local sy = -4 + yOff

    -- Connected curved sky-blue forearms sweeping in from outer shoulders
    for side = -1, 1, 2 do
        xform(r, 0, 0, side, 0, 1)
        curve(r, TUNIC, {
            -78, -2,
            -76, -20,  -62, -26,  -36, sy - 14,
            -28, sy - 12,  -28, sy + 2,  -36, 0,
            -56, 0,    -70, 0,    -78, -2,
        }, 6.2, INK)
        -- Gold royal cuff
        xform(r, -34, sy - 6, 1, 0.14 - squeeze * 0.05)
        drawFillStroke(r, makeRoundRect(-5, -12, 10, 22, 4.5), GOLD, 4.6, INK)
        r:restore()
        r:restore()
    end

    -- Interlocked cartoon hands resting right on the board lip
    xform(r, 0, sy - 4, 1 + squeeze * 0.04, 0, 1 - squeeze * 0.05)
    curve(r, SKIN, {
        -30, -6,  -28, -20,  -12, -24,   4, -18,
         12, -15,  14, -4,    6, 4,
         -6, 6,   -24, 5,   -30, -6,
    }, 6.0, INK)
    curve(r, SKIN, {
         30, -6,   28, -20,   12, -24,  -4, -18,
        -12, -14, -13, -3,    -4, 4,
          8, 6,    24, 5,     30, -6,
    }, 6.0, INK)
    -- Cute plump knuckles resting/tapping together
    oval(r, SKIN, -8, -13 - tap * 2.2, 7.6, 9.4, 4.8, INK)
    oval(r, SKIN,  4, -15 - tap * 2.6, 7.6, 10.2, 4.8, INK)
    oval(r, SKIN, 14, -10 - tap * 1.4, 6.8, 8.2, 4.6, INK)
    strokeCurve(r, SKIN_SHADE, { -18, 1,  -6, 3.5,  8, 3.5,  18, 1 }, 3.4)
    oval(r, NOSE_GLOSS, -9, -17 - tap * 2.2, 2.5, 2.0)
    oval(r, NOSE_GLOSS,  3, -19 - tap * 2.6, 2.8, 2.0)
    r:restore()
end

local function drawCelebratingHands(r: Renderer, pump: number, shake: number)
    -- Smooth tubular sky-blue arms + raised jubilant cartoon fists pumping outside the beard!
    for side = -1, 1, 2 do
        local lift = pump * 30 + sin(shake * pi * 2 + (if side == 1 then 0 else 0.7)) * 4.5
        local fx = side * (78 + pump * 12)
        local fy = -26 - lift
        local rot = side * (-0.22 - pump * 0.22)

        -- Clean curved tubular arm connecting outer shoulder directly to raised cuff (zero twist!)
        local armPts = {
            side * 66, -16,
            side * 88, -14,
            fx + side * 4, fy + 28,
            fx, fy + 12,
        }
        strokeCurve(r, INK, armPts, 32)
        strokeCurve(r, TUNIC, armPts, 20)

        xform(r, fx, fy, 1, rot)
        -- Gold royal cuff cleanly wrapping wrist
        drawFillStroke(r, makeRoundRect(-15, 7, 30, 10.5, 4.5), GOLD, 4.8, INK)
        -- Chunky rounded cartoon fist
        oval(r, SKIN, 0, -5, 19.5, 17.5, 6.2, INK)
        oval(r, SKIN, -side * 10, -4, 7.2, 9.5, 4.6, INK)
        oval(r, SKIN, -side * 2,  -9, 7.2, 8.2, 4.6, INK)
        oval(r, SKIN,  side * 6,  -8, 6.8, 7.6, 4.6, INK)
        xform(r, -side * 5, 2, 1, side * 0.35)
        oval(r, SKIN, 0, 0, 11.2, 6.6, 4.6, INK)
        r:restore()
        oval(r, NOSE_GLOSS, side * 6, -12, 4.2, 2.6)
        r:restore()
    end
end

local function drawTalkingHands(r: Renderer, gesture: number, bob: number)
    -- Left arm & hand resting calmly on the chessboard rim
    curve(r, TUNIC, {
        -78, -2,
        -76, -20,  -62, -26,  -36, -18,
        -28, -16,  -28, -2,   -36, 0,
        -56, 0,    -70, 0,    -78, -2,
    }, 6.2, INK)
    xform(r, -34, -10, 1, 0.12)
    drawFillStroke(r, makeRoundRect(-5, -12, 10, 22, 4.5), GOLD, 4.6, INK)
    oval(r, SKIN, 14, 1, 15, 11.5, 5.6, INK)
    strokeCurve(r, INK, { 10, -4,  14, -3,  18, -3,  22, -2 }, 3.2)
    r:restore()

    -- Right smooth tubular arm & expressive coaching hand gesturing toward board/bubble!
    local gx = 74 + gesture * 10
    local gy = -26 - gesture * 20 - bob * 4
    local armPts = {
        66, -16,
        88, -14,
        gx + 4, gy + 28,
        gx, gy + 12,
    }
    strokeCurve(r, INK, armPts, 30)
    strokeCurve(r, TUNIC, armPts, 18)
    xform(r, gx, gy, 1, -0.32 + gesture * 0.24)
    drawFillStroke(r, makeRoundRect(-14, 7, 28, 9.5, 4.5), GOLD, 4.6, INK)
    oval(r, SKIN, 0, -4, 17.5, 16, 5.8, INK)
    oval(r, SKIN, -11, -14, 5.6, 9.2, 4.6, INK)
    oval(r, SKIN, -2,  -18, 5.8, 10.2, 4.6, INK)
    oval(r, SKIN,  8,  -15, 5.6, 9.2, 4.6, INK)
    xform(r, -16, -2, 1, -0.55)
    oval(r, SKIN, 0, 0, 8.8, 5.6, 4.6, INK)
    r:restore()
    r:restore()
end

local function drawMouth(r: Renderer, openAmt: number, laughMode: boolean, talkPhase: number, smirk: number)
    -- Mouth anchored at (0, 0) in face space (directly under the mustache!)
    if laughMode or openAmt > 0.22 then
        -- Huge iconic Image 1 open laughing grin!
        local h = 20 + openAmt * 46
        local w = 48 + openAmt * 14
        local mouthPath = makeSpline({
            -w, -2,
            -w * 0.45, 3,    w * 0.45, 3,    w, -2,
             w * 0.96, h * 0.64,  w * 0.54, h,   0, h,
            -w * 0.54, h,   -w * 0.96, h * 0.64, -w, -2,
        }, true)

        r:drawPath(mouthPath, Paint.with({ color = MOUTH_BG }))

        r:save()
        r:clipPath(mouthPath)

        -- Vibrant pink double-lobed tongue sitting boldly in lower mouth cavity
        local tongueY = h - 22 - openAmt * 7
        curve(r, TONGUE, {
            -34, h + 6,
            -30, tongueY - 5,  -9, tongueY - 7,   0, tongueY + 5,
              9, tongueY - 7,  30, tongueY - 5,  34, h + 6,
             14, h + 10,      -14, h + 10,      -34, h + 6,
        })
        oval(r, TONGUE_HI, -13, tongueY + 4, 7, 3.6)
        oval(r, TONGUE_HI,  13, tongueY + 4, 7, 3.6)

        -- Upper curved white teeth band with 3 crisp sky-blue vertical dividers (exact Image 1!)
        local topTeethH = 13 + openAmt * 8.5
        curve(r, WHITE, {
            -w - 4, -8,
            -w * 0.4, -8,   w * 0.4, -8,   w + 4, -8,
             w + 4, topTeethH - 5,  w * 0.45, topTeethH + 5,  0, topTeethH + 5,
            -w * 0.45, topTeethH + 5, -w - 4, topTeethH - 5, -w - 4, -8,
        })
        lineSeg(r, TOOTH_DIV, -27, -4, -25, topTeethH + 4, 3.6)
        lineSeg(r, TOOTH_DIV,   0, -4,   0, topTeethH + 5, 3.8)
        lineSeg(r, TOOTH_DIV,  27, -4,  25, topTeethH + 4, 3.6)

        -- Lower curved white teeth band with matching sky-blue dividers
        if openAmt > 0.42 then
            local botTeethY = h - (11 + (openAmt - 0.42) * 12)
            curve(r, WHITE, {
                -w - 4, botTeethY - 4,
                -w * 0.45, botTeethY + 5,  w * 0.45, botTeethY + 5,  w + 4, botTeethY - 4,
                 w + 4, h + 8,   0, h + 10,  -w - 4, h + 8,
                -w - 4, botTeethY - 4,
            })
            lineSeg(r, TOOTH_DIV, -23, botTeethY + 2, -25, h + 5, 3.4)
            lineSeg(r, TOOTH_DIV,   0, botTeethY + 5,   0, h + 5, 3.6)
            lineSeg(r, TOOTH_DIV,  23, botTeethY + 2,  25, h + 5, 3.4)
        end
        r:restore()

        drawFillStroke(r, mouthPath, nil, 5.8, INK)
    elseif smirk > 0.2 then
        -- Cheeky confident smile peeking right under mustache against the lush plum beard!
        local p = makeSpline({
            -16, 6,
             0, 9,   14, 7,   26, 2,
            24, 13,  10, 17,  -4, 15,
           -14, 14, -18, 10, -16, 6,
        }, true)
        drawFillStroke(r, p, WHITE, 4.8, INK)
    else
        -- Friendly cheerful relaxed grin tucked warmly under the mustache
        local talkOpen = abs(sin(talkPhase)) * 5
        local p = makeSpline({
            -32, 0,
            -12, 2,  12, 2,  32, 0,
             27, 15 + talkOpen,  11, 19 + talkOpen,  0, 19 + talkOpen,
            -11, 19 + talkOpen, -27, 15 + talkOpen, -32, 0,
        }, true)
        drawFillStroke(r, p, WHITE, 5.0, INK)
        lineSeg(r, TOOTH_DIV, -11, 2, -11, 18 + talkOpen, 2.8)
        lineSeg(r, TOOTH_DIV,  11, 2,  11, 18 + talkOpen, 2.8)
    end
end

local function drawEyesAndBrows(
    r: Renderer,
    eyeStyle: number, -- 0 = happy ^ ^ crescent (Image 1), 1 = open friendly, 2 = smug half-lid (Image 2)
    blink: number,
    lookX: number,
    lookY: number,
    browL: number,
    browR: number
)
    for side = -1, 1, 2 do
        local ex = side * 25
        local ey = -28
        local lift = if side == -1 then browL else browR

        if eyeStyle == 0 then
            -- Iconic Image 1 happy squeezed laughing crescent arcs (^ ^)
            strokeCurve(r, INK, {
                ex - 13, ey + 4,
                ex - 6,  ey - 8.5,
                ex + 6,  ey - 8.5,
                ex + 13, ey + 4,
            }, 7.6)
        elseif eyeStyle == 2 then
            -- Iconic Image 2 Oscar half-lidded confident/smug eyes!
            local eyeP = makeOval(ex, ey + 2, 11.8, 10.2)
            r:drawPath(eyeP, Paint.with({ color = WHITE }))
            r:save()
            r:clipPath(eyeP)
            oval(r, INK, ex + lookX * 3.5, ey + 4 + lookY * 2, 6.4, 7.0)
            oval(r, WHITE, ex + lookX * 3.5 - 2.2, ey + 1.5 + lookY * 2, 2.3, 2.3)
            local lidDrop = -1 + blink * 10
            drawFillStroke(r, makeRoundRect(ex - 16, ey - 14, 32, 15 + lidDrop, 2), SKIN, 0)
            lineSeg(r, INK, ex - 13, ey + 1 + lidDrop, ex + 13, ey + 1 + lidDrop, 4.6)
            r:restore()
            drawFillStroke(r, eyeP, nil, 4.4, INK)
        else
            -- Expressive friendly open eyes with smooth natural blink
            if blink > 0.72 then
                strokeCurve(r, INK, {
                    ex - 11, ey + 2,
                    ex - 4,  ey - 3,
                    ex + 4,  ey - 3,
                    ex + 11, ey + 2,
                }, 6.4)
            else
                local hScale = clamp(1 - blink * 0.9, 0.18, 1)
                xform(r, ex, ey + 1, 1, 0, hScale)
                oval(r, WHITE, 0, 0, 12.2, 12.8, 4.6, INK)
                oval(r, INK, lookX * 3.5, lookY * 2.5, 7.4, 8.4)
                oval(r, WHITE, lookX * 3.5 - 2.8, lookY * 2.5 - 3, 3.1, 3.3)
                oval(r, WHITE, lookX * 3.5 + 3.0, lookY * 2.5 + 2.5, 1.5, 1.5)
                r:restore()
            end
        end

        -- Chunky rounded dark bean eyebrows (exact Image 1!)
        local by = -48 - lift * 6.5
        local bTilt = side * (0.14 - lift * 0.08)
        xform(r, ex, by, 1, bTilt)
        curve(r, BROW, {
            -16.5, 2,
            -17.5, -6,  -7, -9.5,   0, -8.5,
              7, -9.5,  17.5, -6,  16.5, 2,
             15.5, 7.5,   6, 6,     0, 5,
             -6, 6,   -15.5, 7.5, -16.5, 2,
        })
        r:restore()
    end
end

local function drawHead(
    r: Renderer,
    faceShiftX: number,
    faceShiftY: number,
    mouthOpen: number,
    laughMode: boolean,
    talkPhase: number,
    smirk: number,
    eyeStyle: number,
    blink: number,
    lookX: number,
    lookY: number,
    browL: number,
    browR: number,
    stacheFlare: number,
    crownLift: number,
    crownTilt: number,
    gemShine: number
)
    -- 1. Plush rounded pink ears sticking out cleanly on both sides (exact Image 1!)
    for side = -1, 1, 2 do
        local earX = side * 74 - faceShiftX * 0.35
        oval(r, SKIN, earX, -15, 19, 19.5, 7.8, INK)
        oval(r, SKIN_SHADE, earX + side * 2, -14, 8.5, 9.5)
    end

    -- 2. Lush thick dark-plum beard cradling entire lower jaw & cheeks (Image 1 silhouette!)
    local beardStretch = mouthOpen * 12
    local beardPath = makeSpline({
        -76, -12,
        -80, -32,  -72, -62,  -58, -74,
        -34, -92,   34, -92,   58, -74,
         72, -62,   80, -32,   76, -12,
         90, 20,    86, 60,    58, 76 + beardStretch * 0.65,
         36, 87 + beardStretch * 0.9, -36, 87 + beardStretch * 0.9, -58, 76 + beardStretch * 0.65,
        -86, 60,   -90, 20,   -76, -12,
    }, true)
    r:drawPath(beardPath, Paint.with({ color = HAIR }))
    r:save()
    r:clipPath(beardPath)
    -- Deeper plum shading along bottom rim of beard
    curve(r, HAIR_DARK, {
        -92, 42 + beardStretch * 0.45,
        -42, 68 + beardStretch * 0.85,  42, 68 + beardStretch * 0.85,  92, 42 + beardStretch * 0.45,
         92, 102 + beardStretch,         0, 104 + beardStretch,       -92, 102 + beardStretch,
        -92, 42 + beardStretch * 0.45,
    })
    -- Iconic glossy lavender-pink highlight pill on lower-right curve of beard (Image 1!)
    strokeCurve(r, HAIR_GLOSS, {
        69, 32 + beardStretch * 0.25,
        64, 50 + beardStretch * 0.45,
        54, 61 + beardStretch * 0.6,
        43, 67 + beardStretch * 0.7,
    }, 8.0)
    r:restore()
    drawFillStroke(r, beardPath, nil, 8.0, INK)

    -- 3. Upper pink face tucked cleanly ABOVE the mustache/beard line (no bare pink chin!)
    local facePath = makeSpline({
        -66, -16,
        -68, -54,  -44, -74,   0, -74,
         44, -74,   68, -54,  66, -16,
         62, 0,     36, 6,     0, 6,
        -36, 6,    -62, 0,   -66, -16,
    }, true)
    drawFillStroke(r, facePath, SKIN, 5.5, INK)

    -- 4. Face feature group (2.5D parallax shift)
    xform(r, faceShiftX, faceShiftY, 1)

    -- Vibrant rosy-pink oval cheek blushes tucked high beside outer cheeks (Image 1!)
    local cheekLift = if eyeStyle == 0 then -3 else 0
    oval(r, BLUSH, -52, -14 + cheekLift, 15, 9.2)
    oval(r, BLUSH,  52, -14 + cheekLift, 15, 9.2)

    -- Mouth (inside the lush dark-plum beard directly beneath mustache!)
    xform(r, 0, -2, 1)
    drawMouth(r, mouthOpen, laughMode, talkPhase, smirk)
    r:restore()

    -- Eyes & chunky dark eyebrows
    drawEyesAndBrows(r, eyeStyle, blink, lookX, lookY, browL, browR)

    -- Articulated two-wing handlebar mustache (pivoting right under the nose!)
    for side = -1, 1, 2 do
        xform(r, 0, -10, side, side * stacheFlare * 0.14, 1)
        curve(r, MUSTACHE, {
            -2, -4,
             7, -12,  25, -12,  38, -6,
            47, -2,   54, -5,   56, -11,
            61, -7,   61, 6,    48, 12,
            33, 17,   14, 14,   -2, 7,
            -4, 2,    -4, -1,   -2, -4,
        }, 6.4, INK)
        r:restore()
    end

    -- Plump glossy pink oval button nose sitting atop mustache center (Image 1!)
    oval(r, NOSE, 0, -17, 13, 9.5, 4.4, INK)
    oval(r, NOSE_GLOSS, -3.2, -20.8, 5.4, 2.9)

    r:restore() -- end face parallax

    -- 5. Plush dark-plum puffy hair cloud with bold signature curled forelock (Image 1!)
    local hairPath = makeSpline({
        -70, -26,
        -80, -56,  -66, -90,  -36, -96,
        -20, -99,   -6, -95,    8, -99,
         32, -103,  70, -90,   76, -56,
         78, -40,   74, -26,   62, -24,
         60, -44,   52, -60,   36, -65,
         22, -68,   12, -62,   -2, -65,
        -22, -67,  -48, -64,  -58, -44,
        -62, -34,  -64, -24,  -70, -26,
    }, true)
    r:drawPath(hairPath, Paint.with({ color = HAIR }))
    r:save()
    r:clipPath(hairPath)
    -- Iconic glossy lavender-white highlight pill on upper-left hair cloud (Image 1!)
    strokeCurve(r, HAIR_GLOSS, { -57, -64,  -50, -79,  -37, -87,  -24, -88 }, 8.5)
    strokeCurve(r, WHITE,      { -55, -67,  -49, -79,  -39, -85,  -30, -86 }, 3.8)
    strokeCurve(r, HAIR_GLOSS, {  6, -91,   18, -93,   29, -90,   38, -86 }, 4.2)
    r:restore()
    drawFillStroke(r, hairPath, nil, 8.0, INK)

    -- Bold signature spiral forelock swooping onto upper center forehead (exact Image 1!)
    oval(r, HAIR, 6, -73, 19, 15.5)
    strokeCurve(r, INK, {
        18, -89,   29, -77,   22, -60,    4, -60,
       -11, -60,  -13, -76,    1, -80,
        11, -82,   15, -73,    7, -68,
    }, 6.8)

    -- 6. Golden Rook Battlement Crown with independent bounce & secondary tilt!
    xform(r, faceShiftX * 0.5, -93 - crownLift, 1, crownTilt)
    drawCrown(r, gemShine, crownLift / 22)
    r:restore()
end

-- ============================================================
-- FULL HALF-BODY KING ASSEMBLY
-- ============================================================
local function drawPlumKing(r: Renderer, t: number, mood: number)
    -- Mood codes: 0=Checkmate, 1=Laugh, 2=Idle, 3=Talk, 4=Smug
    local m = math.floor(mood + 0.5)
    local cycle = t % 4.0

    local breath = sin(t * pi * 1.0)
    local torsoScaleX = 1.0 + breath * 0.015
    local torsoScaleY = 1.0 - breath * 0.015
    local shoulderLift = 0
    local headBobY = breath * 2.4
    local headTilt = sin(t * pi * 0.5) * 0.025
    local headScaleX = 1.0
    local headScaleY = 1.0
    local faceShiftX = sin(t * pi * 0.5) * 2.0
    local faceShiftY = 0
    local mouthOpen = 0
    local laughMode = false
    local talkPhase = 0
    local smirk = 0
    local eyeStyle = 1
    local lookX = 0.2
    local lookY = 0.1
    local browL = 0.1
    local browR = 0.1
    local stacheFlare = 0
    local crownLift = 0
    local crownTilt = -headTilt * 0.4
    local gemShine = 0
    local handMode = 0 -- 0=clasped, 1=celebrate, 2=talking
    local handParamA = 0
    local handParamB = 0

    local blinkCycle = t % 3.4
    local blink = pulse(blinkCycle, 2.95, 0.22)

    if m == 0 then
        -- CHECKMATE ("BOOM!"): Oscar-style smug intro -> Explosive Image-1 laugh + fist pump!
        local windup = pulse(cycle, 0.72, 0.36)
        local boom = smoothstep(1.02, 1.24, cycle) * (1 - smoothstep(3.15, 3.65, cycle))
        local laughBeat = sin(t * pi * 7.0) * 0.5 + 0.5

        if boom > 0.18 then
            laughMode = true
            eyeStyle = 0
            mouthOpen = clamp(0.78 + boom * 0.22 - (1 - laughBeat) * 0.14, 0, 1)
            torsoScaleX = 1 - boom * 0.04 + laughBeat * 0.03
            torsoScaleY = 1 + boom * 0.05 - laughBeat * 0.03
            shoulderLift = boom * (0.65 + laughBeat * 0.35)
            headBobY = -boom * 10 + laughBeat * 7
            headTilt = sin(t * pi * 3.5) * 0.09 * boom
            headScaleX = 1 + (1 - laughBeat) * 0.04 * boom
            headScaleY = 1 - (1 - laughBeat) * 0.04 * boom
            browL = 0.8 * boom + laughBeat * 0.3
            browR = 0.8 * boom + laughBeat * 0.3
            stacheFlare = boom * (0.7 + laughBeat * 0.5)
            local lagBoom = smoothstep(1.08, 1.32, cycle) * (1 - smoothstep(3.22, 3.72, cycle))
            crownLift = lagBoom * (12 + sin((t - 0.07) * pi * 7.0) * 6.5)
            crownTilt = -headTilt * 0.75 + sin((t - 0.08) * pi * 3.5) * 0.08 * lagBoom
            gemShine = boom * (0.55 + laughBeat * 0.45)
            handMode = 1
            handParamA = boom
            handParamB = t * 1.8
        else
            eyeStyle = 2
            smirk = 0.85
            lookX = 0.55
            lookY = 0.35
            browL = 0.05
            browR = 0.75 + windup * 0.3
            headBobY = windup * 8 + breath * 2
            headTilt = -0.05 - windup * 0.04
            torsoScaleY = 1 - windup * 0.06
            torsoScaleX = 1 + windup * 0.05
            crownLift = windup * -2
            handMode = 0
            handParamA = windup * 5
            handParamB = windup
        end
    elseif m == 1 then
        -- LAUGH ("HEE-HEE-HA-HA!"): Continuous iconic Image 1 belly laugh!
        local laughBeat = sin(t * pi * 6.5) * 0.5 + 0.5
        local sway = sin(t * pi * 1.625)
        laughMode = true
        eyeStyle = 0
        mouthOpen = 0.84 + laughBeat * 0.16
        torsoScaleX = 1 + (1 - laughBeat) * 0.04
        torsoScaleY = 1 - (1 - laughBeat) * 0.04
        shoulderLift = 0.55 + laughBeat * 0.45
        headBobY = -6 + laughBeat * 9.5
        headTilt = sway * 0.09
        faceShiftX = sway * 5.5
        faceShiftY = -2 + laughBeat * 2.5
        headScaleX = 1 + (1 - laughBeat) * 0.035
        headScaleY = 1 - (1 - laughBeat) * 0.035
        browL = 0.72 + laughBeat * 0.35
        browR = 0.72 + laughBeat * 0.35
        stacheFlare = 0.65 + laughBeat * 0.55
        local crownWave = sin((t - 0.08) * pi * 6.5) * 0.5 + 0.5
        crownLift = 8 + crownWave * 10
        crownTilt = -sway * 0.09
        gemShine = 0.5 + crownWave * 0.5
        handMode = 1
        handParamA = 0.55 + laughBeat * 0.35
        handParamB = t * 1.6
    elseif m == 2 then
        -- IDLE: Warm friendly coach perched on the chessboard edge with clasped hands
        local sway = sin(t * pi * 0.5)
        local nod = pulse(cycle, 2.2, 0.55)
        eyeStyle = 1
        lookX = sin(t * pi * 0.4) * 0.55
        lookY = 0.15 + nod * 0.25
        browL = 0.2 + nod * 0.35
        browR = 0.2 + nod * 0.35
        headBobY = breath * 3.0 + nod * 5.0
        headTilt = sway * 0.038
        faceShiftX = sway * 3.0
        crownLift = -breath * 1.8 + pulse(cycle, 2.32, 0.55) * 3.5
        crownTilt = -sway * 0.03
        gemShine = pulse(cycle, 0.6, 0.9) * 0.55
        handMode = 0
        handParamA = breath * 1.5
        handParamB = nod * 0.5
    elseif m == 3 then
        -- TALK / COACHING: Expressive lip-sync speech, bouncing mustache, gesturing coaching hand
        local syll = abs(sin(t * pi * 3.6)) * (0.55 + 0.45 * sin(t * pi * 1.3))
        local emph = pulse(cycle, 0.5, 0.9) + pulse(cycle, 2.2, 0.85)
        eyeStyle = 1
        mouthOpen = 0.26 + syll * 0.42
        talkPhase = t * pi * 3.6
        lookX = 0.45 + sin(t * pi * 0.7) * 0.25
        lookY = 0.05
        browL = 0.25 + emph * 0.45
        browR = 0.35 + emph * 0.55
        stacheFlare = syll * 0.65
        headBobY = breath * 2.5 - emph * 4.5 + syll * 2.5
        headTilt = sin(t * pi * 1.1) * 0.055 + emph * 0.03
        faceShiftX = 3.0 + sin(t * pi * 1.1) * 2.5
        crownLift = emph * 5.5 + syll * 2.0
        crownTilt = -headTilt * 0.5
        gemShine = emph * 0.4
        handMode = 2
        handParamA = clamp(0.25 + emph * 0.75, 0, 1)
        handParamB = sin(t * pi * 3.2)
    else
        -- SMUG / THINKING (Direct Image 2 Oscar homage!)
        local tap = pulse(cycle, 0.6, 0.35) + pulse(cycle, 1.05, 0.35) + pulse(cycle, 2.6, 0.4)
        local lean = sin(t * pi * 0.5)
        eyeStyle = 2
        smirk = 0.95
        lookX = 0.6 + lean * 0.25
        lookY = 0.32
        browL = -0.15
        browR = 0.82 + sin(t * pi * 0.8) * 0.14
        headBobY = breath * 2.2 + lean * 1.5
        headTilt = -0.055 + lean * 0.035
        faceShiftX = 3.5 + lean * 2.0
        crownLift = -breath * 1.4
        crownTilt = 0.05 - lean * 0.025
        gemShine = pulse(cycle, 1.8, 0.9) * 0.45
        handMode = 0
        handParamA = breath * 1.2
        handParamB = tap
    end

    -- Clip neatly at y = 2 so the half-body base sits razor-flush on top of the chessboard lip!
    r:save()
    r:clipPath(makeRoundRect(-220, -340, 440, 342, 0))

    -- Torso (anchored flush at y = 0)
    xform(r, 0, 0, torsoScaleX, 0, torsoScaleY)
    drawTorso(r, breath, shoulderLift)
    r:restore()

    -- Head (pivots cleanly from collar center at y = -124)
    xform(r, 0, -124 + headBobY, headScaleX, headTilt, headScaleY)
    drawHead(
        r,
        faceShiftX, faceShiftY,
        mouthOpen, laughMode, talkPhase, smirk,
        eyeStyle, blink, lookX, lookY,
        browL, browR,
        stacheFlare, crownLift, crownTilt, gemShine
    )
    r:restore()

    -- Foreground Hands
    if handMode == 1 then
        drawCelebratingHands(r, handParamA, handParamB)
    elseif handMode == 2 then
        drawTalkingHands(r, handParamA, handParamB)
    else
        drawClaspedHands(r, handParamA, 0, handParamB)
    end

    r:restore()
end

-- ============================================================
-- IMAGE 2 CHESSBOARD & SPEECH BUBBLE STAGE (800x520)
-- ============================================================

local function drawMiniPiece(r: Renderer, kind: string, x: number, y: number, isWhite: boolean)
    local fill = if isWhite then PIECE_W else PIECE_B
    local shade = if isWhite then PIECE_W_SH else PIECE_B_SH
    xform(r, x, y, 1)
    oval(r, 0x44070e12, 0, 19, 17, 6)
    if kind == "P" then
        drawFillStroke(r, makePoly({ -12, 18,  -7, -4,  7, -4,  12, 18 }), fill, 2.5, shade)
        oval(r, fill, 0, -10, 9.5, 9.5, 2.5, shade)
    elseif kind == "R" then
        drawFillStroke(r, makeRoundRect(-13, 10, 26, 8, 3), fill, 2.5, shade)
        drawFillStroke(r, makePoly({ -10, 10,  -8, -8,  8, -8,  10, 10 }), fill, 2.5, shade)
        drawFillStroke(r, makeRoundRect(-12, -16, 24, 9, 2), fill, 2.5, shade)
    elseif kind == "N" then
        curve(r, fill, {
            -12, 18,  -12, 2,  -13, -10,  -2, -18,
              6, -21,  14, -14,  14, -4,
              7, -2,   10, 8,   12, 18,
              0, 20,  -12, 18,
        }, 2.5, shade)
        oval(r, shade, 4, -11, 2, 2)
    elseif kind == "B" then
        drawFillStroke(r, makePoly({ -12, 18,  -8, -4,  8, -4,  12, 18 }), fill, 2.5, shade)
        oval(r, fill, 0, -11, 10, 12, 2.5, shade)
        oval(r, fill, 0, -23, 3.5, 3.5, 2, shade)
    elseif kind == "Q" then
        drawFillStroke(r, makePoly({ -14, 18,  -17, -10,  -7, -2,  0, -15,  7, -2,  17, -10,  14, 18 }), fill, 2.5, shade)
        oval(r, WHITE, -17, -11, 3, 3)
        oval(r, WHITE,   0, -16, 3.4, 3.4)
        oval(r, WHITE,  17, -11, 3, 3)
    end
    r:restore()
end

local function drawBoardStage(r: Renderer, t: number, mood: number)
    r:drawPath(makeRoundRect(0, 0, 800, 520, 0), Paint.with({ color = ARENA_BG }))

    -- Ample headroom above the board so jumping crown NEVER clips!
    local bx, by = 92, 236
    local sq = 77
    local bw, bh = sq * 8, sq * 4

    local boardClip = makeRoundRect(bx, by, bw, bh, 14)
    r:save()
    r:clipPath(boardClip)
    for row = 0, 3 do
        for col = 0, 7 do
            local isLight = ((row + col) % 2) == 0
            local colFill = if isLight then SQ_DARK else SQ_LIGHT
            if row == 1 and col == 5 then
                colFill = SQ_MATE
            end
            r:drawPath(makeRoundRect(bx + col * sq, by + row * sq, sq + 1, sq + 1, 0), Paint.with({ color = colFill }))
        end
    end
    r:restore()
    drawFillStroke(r, boardClip, nil, 2.5, 0xff2c404a)

    local cx = function(col: number): number return bx + (col + 0.5) * sq end
    local cy = function(row: number): number return by + (row + 0.5) * sq end
    drawMiniPiece(r, "R", cx(0), cy(0), false)
    drawMiniPiece(r, "N", cx(1), cy(0), true)
    drawMiniPiece(r, "N", cx(6), cy(0), false)
    drawMiniPiece(r, "R", cx(7), cy(0), false)
    drawMiniPiece(r, "P", cx(2), cy(1), false)
    drawMiniPiece(r, "Q", cx(5), cy(1), true)
    drawMiniPiece(r, "P", cx(1), cy(2), false)
    drawMiniPiece(r, "B", cx(4), cy(2), true)
    drawMiniPiece(r, "P", cx(6), cy(2), false)
    drawMiniPiece(r, "P", cx(0), cy(3), false)
    drawMiniPiece(r, "P", cx(5), cy(3), false)

    -- Shattered black king debris on f8
    local dx, dy = cx(5), cy(0)
    local rubbleBounce = sin(t * pi * 2.0) * 1.5
    oval(r, PIECE_B, dx, dy + 4 + rubbleBounce, 14, 10, 2, PIECE_B_SH)
    oval(r, PIECE_B, dx - 18, dy - 6, 7, 5, 1.5, PIECE_B_SH)
    oval(r, PIECE_B, dx + 16, dy - 4, 6, 6, 1.5, PIECE_B_SH)
    oval(r, PIECE_B, dx - 12, dy + 12, 5, 4, 1.5, PIECE_B_SH)
    oval(r, PIECE_B, dx + 20, dy + 10, 5, 4, 1.5, PIECE_B_SH)

    -- Speech bubble beside the Plum King (Image 2 layout)
    local sx, sy, sw, sh = 258, 72, 438, 108
    local bubble = makeRoundRect(sx, sy, sw, sh, 16)
    drawFillStroke(r, bubble, BUBBLE_BG, 2.5, BUBBLE_LINE)
    local tail = makePoly({ sx + 2, sy + 38,  sx - 18, sy + 51,  sx + 2, sy + 64 })
    r:drawPath(tail, Paint.with({ color = BUBBLE_BG }))
    lineSeg(r, BUBBLE_LINE, sx, sy + 38, sx - 18, sy + 51, 2.5)
    lineSeg(r, BUBBLE_LINE, sx - 18, sy + 51, sx, sy + 64, 2.5)
    r:drawPath(makeRoundRect(sx + 28, sy + 34, 332, 12, 6), Paint.with({ color = 0xffe4eff5 }))
    r:drawPath(makeRoundRect(sx + 28, sy + 60, 210, 12, 6), Paint.with({ color = 0xff9eb4c0 }))

    -- Half-body Plum King perched flush on the top-left edge of the chessboard!
    xform(r, 166, by, 0.67)
    drawPlumKing(r, t, mood)
    r:restore()
end

local function draw(self: Coach, r: Renderer)
    if self.showBoard then
        drawBoardStage(r, self.time, self.mood)
    else
        r:drawPath(makeRoundRect(0, 0, 800, 520, 0), Paint.with({ color = ARENA_BG }))
        r:drawPath(makeRoundRect(110, 456, 580, 64, 16), Paint.with({ color = SQ_DARK }))
        drawFillStroke(r, makeRoundRect(110, 456, 580, 64, 16), nil, 3, 0xff2f444f)
        xform(r, 400, 456, 1.38)
        drawPlumKing(r, self.time, self.mood)
        r:restore()
    end
end

local function advance(self: Coach, dt: number): boolean
    self.time = self.time + dt
    return true
end

return function(): Node<Coach>
    return {
        time = 0,
        mood = 0,
        showBoard = true,
        advance = advance,
        draw = draw,
    }
end
