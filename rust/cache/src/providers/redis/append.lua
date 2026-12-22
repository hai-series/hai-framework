local id = ARGV[1] .. '-0'
local tail = redis.call('XREVRANGE', KEYS[1], '+', '-', 'COUNT', 1)
if #tail == 0 then
  if ARGV[1] ~= '1' then return 0 end
else
  local last = tonumber(string.match(tail[1][1], '^%d+'))
  local next = tonumber(ARGV[1])
  if next <= last then return 1 end
  if next ~= last + 1 then return 0 end
end
redis.call('XADD', KEYS[1], 'MAXLEN', ARGV[2], id, 'text', ARGV[4])
redis.call('PEXPIRE', KEYS[1], ARGV[3])
return 1
