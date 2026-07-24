-- ase-import-dir.lua — turn a <key>_dir.png sheet (4 rows down/left/right/up x N cols) into a proper
-- editable .aseprite: one <cell>x<cell> sprite with rows*cols frames + one animation tag per direction,
-- so you get playback + onion-skinning while you touch up pixels.
--
--   aseprite -b \
--     --script-param sheet=<abs>/player_dir.png \
--     --script-param out=<abs>/player_dir.aseprite \
--     --script-param cell=64 --script-param cols=4 \
--     --script tools/ase-import-dir.lua
--
-- Round-trips exactly: export back with `--sheet out.png --sheet-columns 4 --sheet-type rows`.

local p = app.params
local sheetPath = p["sheet"]
local outPath = p["out"]
local cell = tonumber(p["cell"]) or 64
local cols = tonumber(p["cols"]) or 4
local names = { "down", "left", "right", "up" }

-- load the flat sheet, composited onto a full-canvas image (cels can be trimmed/offset)
local src = app.open(sheetPath)
local sheetImg = Image(src.width, src.height, src.colorMode)
sheetImg:drawImage(src.cels[1].image, src.cels[1].position)
local rows = src.height // cell
local total = rows * cols
src:close()

local spr = Sprite(cell, cell, ColorMode.RGB)
spr.filename = outPath
local layer = spr.layers[1]
layer.name = "doctor"
while #spr.frames < total do spr:newEmptyFrame() end

for i = 0, total - 1 do
  local col = i % cols
  local row = i // cols
  local frameImg = Image(cell, cell, ColorMode.RGB)
  frameImg:drawImage(sheetImg, Point(-col * cell, -row * cell))
  local fn = i + 1
  local existing = layer:cel(fn)
  if existing then
    existing.image = frameImg
    existing.position = Point(0, 0)
  else
    spr:newCel(layer, fn, frameImg, Point(0, 0))
  end
  spr.frames[fn].duration = 0.12 -- ~8 fps
end

for r = 0, rows - 1 do
  local from = r * cols + 1
  local tag = spr:newTag(from, from + cols - 1)
  tag.name = names[r + 1] or ("row" .. r)
end

spr:saveAs(outPath)
print("wrote " .. outPath .. " (" .. total .. " frames, " .. rows .. " tags)")
