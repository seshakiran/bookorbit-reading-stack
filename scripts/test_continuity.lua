local root=arg[1] or "bookorbit.koplugin"
local c=dofile(root.."/bookorbit_continuity.lua")
local s={current=1,longest=2}
c.streak(s,{true,true,false,false,false,true,true},{10,4,6,5,4,0,0,12,5},9)
assert(s.current==2 and s.longest==5)
s={current=0};c.streak(s,{}, {5,5,5,0},4);assert(s.current==3)
s={current=0};c.streak(s,{}, {5,0,0},3);assert(s.current==0)
s={current=26};c.streak(s,{}, {5,0,0},3);assert(s.current==26)
local pair={{id=3,path="img.epub",hashes={"v2","v3"}},{id=4,path="text.epub",hashes={"v1"}}}
local h={{file="img.epub",time=3},{file="text.epub",time=2}}
local paths={[4]="text.epub"}
local function yes() return true end
assert(c.resolve(pair,paths,h,yes,function() return "v2" end)=="img.epub")
assert(c.resolve(pair,paths,h,yes,function() return "unknown" end)=="text.epub")
assert(c.resolve(pair,paths,h,function() return false end,yes)==nil)
assert(paths[3]==nil and paths[4]=="text.epub")
local f=assert(io.open(root.."/main.lua","rb"))
assert(#f:read("*a"):match('local PLUGIN_VERSION = "(.-)"')<=20); f:close()
print("PASS version contract, streak gaps, prior days, linked and missing files")
