local after = tonumber(ARGV[1])
local id = ARGV[1] .. '-0'
local rows = redis.call('XRANGE', KEYS[1], '(' .. id, '+', 'COUNT', ARGV[2])
if #rows == 0 then
  if after > 0 and #redis.call('XRANGE', KEYS[1], id, id) == 0 then return false end
elseif tonumber(string.match(rows[1][1], '^%d+')) ~= after + 1 then
  return false
end
local page = {}
for i, row in ipairs(rows) do
  page[i] = {tonumber(string.match(row[1], '^%d+')), row[2][2]}
end
return page
